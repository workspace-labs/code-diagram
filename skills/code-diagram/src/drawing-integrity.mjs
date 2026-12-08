import { createHash } from 'node:crypto';
import { Refusal } from './refusal.mjs';

const originalSeal = /<template id="drawing-integrity">([^<]*)<\/template>\n/u;
const markedSeal = /<template id="marked-integrity">([^<]*)<\/template>\n/u;
const panels = /<aside class="panel" id="panel-(\d+)"[^>]*>[\s\S]*?<\/aside>/gu;
const anchors = /<a\b([^>]*)>[\s\S]*?<\/a>/gu;
const message = 'This diagram file was changed after it was drawn.';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function decode(text) {
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'").replaceAll('&amp;', '&');
}

// The agreement fingerprint includes private evidence available only at draw
// time. Seal the actual public claim separately so it can be checked offline.
function boxClaims(html, record) {
  const linked = new Map();
  for (const [anchor, attrs] of html.matchAll(anchors)) {
    const target = attrs.match(/\bhref="#(?:(?:copy-|end-)?panel|columns)-(\d+)(?:-\d+)?"/u);
    if (!target) continue;
    const number = Number(target[1]);
    if (!linked.has(number)) linked.set(number, []);
    linked.get(number).push(anchor);
  }
  const pageByNumber = new Map();
  for (const [page, numbers] of record.pages) {
    for (const number of numbers) pageByNumber.set(number, page);
  }
  const claims = Array.from(html.matchAll(panels), ([panel, id]) => {
    const number = Number(id);
    const title = decode(panel.match(/<h2 id="name-\d+">([^<]*)<\/h2>/u)?.[1] ?? '');
    const fingerprint = hash([panel, linked.get(number), pageByNumber.get(number), record.tails?.[id]]);
    return { number, title, fingerprint };
  });
  const numbers = new Set(claims.map(box => box.number));
  const unassigned = [...linked].filter(([number]) => !numbers.has(number));
  // Also protect the inputs that can alter redaction or cause files to be
  // counted as new, even when no visible panel changed.
  // Cover the visible drawing, including captions in the columns dialog
  // outside main. A standalone caption has no individual proof box to name.
  const title = html.match(/<title>[^<]*<\/title>/u)?.[0];
  const body = html.slice(html.indexOf('<body>'), html.indexOf('<template id="source-comparison">'))
    .replace(/<nav class="look-links"[\s\S]*?<\/nav>/u, '');
  return { claims, context: hash([record, title, body, unassigned]) };
}

function savedRecord(html) {
  const entry = html.match(/<template id="source-comparison">([^<]*)<\/template>/u);
  if (entry) return JSON.parse(decode(entry[1]));
  return null;
}

export function sealDrawing(html, marked = false) {
  html = html.replace(marked ? markedSeal : originalSeal, '');
  const record = savedRecord(html);
  if (!record?.skillVersion) return html;
  const claims = boxClaims(html, record);
  const manifest = JSON.stringify(claims);
  // Keep copies of labels inert, including markup or markup-like source text.
  const payload = Buffer.from(manifest).toString('base64url');
  const name = marked ? 'marked-integrity' : 'drawing-integrity';
  return html.replace('</head>', () => '<template id="' + name + '">' + hash(payload) + '.' +
    payload + '</template>\n</head>');
}

export function unsealMarkedDrawing(html) {
  return html.replace(markedSeal, '');
}

export function assertDrawingIntact(html) {
  const marked = html.includes('<style id="comparison-colours">');
  const seal = html.match(marked ? markedSeal : originalSeal);
  let expected, actual;
  try {
    const record = savedRecord(html);
    // Older diagrams have no integrity record. The caller handles their age.
    if (!record?.skillVersion && !seal) return;
    if (!record || !seal) throw new Error();
    const [checksum, payload] = seal[1].split('.');
    if (hash(payload) !== checksum) throw new Error();
    expected = JSON.parse(Buffer.from(payload, 'base64url').toString());
    actual = boxClaims(html, record);
  } catch {
    throw new Refusal(message);
  }
  const current = new Map(actual.claims.map(box => [box.number, box.fingerprint]));
  const altered = [];
  for (const box of expected.claims) {
    if (current.get(box.number) !== box.fingerprint) {
      const label = box.title.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();
      altered.push('Box ' + box.number + ' — ' + label + '.');
    }
    current.delete(box.number);
  }
  for (const number of current.keys()) altered.push('Box ' + number + '.');
  if (altered.length || expected.claims.length !== actual.claims.length || expected.context !== actual.context) {
    throw new Refusal([message, ...altered.map((line, i) => (i + 1) + '. ' + line)].join('\n'));
  }
}
