import type { MouseEvent } from "react";
import { bootClosed } from "./boot";
import { contentPageFromPath } from "./routes";

/**
 * In-app navigation for a link click. Modified clicks (new tab or window),
 * policy pages, whose content only arrives with the page from the server, and
 * every link while the store is closed to this visitor (the server answers with
 * the holding page) are left to the browser.
 */
export function navigateTo(event: MouseEvent<HTMLAnchorElement>, path: string) {
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    contentPageFromPath(path) ||
    bootClosed()
  )
    return;
  event.preventDefault();
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}
