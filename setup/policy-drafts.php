<?php
/**
 * First drafts of the policy pages (ARCHITECTURE.md §12.5 step 2), used once by
 * wordpress/setup/site-settings.php to create a page that does not exist yet. A page
 * that exists is never changed by the script: from then on wp-admin is the only
 * place the text lives, and the owner edits and approves it there.
 *
 * [SQUARE BRACKETS] mark facts the owner has not decided yet. `npm run test:wp`
 * fails on an indexable site (production) while any are left.
 *
 * Not legal advice. Facts the owner gave (2026-12-07): returns of unopened items
 * only, the customer pays return delivery, delivery in 2 business days, business
 * name Vee. Egypt's Consumer Protection Law 181/2018 is reported to give shoppers
 * 14 days to return or exchange (30 for defective products), and the Personal Data
 * Protection Law 151/2020 sets the privacy rules; confirm both with a lawyer.
 *
 * Returns slug => [ title, block-editor content, published when the setup script
 * creates it ]. Delivery and returns go live; terms and the privacy policy start
 * as drafts (owner, 2026-12-08). Publishing a page in wp-admin links it everywhere.
 */

defined( 'ABSPATH' ) || exit;

$h  = fn( string $text ) => "<!-- wp:heading -->\n<h2 class=\"wp-block-heading\">$text</h2>\n<!-- /wp:heading -->\n\n";
$p  = fn( string $text ) => "<!-- wp:paragraph -->\n<p>$text</p>\n<!-- /wp:paragraph -->\n\n";
$ul = function ( string ...$items ): string {
	$li = '';
	foreach ( $items as $item ) {
		$li .= "<!-- wp:list-item -->\n<li>$item</li>\n<!-- /wp:list-item -->\n";
	}
	return "<!-- wp:list -->\n<ul class=\"wp-block-list\">$li</ul>\n<!-- /wp:list -->\n\n";
};

$contact = '[CONTACT EMAIL]';

return array(
	'delivery'       => array(
		'Delivery',
		$h( 'Where we deliver' )
		. $p( 'We deliver to Cairo, New Cairo and Giza. Choose your area at checkout; addresses outside these areas cannot be ordered to yet.' )
		. $h( 'How long it takes' )
		. $p( 'Orders arrive within <strong>two business days</strong>. Our business days are Sunday to Thursday, so an order placed on Thursday evening or at the weekend arrives early the following week. Checkout shows the expected date before you order.' )
		. $p( 'Before we send your order, we may call the phone number you gave us to confirm it.' )
		. $h( 'Delivery fee' )
		. $p( 'The delivery fee for your area is shown at checkout, in the order total, before you place the order. [FREE DELIVERY THRESHOLD, IF ANY]' )
		. $h( 'Paying on delivery' )
		. $p( 'You pay in cash when your order arrives. Please have the exact amount ready if you can.' )
		. $h( 'If we cannot reach you' )
		. $p( '[WHAT HAPPENS AFTER A FAILED DELIVERY: how many attempts, and whether the order is cancelled]' )
		. $h( 'Questions' )
		. $p( "Write to us at $contact and include your order number." ),
		true, // Published when created.
	),
	'returns'        => array(
		'Returns',
		$h( 'Unopened items' )
		. $p( 'You can return an item within [RETURN WINDOW: at least 14 days] of receiving it, as long as it is <strong>unopened, unused and still sealed</strong> in its original packaging.' )
		. $p( 'For hygiene reasons we cannot accept opened or used cosmetics, unless they arrived damaged or faulty.' )
		. $h( 'Damaged, faulty or wrong items' )
		. $p( "If something arrives damaged or faulty, or is not what you ordered, write to us at $contact within [DEFECT WINDOW: at least 30 days] with your order number and a photo. We will replace it or refund it, and we pay for its return." )
		. $h( 'How to return an item' )
		. $ul(
			"Write to us at $contact with your order number and the item you want to return.",
			'We reply with the return address or arrange a collection. [RETURN ADDRESS OR COLLECTION METHOD]',
			'For returns that are not damaged, faulty or wrong items, you pay the return delivery cost.'
		)
		. $h( 'Refunds' )
		. $p( 'Once we receive the item and check that it is unopened, we refund the price of the item by [REFUND METHOD, e.g. bank transfer or InstaPay] within [REFUND TIME, e.g. 7 days]. The original delivery fee is [REFUNDED / NOT REFUNDED] unless the item was damaged, faulty or wrong.' ),
		true, // Published when created.
	),
	'terms'          => array(
		'Terms of sale',
		$h( 'Who we are' )
		. $p( "This store is run by Vee [LEGAL NAME AND COMMERCIAL REGISTRATION NUMBER]. You can reach us at $contact." )
		. $h( 'Your order' )
		. $p( 'When you place an order, we email you an order confirmation. We may call you to confirm the order before we send it. We can cancel an order if a product is no longer available or if we cannot reach you to confirm it; you pay nothing for a cancelled order.' )
		. $p( "You can cancel your order free of charge before it leaves us: write to $contact with your order number." )
		. $h( 'Prices and payment' )
		. $p( 'Prices are in Egyptian pounds (EGP) and [INCLUDE VAT / VAT DOES NOT APPLY]. The total at checkout, including the delivery fee, is the amount you pay. You pay in cash on delivery.' )
		. $h( 'Delivery and returns' )
		. $p( 'Where we deliver, how long it takes and what it costs are on our <a href="/delivery">Delivery</a> page. How to return an item is on our <a href="/returns">Returns</a> page.' )
		. $h( 'Our products' )
		. $p( 'Product colours on screen may differ slightly from the real product. Read the ingredients before use, and stop using a product if it irritates your skin.' )
		. $h( 'Your personal data' )
		. $p( 'How we use the details you give us is in our <a href="/privacy-policy">Privacy policy</a>.' )
		. $h( 'The law that applies' )
		. $p( 'These terms are governed by the laws of the Arab Republic of Egypt, including the Consumer Protection Law, whose rights they do not limit.' ),
		false, // Created as a draft: publish it in wp-admin when its text is ready.
	),
	'privacy-policy' => array(
		'Privacy policy',
		$h( 'Who we are' )
		. $p( "Vee [LEGAL NAME AND ADDRESS] runs this store and decides how your personal data is used. Questions about your data: $contact." )
		. $h( 'What we collect, and why' )
		. $ul(
			'<strong>When you order:</strong> your name, email address, phone number, delivery area and address, and what you ordered. We use them to deliver your order, to call you to confirm it, and to email you about it.',
			'<strong>When you ask to hear when we open:</strong> your email address and the time you agreed. We use it only to tell you when Vee opens.',
			'<strong>When you use the site:</strong> your IP address and browser type are recorded with an order, to prevent fraud and abuse.'
		)
		. $h( 'Cookies and storage in your browser' )
		. $p( 'We use only what the store needs to work: a cookie that keeps your cart while you shop, and storage in your browser that remembers your bag and your latest order confirmation. We do not use advertising or tracking cookies.' )
		. $h( 'Who sees your data' )
		. $p( 'We do not sell your data. We share your name, phone number and address with the courier who delivers your order [DELIVERY COMPANY, IF ANY]. Our website and email run on Hostinger’s servers.' )
		. $h( 'How long we keep it' )
		. $p( 'We keep order records for [ORDER RECORD PERIOD, e.g. as long as tax law requires]. We keep the record of your agreement to hear when we open for as long as the law requires after our last email to you, and delete your address from the list as soon as you ask us to.' )
		. $h( 'Your rights' )
		. $p( "Under Egypt’s Personal Data Protection Law (No. 151 of 2020) you can ask to see the data we hold about you, to correct or delete it, and withdraw your agreement to emails at any time. Write to $contact." ),
		false, // Created as a draft: publish it in wp-admin when its text is ready.
	),
);
