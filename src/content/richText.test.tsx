import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { richTextToReact } from "./richText";

afterEach(() => {
  window.history.replaceState({}, "", "/");
  vi.restoreAllMocks();
});

function renderHtml(html: string) {
  return render(<div data-testid="body">{richTextToReact(html)}</div>).container
    .firstElementChild as HTMLElement;
}

it("keeps the structure staff write in the block editor", () => {
  const body = renderHtml(
    '<h2 class="wp-block-heading">Who we are</h2>\n' +
      "<p>We are <strong>Vee</strong>, <em>a moment</em> for you.</p>\n" +
      '<ul class="wp-block-list">\n<li>One</li>\n<li>Two</li>\n</ul>\n' +
      "<ol><li>First</li></ol><h3>Small</h3><h4>Smaller</h4>" +
      "<blockquote><p>Quoted</p></blockquote><hr>" +
      "<p>Line<br>break</p>",
  );
  expect(body.innerHTML).toBe(
    "<h2>Who we are</h2>" +
      "<p>We are <strong>Vee</strong>, <em>a moment</em> for you.</p>" +
      "<ul><li>One</li><li>Two</li></ul>" +
      "<ol><li>First</li></ol><h3>Small</h3><h4>Smaller</h4>" +
      "<blockquote><p>Quoted</p></blockquote><hr>" +
      "<p>Line<br>break</p>",
  );
});

it("keeps simple tables", () => {
  const body = renderHtml(
    '<figure class="wp-block-table"><table>\n<thead><tr><th>Area</th><th>Days</th></tr></thead>\n' +
      "<tbody>\n<tr><td>Cairo</td><td>2</td></tr>\n</tbody></table></figure>",
  );
  expect(body.innerHTML).toBe(
    "<table><thead><tr><th>Area</th><th>Days</th></tr></thead>" +
      "<tbody><tr><td>Cairo</td><td>2</td></tr></tbody></table>",
  );
});

it("maps b and i to strong and em, and demotes h1 under the page title", () => {
  const body = renderHtml(
    "<h1>Title</h1><p><b>bold</b> <i>it</i></p><h5>x</h5>",
  );
  expect(body.innerHTML).toBe(
    "<h2>Title</h2><p><strong>bold</strong> <em>it</em></p><h4>x</h4>",
  );
});

it("never turns scripts, styles, frames, images or forms into elements", () => {
  const body = renderHtml(
    "<p>Safe</p><script>alert(1)</script><style>p{}</style>" +
      '<iframe src="https://evil.example"></iframe>' +
      '<img src="x" onerror="alert(1)"><svg><script>alert(2)</script></svg>' +
      '<form action="https://evil.example"><input name="q"><button>Go</button></form>' +
      "<template><p>hidden</p></template><noscript>no</noscript>",
  );
  expect(body.innerHTML).toBe("<p>Safe</p>");
});

it("drops every attribute except a safe link target", () => {
  const body = renderHtml(
    '<p id="x" class="has-text-color" style="color:red" onclick="alert(1)">Text</p>',
  );
  expect(body.innerHTML).toBe("<p>Text</p>");
});

it("unwraps containers it does not know, keeping their text", () => {
  const body = renderHtml(
    '<div class="wp-block-group"><p>In a group</p></div><p><span style="x">span</span> <u>u</u></p>',
  );
  expect(body.innerHTML).toBe("<p>In a group</p><p>span u</p>");
});

it("keeps https, mailto and tel links, and drops any other scheme", () => {
  const body = renderHtml(
    '<p><a href="https://instagram.com/vee" target="_blank">IG</a> ' +
      '<a href="mailto:hello@vee.example">mail</a> ' +
      '<a href="tel:+201000000000">call</a> ' +
      '<a href="javascript:alert(1)">js</a> ' +
      '<a href="//evil.example/x">proto</a> ' +
      '<a href="data:text/html,x">data</a></p>',
  );
  expect(body.innerHTML).toBe(
    '<p><a href="https://instagram.com/vee" rel="noopener noreferrer">IG</a> ' +
      '<a href="mailto:hello@vee.example">mail</a> ' +
      '<a href="tel:+201000000000">call</a> js proto data</p>',
  );
});

it("links to this site by path and moves inside the app", async () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const body = renderHtml(
    `<p><a href="${window.location.origin}/collection">full</a> ` +
      '<a href="/collection/lip-care">path</a> <a href="#returns">anchor</a></p>',
  );
  expect(body.innerHTML).toBe(
    '<p><a href="/collection">full</a> <a href="/collection/lip-care">path</a> ' +
      '<a href="#returns">anchor</a></p>',
  );

  await userEvent.click(body.querySelector('a[href="/collection/lip-care"]')!);
  expect(window.location.pathname).toBe("/collection/lip-care");
});
