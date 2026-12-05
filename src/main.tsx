import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import AdminApp from "./admin/AdminApp";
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
  const [admin, setAdmin] = useState(() =>
    window.location.pathname.startsWith("/admin"),
  );
  useEffect(() => {
    const update = () =>
      setAdmin(window.location.pathname.startsWith("/admin"));
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  useEffect(() => {
    const updateTitle = () => {
      document.title = admin
        ? "Vee Admin — Store workspace"
        : pageTitle(window.location.pathname);
    };
    updateTitle();
    window.addEventListener("popstate", updateTitle);
    return () => window.removeEventListener("popstate", updateTitle);
  }, [admin]);
  if (restoring) {
    return (
      <main className="session-restoring" role="status">
        Returning to Vee…
      </main>
    );
  }
  return admin ? (
    <AdminApp />
  ) : (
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
