// Store API text (names, descriptions, shipping rates, reviews) arrives as
// HTML: entities such as "&#8211;" and, in descriptions, markup such as
// "<p>…</p>". The mappers call htmlToText() exactly once per field, and React
// then escapes the plain-text result as usual.
//
// Why DOMParser: the document it creates is inert, so scripts never run,
// images never load, and inline event handlers never fire. Do not swap this
// for `element.innerHTML = html` on the live document: an
// `<img src=x onerror=…>` fires even if that element is never attached.

/** `htmlToText("Delivery &#8211; Giza")` → `"Delivery – Giza"`. */
export function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.body.querySelectorAll("script, style").forEach((node) => node.remove());
  return (doc.body.textContent ?? "").trim();
}
