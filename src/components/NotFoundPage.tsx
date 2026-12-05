import { useEffect } from "react";
import { ArrowRight } from "lucide-react";
import { navigateTo } from "../navigation";
import { collectionPath } from "../routes";
import "../product/product.css";

/**
 * Shown for any URL the storefront does not have. The server has already
 * answered such URLs with HTTP 404 (theme inc/routes.php); this is the page a
 * person sees. Same layout as the product page's "no longer available" message.
 */
export default function NotFoundPage() {
  useEffect(() => {
    document.title = "Page not found — Vee";
  }, []);

  return (
    <main id="main" className="product-page">
      <section
        className="product-page-message"
        aria-labelledby="not-found-title"
      >
        <h1 id="not-found-title">Page not found.</h1>
        <p>
          This page doesn’t exist, or it has moved. The collection is a good
          place to start again.
        </p>
        <a
          className="solid-link"
          href={collectionPath()}
          onClick={(event) => navigateTo(event, collectionPath())}
        >
          Explore the collection <ArrowRight size={17} />
        </a>
      </section>
    </main>
  );
}
