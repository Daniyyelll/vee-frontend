import { bootPolicies } from "../boot";

/**
 * Links to the policy pages published in wp-admin (a Draft page is left out).
 * Plain links: each page's text arrives with the page from the server (see
 * navigateTo in navigation.ts).
 */
export default function PolicyLinks({ className }: { className?: string }) {
  const policies = bootPolicies();
  if (!policies.length) return null;
  return (
    <nav className={className} aria-label="Store policies">
      {policies.map((policy) => (
        <a key={policy.slug} href={`/${policy.slug}`}>
          {policy.title}
        </a>
      ))}
    </nav>
  );
}
