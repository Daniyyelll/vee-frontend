import ContentPage from "../content/ContentPage";
import PolicyLinks from "../components/PolicyLinks";
import type { ContentPageSlug } from "../routes";
import "./holding.css";

/**
 * A policy page while the store is closed to this visitor (theme
 * inc/holding.php): the page alone, in the holding page's frame. Every link is
 * a plain link, so the server answers it: the holding page for any store URL.
 * Nothing here may navigate in-app, or the closed store would render.
 */
export default function ClosedPolicyPage({ slug }: { slug: ContentPageSlug }) {
  return (
    <div className="holding holding-policy">
      <header className="holding-policy-header">
        <a href="/" className="holding-wordmark" aria-label="Vee home">
          Vee
        </a>
      </header>
      <ContentPage slug={slug} />
      <footer className="holding-footer">
        <span>© {new Date().getFullYear()} Vee</span>
        <PolicyLinks className="policy-links" />
      </footer>
    </div>
  );
}
