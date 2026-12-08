import { useEffect } from "react";
import App from "./App";
import PromoBar from "./components/PromoBar";
import ClosedPolicyPage from "./holding/ClosedPolicyPage";
import HoldingPage from "./holding/HoldingPage";
import NotFoundPage from "./components/NotFoundPage";
import { bootClosed, bootHolding } from "./boot";
import { SessionProvider, useSession } from "./auth/Session";
import { contentPageFromPath, pageTitle } from "./routes";

function Root() {
  const { restoring } = useSession();
  useEffect(() => {
    const updateTitle = () => {
      document.title = pageTitle(window.location.pathname);
    };
    updateTitle();
    window.addEventListener("popstate", updateTitle);
    return () => window.removeEventListener("popstate", updateTitle);
  }, []);
  if (restoring) {
    return (
      <main className="session-restoring" role="status">
        Returning to Vee…
      </main>
    );
  }
  return (
    <>
      <PromoBar />
      <App />
    </>
  );
}

/**
 * What the page renders, decided once from what the server embedded. While the
 * store is closed to this visitor, nothing of the store runs: no session
 * restore, no catalog request, no in-app navigation (theme inc/holding.php).
 */
export default function Entry() {
  const holding = bootHolding();
  if (holding) return <HoldingPage holding={holding} />;
  if (bootClosed()) {
    const slug = contentPageFromPath(window.location.pathname);
    return slug ? <ClosedPolicyPage slug={slug} /> : <NotFoundPage />;
  }
  return (
    <SessionProvider>
      <Root />
    </SessionProvider>
  );
}
