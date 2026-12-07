import { useEffect, useMemo, useState } from "react";
import { bootContentPage } from "../boot";
import NotFoundPage from "../components/NotFoundPage";
import type { ContentPageSlug } from "../routes";
import { richTextToReact } from "./richText";
import "./content.css";

/** "2026-12-07" → "7 December 2026", read as a calendar date (no time zone). */
function formatDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * A policy page (privacy, terms, delivery, returns). Staff write it in wp-admin;
 * the theme embeds it in the page it serves, so there is nothing to fetch.
 */
export default function ContentPage({ slug }: { slug: ContentPageSlug }) {
  const [page] = useState(() => bootContentPage(slug));
  const body = useMemo(
    () => (page ? richTextToReact(page.html) : null),
    [page],
  );

  useEffect(() => {
    if (page) document.title = `${page.title} — Vee`;
  }, [page]);

  if (!page) return <NotFoundPage />;

  return (
    <main id="main" className="content-page">
      <article aria-labelledby="content-title">
        <header>
          <h1 id="content-title">{page.title}</h1>
          {page.modified && <p>Last updated {formatDay(page.modified)}</p>}
        </header>
        <div className="content-body">{body}</div>
      </article>
    </main>
  );
}
