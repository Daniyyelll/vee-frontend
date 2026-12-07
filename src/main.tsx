import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import PromoBar from "./components/PromoBar";
import { SessionProvider } from "./auth/Session";
import { useSession } from "./auth/Session";
import { pageTitle } from "./routes";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/dm-sans/latin-700.css";
import "@fontsource/pacifico/latin-400.css";
import "./styles.css";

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

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SessionProvider>
      <Root />
    </SessionProvider>
  </StrictMode>,
);
