// A diagram is a plain local file: markup, styles and embedded fonts, with no
// script and nothing that reaches outside the folder. Every released version
// writes only the elements and attributes listed here: every tag and attribute
// name in the drawing code, checked against 192 genuine files from 0.2.0 to
// 0.5.0 (drawn, marked, rechecked, deeper pages and Notes, all four looks). Anything else was added by someone else and must never be checked,
// marked or republished as the tool's own file. Of these attributes only href
// and style can name a resource, and both are checked below. A link to another
// file may stand only in the look switcher, and the caller checks that it names
// one of the drawing's own looks. Text and attributes may hold only the five
// character references the tool writes (&amp; &lt; &gt; &quot; &#39;), so a
// style is read exactly as a browser reads it and nothing else is spelled out.

const elements = new Set([
  'html', 'head', 'body', 'meta', 'title', 'style', 'header', 'main', 'nav', 'section', 'aside', 'div', 'p',
  'span', 'a', 'b', 'i', 'u', 'strong', 'small', 'code', 'pre', 'h1', 'h2', 'h3', 'h4',
  'ul', 'li', 'label', 'input', 'fieldset', 'template', 'wbr', 'br', 'svg', 'g', 'path', 'polyline', 'text',
]);
const attributes = new Set([
  'class', 'id', 'lang', 'charset', 'name', 'content', 'href', 'role', 'tabindex', 'type', 'checked', 'style',
  'focusable', 'viewBox', 'preserveAspectRatio', 'vector-effect', 'transform', 'd', 'x', 'y', 'points',
  'width', 'height', 'title',
  'aria-current', 'aria-hidden', 'aria-label', 'aria-labelledby',
  'data-band', 'data-before', 'data-before-count', 'data-commit', 'data-date', 'data-dirty', 'data-end-line',
  'data-file', 'data-fingerprint', 'data-from', 'data-groups', 'data-kind', 'data-line-shift', 'data-pen-box',
  'data-pen-note', 'data-reason', 'data-ref', 'data-screen', 'data-short-commit', 'data-start-line', 'data-to',
  'data-singular-count', 'data-read-lines', 'data-changed', 'data-rechecked',
]);
const toolComments = new Set(['previously-clear', 'previously-hidden']);
const startTag = /<([A-Za-z][A-Za-z0-9]*)((?:\s+[^\s"'<>/=]+(?:="[^"]*")?)*)\s*(\/?)>/y;
const attribute = /\s+([^\s"'<>/=]+)(?:="([^"]*)")?/gu;

// The tool escapes attribute text as &amp; &lt; &gt; &quot; and &#39; only.
// Any other reference could decode to a character the style check never saw.
function decodeAttribute(value) {
  const rest = value.replace(/&(?:amp|lt|gt|quot|#39);/gu, '');
  if (rest.includes('&')) return undefined;
  return value.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'").replaceAll('&amp;', '&');
}

// Styles may use embedded data only. Escapes could spell a loading function.
function cssProblem(css) {
  if (/\\|@import|expression\s*\(|behaviou?r\s*:|-moz-binding|javascript:|image-set\s*\(|cross-fade\s*\(|element\s*\(|(?<![\w-])src\s*\(/iu.test(css)) {
    return true;
  }
  for (const match of css.matchAll(/url\(\s*(["']?)/giu)) {
    const start = match.index + match[0].length;
    if (!/^data:/iu.test(css.slice(start, start + 5))) return true;
  }
  return false;
}

// A link either opens a place in the same page or, in the look switcher, one of
// the other looks beside it: one encoded filename, never a folder or a scheme.
function localHref(value, inSwitcher) {
  if (/^#[\w:.-]+$/u.test(value)) return true;
  if (!inSwitcher || !/^\.\/[\w\-.!~*'()%]+$/u.test(value)) return false;
  let name;
  try {
    name = decodeURIComponent(value.slice(2));
  } catch {
    return false;
  }
  // A colon or a backslash is legal in a macOS filename; the encoding keeps it
  // in the name, and the caller checks the name is one of the drawing's looks.
  return name !== '.' && name !== '..' && !name.includes('/');
}

function tagProblem(name, attrs, inSwitcher) {
  if (!elements.has(name.toLowerCase())) return true;
  const values = new Map();
  for (const [, attr, raw] of attrs.matchAll(attribute)) {
    if (!attributes.has(attr) || values.has(attr)) return true;
    const value = raw === undefined ? undefined : decodeAttribute(raw);
    if (raw !== undefined && value === undefined) return true;
    values.set(attr, value);
  }
  if (values.has('href') && !localHref(values.get('href') ?? '', inSwitcher)) return true;
  if (values.has('style') && cssProblem(values.get('style') ?? '')) return true;
  const lower = name.toLowerCase();
  if (lower === 'input' && !['radio', 'checkbox'].includes(values.get('type'))) return true;
  if (lower === 'meta' && values.has('name') && values.get('name') !== 'viewport') return true;
  return false;
}

export function hasForeignContent(html) {
  let at = 0;
  if (/^<!doctype html>/iu.test(html)) at = '<!doctype html>'.length;
  // Outside the styles, every & starts one of the five references the tool writes.
  if (/&(?!(?:amp|lt|gt|quot|#39);)/u.test(html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gu, ''))) return true;
  const switcher = html.match(/<nav class="look-links"[^>]*>[\s\S]*?<\/nav>/u);
  const inSwitcher = index => switcher !== null && index > switcher.index && index < switcher.index + switcher[0].length;
  for (let open = html.indexOf('<', at); open !== -1; open = html.indexOf('<', at)) {
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4);
      if (end === -1 || !toolComments.has(html.slice(open + 4, end))) return true;
      at = end + 3;
      continue;
    }
    const close = /<\/([A-Za-z][A-Za-z0-9]*)\s*>/y;
    close.lastIndex = open;
    const closing = close.exec(html);
    if (closing) {
      if (!elements.has(closing[1].toLowerCase())) return true;
      at = close.lastIndex;
      continue;
    }
    startTag.lastIndex = open;
    const tag = startTag.exec(html);
    if (!tag || tagProblem(tag[1], tag[2], inSwitcher(open))) return true;
    at = startTag.lastIndex;
    if (tag[1].toLowerCase() === 'style') {
      const end = html.toLowerCase().indexOf('</style', at);
      if (end === -1 || cssProblem(html.slice(at, end))) return true;
      at = end;
    }
  }
  return false;
}
