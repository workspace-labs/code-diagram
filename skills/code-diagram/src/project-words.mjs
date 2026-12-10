// Drawing HTML is produced by our renderers and integrity-checked before this
// walk. Read only their project-bearing slots. In particular a line number,
// path through an SVG, panel id or sentence in a hint is never source text.
const decode = text => text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"')
  .replaceAll('&#39;', "'").replaceAll('&amp;', '&');

function has(node, cls) {
  return node?.classes.includes(cls);
}

function ancestor(node, cls) {
  for (let at = node; at; at = at.parent) if (has(at, cls)) return at;
}

function boxNumber(node) {
  const id = node.attrs.id || node.attrs.href || '';
  return Number(/(?:card|panel)-(\d+)(?:-\d+)?$/u.exec(id)?.[1]);
}

function* attributes(node) {
  const a = node.attrs;
  if (a['data-file']) yield a['data-file'];
  if (a['data-screen']) yield a['data-screen'];
  if (has(node, 'lane-path') && a['aria-label']) yield a['aria-label'];
  if (has(node, 'board-drop') && a['aria-label']?.startsWith('Opens Screen: ')) {
    yield a['aria-label'].slice('Opens Screen: '.length);
  }
  for (const attr of ['data-ref', 'data-from', 'data-to']) {
    const ref = a[attr];
    // The part-catalog addresses are generated. Additional board-card IDs
    // are supplied by the project and can also appear only on a wire.
    if (ref && !/^(?:(?:frontend|database|keys)\.\d+|backend\.\d+(?:\.no)?|api\.\d+\.(?:caller|door))$/u.test(ref)) yield ref;
  }
}

// A released frontend graph drew every screen title before its proof panels.
// Only omit the joining arrow when the two complete project titles were seen.
function joinedScreenTitles(claim, titles) {
  const join = ' → ';
  for (let at = claim.indexOf(join); at !== -1; at = claim.indexOf(join, at + join.length)) {
    if (titles.has(claim.slice(0, at)) && titles.has(claim.slice(at + join.length))) return true;
  }
  return false;
}

function words(node, record, overview, claims, legacyFrontend) {
  const { parent, tag, attrs, text } = node;
  if (!text.trim()) return;
  const origins = record?.wordOrigins;
  if (tag === 'h1' && parent?.tag === 'header') return text.replace(/ $/u, '');
  if (tag === 'h2' && parent?.tag === 'main' && !overview) return text;
  // Source rows are read with their recorded mask positions in saved-query-values.
  const panel = ancestor(node, 'panel');
  if (panel) {
    const n = boxNumber(panel);
    if (tag === 'h2' && /^name-\d+$/u.test(attrs.id) && !(overview && n <= 5) && !origins?.opens?.includes(n)) return text;
    if (tag === 'p' && has(node, 'file') && parent === panel) return text;
    if (tag === 'p' && parent?.claim) {
      if (origins?.claims?.[n]) return origins.claims[n].map(([start, end]) => text.slice(start, end));
      const role = record?.roles?.[n];
      if (['frontend:opens', 'database:link'].includes(role?.[0]) && role[2]?.length === 2) {
        return role[2].map(anchor => anchor[0]);
      }
      if (legacyFrontend.arrows.has(n) && joinedScreenTitles(text, legacyFrontend.screens)) return;
      return text;
    }
  }

  if (has(node, 'board-line') || (has(node, 'board-tag') && has(parent, 'board-box') && !has(node, 'changed-tag'))) return text;
  if (tag === 'strong' && has(parent, 'board-box')) return text.split(' · ');
  if (has(node, 'board-label') && (ancestor(parent, 'board-columns') || has(parent, 'board-stages') ||
      has(node, 'board-mobile-stage') || has(node, 'board-path') || has(node, 'gb-col-name'))) return text;
  if (has(parent, 'gb-lane-head') && tag === 'h4') {
    if (ancestor(node, 'part-board')?.attrs['data-kind'] !== 'database' && !origins?.frontendGroups) return text;
    return;
  }
  if (has(parent, 'lane-stage-row') || has(node, 'lane-mobile-stage')) {
    if (ancestor(node, 'part-board')?.attrs['data-kind'] === 'backend' && !origins?.backendStages) return text;
    return;
  }
  if (has(node, 'lane-heading')) {
    // Multi-result lanes add an ordinal to the same name carried by lane-path.
    return text.replace(/ · \d+ of \d+$/u, '');
  }
  if (tag === 'span' && parent?.tag === 'label') {
    const id = parent.inputId ?? '';
    if (/^end-path-\d+$/u.test(id)) return text;
    const part = /^part-(frontend|backend|api|database|keys)-g\d+$/u.exec(id)?.[1];
    if (part === 'database') return text.replace(/^Linked to /u, '');
    if (part && !(part === 'frontend' && origins?.frontendGroups)) return text;
  }

  if (has(node, 'end-title') || has(node, 'end-caption') || has(node, 'box-title') || has(node, 'box-description')) return text;
  if (has(node, 'part-title')) {
    if (has(parent, 'gb-source') && !parent.attrs.id && ancestor(node, 'gb-columns')) return;
    if (origins?.opens?.includes(boxNumber(parent)) && has(parent, 'gb-link')) return;
    if (has(parent, 'gb-entry')) {
      const value = origins?.opens?.includes(boxNumber(parent)) ? text.replace(/ · Opens$/u, '') : text;
      return value.split(/ → | · /u);
    }
    return text;
  }
  if (has(node, 'part-quiet') && !has(parent, 'gb-sheet')) {
    const n = boxNumber(parent);
    if (claims.get(n) === text && origins?.claims?.[n]) return origins.claims[n].map(([start, end]) => text.slice(start, end));
    return text;
  }
  if (tag === 'h3' && /^columns-heading-\d+$/u.test(attrs.id)) return text;
}

export function* projectWords(html, record) {
  const body = html.match(/<body>([\s\S]*?)(?:<template id="source-comparison">|<\/body>)/u)?.[1] ?? '';
  const overview = body.includes('<div class="flow overview">');
  const markup = body.replace(/<style\b[^>]*>[\s\S]*?<\/style>|<!--[\s\S]*?-->/gu, '');
  const claims = new Map();
  if (record?.wordOrigins?.claims) {
    const panels = /<aside class="panel" id="panel-(\d+)"[^>]*>([\s\S]*?)<\/aside>/gu;
    for (const [, number, panel] of body.matchAll(panels)) {
      const description = panel.match(/<h3>What the agent says it does<\/h3><p>([^<]*)<\/p>/u);
      if (description) claims.set(Number(number), decode(description[1]));
    }
  }
  const stack = [];
  const legacyFrontend = { screens: new Set(), arrows: new Set() };
  for (const [token] of markup.matchAll(/<[^>]+>|[^<]+/gu)) {
    const parent = stack.at(-1);
    if (token.startsWith('</')) {
      const node = stack.pop();
      if (!node) continue;
      if (node.tag === 'h3' && node.text === 'What the agent says it does' && node.parent?.tag === 'section') node.parent.claim = true;
      if (!record?.wordOrigins && has(node, 'part-title') && node.parent?.attrs['data-kind'] === 'screen' &&
          ancestor(node, 'part-board')?.attrs['data-kind'] === 'frontend') legacyFrontend.screens.add(node.text);
      const word = words(node, record, overview, claims, legacyFrontend);
      if (Array.isArray(word)) yield* word;
      else if (word) yield word;
    } else if (token.startsWith('<')) {
      const tag = /^<([\w-]+)/u.exec(token)?.[1];
      if (!tag) continue;
      const attrs = Object.fromEntries([...token.matchAll(/\s([\w:-]+)="([^"]*)"/gu)].map(([, key, value]) => [key, decode(value)]));
      const node = { tag, attrs, parent, classes: (attrs.class ?? '').split(' '), text: '' };
      if (!record?.wordOrigins && tag === 'a' && (has(node, 'gb-link') || has(node, 'gb-entry')) &&
          ancestor(parent, 'part-board')?.attrs['data-kind'] === 'frontend') legacyFrontend.arrows.add(boxNumber(node));
      yield* attributes(node);
      if (tag === 'input' && parent?.tag === 'label') parent.inputId = attrs.id;
      if (!['input', 'br', 'wbr', 'hr', 'img'].includes(tag) && !token.endsWith('/>')) stack.push(node);
    } else if (parent) {
      parent.text += decode(token);
    }
  }
}
