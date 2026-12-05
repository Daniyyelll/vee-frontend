<?php
/**
 * The one template for every storefront URL, including 404s: WordPress has already
 * set the status code; React reads the URL and renders the page.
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
	<div id="root"></div>
	<noscript>Vee needs JavaScript turned on to show the store.</noscript>
	<?php wp_footer(); ?>
</body>
</html>
