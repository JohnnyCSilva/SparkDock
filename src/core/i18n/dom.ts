/**
 * Translates the page as it renders: every text node and the title / aria-label / placeholder /
 * alt attributes, through `translate` (see index.ts). One MutationObserver; it only works when
 * the DOM changes, and a text that is already Portuguese (or a number) costs one map lookup.
 * Skipped: anything under `translate="no"`, text typed into fields, and scripts/styles.
 * What it wrote is remembered, so a translation is never translated again ("Date" -> "Data",
 * which is also the English key for "Dados").
 */

const ATTRS = ["title", "aria-label", "placeholder", "alt"] as const;
const SKIP_TEXT = '[translate="no"], textarea, [contenteditable="true"], script, style';
const SKIP_ATTR = '[translate="no"]';
const HAS_LETTERS = /[A-Za-z]{2}/;

type Translate = (en: string) => string;

/** Text node -> the value we last wrote into it. */
const wroteText = new WeakMap<Node, string>();
/** Element -> attribute -> the value we last wrote. */
const wroteAttr = new WeakMap<Element, Map<string, string>>();

function textNode(node: Text, translate: Translate) {
  const v = node.nodeValue;
  if (!v || !HAS_LETTERS.test(v) || wroteText.get(node) === v) return;
  const parent = node.parentElement;
  if (!parent || parent.closest(SKIP_TEXT)) return;
  const next = translate(v);
  if (next === v) return;
  wroteText.set(node, next);
  node.nodeValue = next;
}

function attribute(el: Element, name: string, translate: Translate) {
  const v = el.getAttribute(name);
  if (!v || !HAS_LETTERS.test(v) || wroteAttr.get(el)?.get(name) === v || el.closest(SKIP_ATTR)) return;
  const next = translate(v);
  if (next === v) return;
  let map = wroteAttr.get(el);
  if (!map) wroteAttr.set(el, (map = new Map()));
  map.set(name, next);
  el.setAttribute(name, next);
}

const SELECTOR = ATTRS.map((a) => `[${a}]`).join(",");

function subtree(root: Node, translate: Translate) {
  if (root.nodeType === Node.TEXT_NODE) {
    textNode(root as Text, translate);
    return;
  }
  if (!(root instanceof Element) || root.closest(SKIP_ATTR)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) textNode(n as Text, translate);
  for (const name of ATTRS) if (root.hasAttribute(name)) attribute(root, name, translate);
  root.querySelectorAll(SELECTOR).forEach((el) => {
    for (const name of ATTRS) if (el.hasAttribute(name)) attribute(el, name, translate);
  });
}

let installed = false;

export function installTranslator(translate: Translate): void {
  if (installed || typeof document === "undefined") return;
  installed = true;
  const next = translate(document.title);
  if (next !== document.title) document.title = next;
  subtree(document.body, translate);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "characterData") textNode(r.target as Text, translate);
      else if (r.type === "attributes" && r.attributeName) attribute(r.target as Element, r.attributeName, translate);
      else r.addedNodes.forEach((n) => subtree(n, translate));
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
}
