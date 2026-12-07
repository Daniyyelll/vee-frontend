/**
 * Links to the policy pages staff edit in wp-admin. Plain links: each page's
 * text arrives with the page from the server (see navigateTo in navigation.ts).
 */
export default function PolicyLinks({ className }: { className?: string }) {
  return (
    <nav className={className} aria-label="Store policies">
      <a href="/delivery">Delivery</a>
      <a href="/returns">Returns</a>
      <a href="/terms">Terms of sale</a>
      <a href="/privacy-policy">Privacy policy</a>
    </nav>
  );
}
