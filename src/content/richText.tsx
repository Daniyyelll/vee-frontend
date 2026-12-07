import { Fragment } from "react";
import type { ReactNode } from "react";
import { navigateTo } from "../navigation";

// Policy pages are written by staff in wp-admin and arrive as HTML in the boot
// JSON. The theme already strips them to a short list of tags (wp_kses in
// inc/pages.php); this is the second, independent filter: it builds React
// elements from an allow-list, so nothing the HTML says can become a script,
// an event handler, a style or an image, even if the server filter is wrong.
//
// Why DOMParser: the document it creates is inert (see api/woo/text.ts), so
// parsing never runs scripts or loads images. Nothing here uses innerHTML.

/** Elements kept as they are (attributes are always dropped). */
const KEEP: Record<string, string> = {
  p: "p",
  h1: "h2", // the page title is the page's only h1
  h2: "h2",
  h3: "h3",
  h4: "h4",
  h5: "h4",
  h6: "h4",
  ul: "ul",
  ol: "ol",
  li: "li",
  strong: "strong",
  b: "strong",
  em: "em",
  i: "em",
  blockquote: "blockquote",
  br: "br",
  hr: "hr",
  table: "table",
  thead: "thead",
  tbody: "tbody",
  tfoot: "tfoot",
  tr: "tr",
  th: "th",
  td: "td",
};

/** Dropped with everything inside them. */
const DROP = new Set([
  "script",
  "style",
  "template",
  "noscript",
  "iframe",
  "object",
  "embed",
  "img",
  "picture",
  "video",
  "audio",
  "svg",
  "math",
  "form",
  "input",
  "button",
  "select",
  "textarea",
  "head",
  "title",
  "link",
  "meta",
]);

/** Containers where whitespace between children is layout, not text. */
const BLOCK_PARENTS = new Set([
  "body",
  "div",
  "section",
  "article",
  "figure",
  "ul",
  "ol",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "blockquote",
]);

const VOID = new Set(["br", "hr"]);

type SafeLink = { href: string; internal: boolean } | null;

/** A link target the storefront may render, or null to keep only the text. */
function safeLink(raw: string | null): SafeLink {
  const href = (raw ?? "").trim();
  if (!href) return null;
  if (href.startsWith("#")) return { href, internal: false };
  if (/^\/(?!\/)/.test(href)) return { href, internal: true };
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null; // relative paths like "terms" or garbage
  }
  if (url.origin === window.location.origin) {
    return { href: url.pathname + url.search + url.hash, internal: true };
  }
  if (url.protocol === "https:" || url.protocol === "http:") {
    return { href: url.href, internal: false };
  }
  if (url.protocol === "mailto:" || url.protocol === "tel:") {
    return { href, internal: false };
  }
  return null; // javascript:, data:, protocol-relative and anything else
}

function convert(node: Node, parentIsBlock: boolean, key: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? "";
    return parentIsBlock && !text.trim() ? null : text;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const element = node as Element;
  const name = element.localName;
  if (DROP.has(name)) return null;

  if (name === "a") {
    const children = convertChildren(element, false);
    const link = safeLink(element.getAttribute("href"));
    if (!link) return <Fragment key={key}>{children}</Fragment>;
    const { href, internal } = link;
    return (
      <a
        key={key}
        href={href}
        rel={/^https?:/.test(href) ? "noopener noreferrer" : undefined}
        onClick={internal ? (event) => navigateTo(event, href) : undefined}
      >
        {children}
      </a>
    );
  }

  const tag = KEEP[name];
  if (!tag) {
    // Unknown wrapper (div, span, figure, u…): keep what is inside it.
    return (
      <Fragment key={key}>
        {convertChildren(element, BLOCK_PARENTS.has(name))}
      </Fragment>
    );
  }
  if (VOID.has(tag)) {
    const Void = tag as "br" | "hr";
    return <Void key={key} />;
  }
  const Tag = tag as "p";
  return (
    <Tag key={key}>{convertChildren(element, BLOCK_PARENTS.has(name))}</Tag>
  );
}

function convertChildren(element: Element, isBlock: boolean): ReactNode[] {
  return Array.from(element.childNodes, (child, index) =>
    convert(child, isBlock, index),
  );
}

/** Staff-written page HTML as React elements, reduced to the allow-list. */
export function richTextToReact(html: string): ReactNode[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return convertChildren(doc.body, true);
}
