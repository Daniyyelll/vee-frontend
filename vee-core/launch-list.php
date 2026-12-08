<?php
/**
 * The launch list (ARCHITECTURE.md §12.5 step 3): email addresses of people who
 * asked, on the holding page, to be told once when Vee opens.
 *
 * Egypt's Personal Data Protection Law 151/2020 (Art. 17–18) asks, for marketing
 * email: prior explicit consent, records of it kept for 3 years after the last
 * message, and an easy way out. So each row keeps the exact wording the person
 * agreed to and when; staff can export the list, delete one address, and answer
 * access or erasure requests from Tools → Export/Erase Personal Data. No IP address
 * is stored.
 *
 * Route: POST /wp-json/vee/v1/launch-signups {email, consent, website}. It is
 * public by nature (guests have no account), so instead of a capability its guards
 * are: open only while the holding page is on; a hidden "website" field that only
 * bots fill; 5 sign-ups per address per 10 minutes; validation. It answers the
 * same for a new and an already-listed email, so the list cannot be probed.
 */

defined( 'ABSPATH' ) || exit;

const VEE_SIGNUP_CONSENT    = 'Email me once when Vee opens. I can unsubscribe at any time.';
const VEE_SIGNUP_DB_VERSION = '1';
const VEE_SIGNUP_RATE       = 5;   // sign-ups per client...
const VEE_SIGNUP_WINDOW     = 600; // ...per 10 minutes

function vee_signup_table(): string {
	global $wpdb;
	return $wpdb->prefix . 'vee_launch_signups';
}

// Creates the table once per schema version (an autoloaded option check). IF NOT
// EXISTS, because two first requests can arrive together (dbDelta logged "already
// exists" for the slower one). A later schema change gets its own explicit step.
add_action(
	'init',
	function () {
		if ( VEE_SIGNUP_DB_VERSION === get_option( 'vee_signup_db_version' ) ) {
			return;
		}
		global $wpdb;
		$table   = vee_signup_table();
		$charset = $wpdb->get_charset_collate();
		$wpdb->query( // phpcs:ignore WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- table name from $wpdb->prefix.
			"CREATE TABLE IF NOT EXISTS $table (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				email varchar(254) NOT NULL,
				consent_text text NOT NULL,
				created_at datetime NOT NULL,
				PRIMARY KEY (id),
				UNIQUE KEY email (email)
			) $charset"
		);
		update_option( 'vee_signup_db_version', VEE_SIGNUP_DB_VERSION, true );
	}
);

/** Domains reserved for examples and tests (RFC 2606, RFC 6761): they never receive mail. */
function vee_is_reserved_email_domain( string $email ): bool {
	$domain = strtolower( substr( strrchr( $email, '@' ), 1 ) );
	return (bool) preg_match( '/(^|\.)(example\.(com|net|org)|[^.]+\.(test|example|invalid|localhost))$|^(test|example|invalid|localhost)$/', $domain );
}

/** Counts a valid sign-up against this client's limit; false when over it. */
function vee_signup_within_rate(): bool {
	$client = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
	$key    = 'vee_signup_' . substr( hash_hmac( 'sha256', $client, wp_salt( 'nonce' ) ), 0, 32 );
	$count  = (int) get_transient( $key );
	if ( $count >= VEE_SIGNUP_RATE ) {
		return false;
	}
	set_transient( $key, $count + 1, VEE_SIGNUP_WINDOW );
	return true;
}

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'vee/v1',
			'/launch-signups',
			array(
				'methods'             => 'POST',
				'callback'            => 'vee_signup_create',
				'permission_callback' => function () {
					return vee_holding_on()
						? true
						: new WP_Error( 'vee_signups_closed', 'Vee is open: the launch list is closed.', array( 'status' => 410 ) );
				},
				'args'                => array(
					'email'   => array(
						'type'      => 'string',
						'required'  => true,
						'maxLength' => 254,
					),
					'consent' => array(
						'type'     => 'boolean',
						'required' => true,
					),
					'website' => array(
						'type'      => 'string',
						'required'  => false,
						'maxLength' => 500,
					),
				),
			)
		);
	}
);

function vee_signup_create( WP_REST_Request $request ) {
	$ok = rest_ensure_response( array( 'ok' => true ) );
	// Only bots fill the hidden field: tell them it worked, store nothing.
	if ( '' !== trim( (string) $request->get_param( 'website' ) ) ) {
		return $ok;
	}
	$email = strtolower( trim( (string) $request->get_param( 'email' ) ) );
	if ( ! is_email( $email ) || sanitize_email( $email ) !== $email || vee_is_reserved_email_domain( $email ) ) {
		return new WP_Error( 'vee_invalid_email', 'Please enter a valid email address.', array( 'status' => 400 ) );
	}
	if ( true !== $request->get_param( 'consent' ) ) {
		return new WP_Error( 'vee_consent_required', 'Please tick the box so we can email you.', array( 'status' => 400 ) );
	}
	if ( ! vee_signup_within_rate() ) {
		return new WP_Error( 'vee_rate_limited', 'Too many tries. Please wait a few minutes and try again.', array( 'status' => 429 ) );
	}
	global $wpdb;
	// INSERT IGNORE: an address already on the list keeps its first consent record.
	$wpdb->query( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$wpdb->prepare(
			'INSERT IGNORE INTO %i (email, consent_text, created_at) VALUES (%s, %s, %s)',
			vee_signup_table(),
			$email,
			VEE_SIGNUP_CONSENT,
			gmdate( 'Y-m-d H:i:s' )
		)
	);
	return $ok;
}

/* ---- wp-admin: WooCommerce → Launch sign-ups ---- */

add_action(
	'admin_menu',
	function () {
		add_submenu_page( 'woocommerce', 'Launch sign-ups', 'Launch sign-ups', 'manage_woocommerce', 'vee-launch-signups', 'vee_signup_admin_page' );
	},
	99
);

function vee_signup_admin_page(): void {
	global $wpdb;
	$table = vee_signup_table();
	$count = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i', $table ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	$rows  = $wpdb->get_results( $wpdb->prepare( 'SELECT id, email, created_at FROM %i ORDER BY id DESC LIMIT 500', $table ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	$post  = admin_url( 'admin-post.php' );
	?>
	<div class="wrap">
		<h1>Launch sign-ups</h1>
		<?php if ( isset( $_GET['deleted'] ) ) : // phpcs:ignore WordPress.Security.NonceVerification.Recommended ?>
			<div class="notice notice-success"><p>Address deleted.</p></div>
		<?php endif; ?>
		<p><?php echo esc_html( sprintf( '%d people asked to be emailed once when Vee opens.', $count ) ); ?>
			Each agreed to: <em><?php echo esc_html( VEE_SIGNUP_CONSENT ); ?></em></p>
		<p>Before emailing them: the message must say it is from Vee, give a contact address and an unsubscribe link, and Egypt's data protection law may require a licence for marketing email (docs/ARCHITECTURE.md §12.6). Keep the exported list and its consent records for 3 years after the last email.</p>
		<form method="post" action="<?php echo esc_url( $post ); ?>">
			<input type="hidden" name="action" value="vee_signup_export">
			<?php wp_nonce_field( 'vee_signup_export' ); ?>
			<?php submit_button( 'Download CSV', 'primary', 'submit', false ); ?>
		</form>
		<p>To delete everything held about one person (sign-up and orders), use Tools → Erase Personal Data.</p>
		<table class="widefat striped" style="max-width:720px">
			<thead><tr><th>Email</th><th>Signed up (UTC)</th><th></th></tr></thead>
			<tbody>
			<?php if ( ! $rows ) : ?>
				<tr><td colspan="3">No sign-ups yet.</td></tr>
			<?php endif; ?>
			<?php foreach ( $rows as $row ) : ?>
				<tr>
					<td><?php echo esc_html( $row->email ); ?></td>
					<td><?php echo esc_html( $row->created_at ); ?></td>
					<td>
						<form method="post" action="<?php echo esc_url( $post ); ?>" onsubmit="return confirm('Delete this address from the launch list?');">
							<input type="hidden" name="action" value="vee_signup_delete">
							<input type="hidden" name="id" value="<?php echo esc_attr( $row->id ); ?>">
							<?php wp_nonce_field( 'vee_signup_delete_' . $row->id ); ?>
							<button class="button-link button-link-delete">Delete</button>
						</form>
					</td>
				</tr>
			<?php endforeach; ?>
			</tbody>
		</table>
		<?php if ( $count > count( $rows ) ) : ?>
			<p>Showing the latest <?php echo esc_html( count( $rows ) ); ?>; the CSV has all.</p>
		<?php endif; ?>
	</div>
	<?php
}

/** A spreadsheet must not read a cell as a formula (CSV injection). */
function vee_csv_cell( string $value ): string {
	return preg_match( '/^[=+\-@\t\r]/', $value ) ? "'" . $value : $value;
}

add_action(
	'admin_post_vee_signup_export',
	function () {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( 'Not allowed.', 403 );
		}
		check_admin_referer( 'vee_signup_export' );
		global $wpdb;
		$rows = $wpdb->get_results( $wpdb->prepare( 'SELECT email, created_at, consent_text FROM %i ORDER BY id', vee_signup_table() ), ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		nocache_headers();
		header( 'Content-Type: text/csv; charset=utf-8' );
		header( 'Content-Disposition: attachment; filename="vee-launch-signups-' . gmdate( 'Y-m-d' ) . '.csv"' );
		$out = fopen( 'php://output', 'w' );
		fputcsv( $out, array( 'email', 'signed_up_utc', 'consent' ), ',', '"', '' );
		foreach ( $rows as $row ) {
			fputcsv( $out, array_map( 'vee_csv_cell', array( $row['email'], $row['created_at'], $row['consent_text'] ) ), ',', '"', '' );
		}
		fclose( $out ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fclose
		exit;
	}
);

add_action(
	'admin_post_vee_signup_delete',
	function () {
		$id = isset( $_POST['id'] ) ? absint( $_POST['id'] ) : 0;
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( 'Not allowed.', 403 );
		}
		check_admin_referer( 'vee_signup_delete_' . $id );
		global $wpdb;
		$wpdb->delete( vee_signup_table(), array( 'id' => $id ), array( '%d' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		wp_safe_redirect( admin_url( 'admin.php?page=vee-launch-signups&deleted=1' ) );
		exit;
	}
);

/* ---- Tools → Export / Erase Personal Data ---- */

add_filter(
	'wp_privacy_personal_data_exporters',
	function ( array $exporters ): array {
		$exporters['vee-launch-signups'] = array(
			'exporter_friendly_name' => 'Vee launch list',
			'callback'               => function ( string $email ): array {
				global $wpdb;
				$row  = $wpdb->get_row( $wpdb->prepare( 'SELECT email, created_at, consent_text FROM %i WHERE email = %s', vee_signup_table(), strtolower( $email ) ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
				$data = array();
				if ( $row ) {
					$data[] = array(
						'group_id'    => 'vee-launch-list',
						'group_label' => 'Vee launch list',
						'item_id'     => 'vee-launch-signup',
						'data'        => array(
							array(
								'name'  => 'Email',
								'value' => $row->email,
							),
							array(
								'name'  => 'Signed up (UTC)',
								'value' => $row->created_at,
							),
							array(
								'name'  => 'Agreed to',
								'value' => $row->consent_text,
							),
						),
					);
				}
				return array(
					'data' => $data,
					'done' => true,
				);
			},
		);
		return $exporters;
	}
);

add_filter(
	'wp_privacy_personal_data_erasers',
	function ( array $erasers ): array {
		$erasers['vee-launch-signups'] = array(
			'eraser_friendly_name' => 'Vee launch list',
			'callback'             => function ( string $email ): array {
				global $wpdb;
				$deleted = (int) $wpdb->delete( vee_signup_table(), array( 'email' => strtolower( $email ) ), array( '%s' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
				return array(
					'items_removed'  => $deleted > 0,
					'items_retained' => false,
					'messages'       => array(),
					'done'           => true,
				);
			},
		);
		return $erasers;
	}
);
