import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { htmlToText } from "./text";

describe("htmlToText", () => {
  it.each([
    [
      "Delivery &#8211; Greater Cairo",
      "Delivery \u2013 Greater Cairo",
      "fixture: shipping rate name",
    ],
    ["Lip Balm &times; 1", "Lip Balm \u00d7 1", "fixture: shipping meta"],
    [
      "Add to cart: &ldquo;Lip Balm&rdquo;",
      "Add to cart: \u201cLip Balm\u201d",
      "fixture: add-to-cart label",
    ],
    ["Lip Balm", "Lip Balm", "plain text is unchanged"],
    ["", "", "empty"],
    ["Rose &amp; Oud", "Rose & Oud", "named entity"],
    ["Rose & Oud", "Rose & Oud", "bare ampersand"],
    ["Delivery &#x2013; Giza", "Delivery \u2013 Giza", "hex entity"],
    ["Lip &lt;3 Balm", "Lip <3 Balm", "encoded angle bracket is text"],
    ["&amp;#8211;", "&#8211;", "decodes exactly once"],
    ["170,00&nbsp;EGP", "170,00\u00a0EGP", "keeps a no-break space"],
    ["  Lip Balm \n", "Lip Balm", "trims the ends"],
  ])("decodes %j to %j (%s)", (html, text) => {
    expect(htmlToText(html)).toBe(text);
  });

  it.each([
    [
      "<p>Soft, tinted balm.</p>\n",
      "Soft, tinted balm.",
      "wpautop paragraph",
    ],
    [
      "<p>First.</p>\n<p>Second.</p>\n",
      "First.\nSecond.",
      "wpautop paragraphs keep their line break",
    ],
    ["<strong>Rich</strong> &amp; soft", "Rich & soft", "inline markup"],
    ["Lip<script>alert(1)</script> Balm", "Lip Balm", "drops script text"],
    ["Lip<style>p { color: red }</style> Balm", "Lip Balm", "drops style"],
  ])("reduces %j to %j (%s)", (html, text) => {
    expect(htmlToText(html)).toBe(text);
  });

  it("keeps decoded markup as text when React renders it", () => {
    const text = htmlToText("&lt;img src=x onerror=alert(1)&gt;Lip Balm");
    const { container } = render(<p>{text}</p>);

    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("<img src=x onerror=alert(1)>Lip Balm");
  });
});
