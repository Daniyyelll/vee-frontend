import type { MouseEvent } from "react";
import { contentPageFromPath } from "./routes";

/**
 * In-app navigation for a link click. Modified clicks (new tab or window) and
 * policy pages, whose content only arrives with the page from the server, are
 * left to the browser.
 */
export function navigateTo(event: MouseEvent<HTMLAnchorElement>, path: string) {
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    contentPageFromPath(path)
  )
    return;
  event.preventDefault();
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}
