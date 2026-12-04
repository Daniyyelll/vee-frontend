<?php
/**
 * Phase 0 stub shell. Phase 2 replaces the placeholder with the Vite bundle.
 */

defined( 'ABSPATH' ) || exit;
?><!doctype html>
<html <?php language_attributes(); ?>>
<head>
	<meta charset="<?php bloginfo( 'charset' ); ?>">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<?php wp_head(); ?>
</head>
<body>
	<?php wp_body_open(); ?>
	<div id="root"><p>Vee shell (Phase 0). React mounts here in Phase 2.</p></div>
	<?php wp_footer(); ?>
</body>
</html>