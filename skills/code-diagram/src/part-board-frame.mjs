import { Refusal } from './refusal.mjs';

export function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function filters(kind, groups) {
  if (!groups.length) return '';
  const labels = [{ id: 'all', label: 'Everything' }, ...groups];
  const rules = [];
  const used = new Set();
  const controls = labels.map(({ id, label }, i) => {
    if (!/^[a-z][a-z0-9-]*$/u.test(id) || used.has(id)) throw new Error('Invalid generated filter id.');
    used.add(id);
    const inputId = 'part-' + kind + '-' + id;
    if (i) rules.push('#part-' + kind + ':has(#' + inputId + ':checked) [data-groups]:not([data-groups~="' + id + '"]) { opacity:var(--faded-card-opacity); --part-ink:var(--quiet); }');
    return '<label><input type="radio" name="part-' + kind + '" id="' + inputId + '"' + (i ? '' : ' checked') +
      '><span>' + escape(label) + '</span></label>';
  }).join('');
  return '<style>' + rules.join('\n') + '</style><fieldset class="part-filters end-filter" aria-label="Highlight a path">' + controls + '</fieldset>';
}

export function frame({ kind, title, subtitle, key, groups, map, sideTitle, side, bandTitle, bandNote, band, counts }) {
  const legend = [...key, {kind:'checked',label:'CHECKED'}, {kind:'found-only',label:'FILE FOUND ONLY'}].map(entry =>
    '<li><i aria-hidden="true" class="part-symbol symbol-' + escape(entry.kind) + '"></i>' + escape(entry.label) + '</li>').join('');
  const heading = (label, note) => '<h3>' + escape(label) + '</h3>' + (note ? '<p class="part-note">' + escape(note) + '</p>' : '');
  return '<div class="part-board" id="part-' + kind + '" data-kind="' + kind + '">' +
    '<div class="part-tools"><div class="part-key board-frame"><b class="board-label">Key</b><ul>' + legend +
    '</ul></div>' + filters(kind, groups || []) + '</div><div class="part-middle"><section class="part-main board-frame">' +
    heading(title, subtitle) + map + '</section>' +
    (side ? '<aside class="part-side"><h3 class="board-label">' + escape(sideTitle) + '</h3><div class="part-cards">' + side + '</div></aside>' : '') +
    '</div>' + (band ? '<section class="part-band board-frame">' + heading(bandTitle, bandNote) +
    '<div class="part-cards">' + band + '</div></section>' : '') +
    '<div class="part-counts board-frame"><b class="board-label">Counts</b>' + counts.map(n => '<span>' + escape(n) + '</span>').join('') + '</div></div>';
}

export function boardContext(registry, returns, hand, copies = new Map(), overlay) {
  const anchors = new Set();
  const used = new Set();
  function info(item) {
    const entry = registry.get(item);
    if (!entry) throw new Error('A board references an unregistered proof.');
    return entry;
  }
  function link(item) {
    const {number} = info(item);
    used.add(item);
    if (!anchors.has(number)) {
      anchors.add(number);
      return { id: 'card-' + number, href: '#panel-' + number };
    }
    if (!copies.has(item)) copies.set(item, []);
    const aliases = copies.get(item);
    const suffix = number + '-' + (aliases.length + 1);
    aliases.push(suffix);
    return { id: 'copy-card-' + suffix, href: '#copy-panel-' + suffix };
  }
  function card(item, options = {}) {
    const { number, checked, title } = info(item);
    used.add(item);
    const address = options.href !== undefined || options.id !== undefined
      ? { href: options.href ?? '#panel-' + number, id: options.id ?? 'card-' + number }
      : link(item);
    if (address.id === 'card-' + number) anchors.add(number);
    const {href:target, id} = address;
    const kind = options.kind || 'step';
    const tag = options.tag ? '<small class="part-tag">' + escape(options.tag) + '</small>' : '';
    const quiet = options.quiet ? '<span class="part-quiet">' + escape(options.quiet) + '</span>' : '';
    const inner = options.inner ?? '<strong class="part-title">' + escape(options.title ?? title) + '</strong>' + tag + quiet;
    const dot = '<i role="img" aria-label="' + (checked ? 'Checked' : 'File found only') +
      '" class="board-dot ' + (checked ? 'checked' : 'found-only') + '"></i>';
    const groups = Array.isArray(options.groups) ? options.groups.join(' ') : (options.groups ?? '');
    return '<a class="part-card part-' + escape(kind) + (options.className ? ' ' + escape(options.className) : '') +
      '" data-kind="' + escape(kind) + '" data-groups="' + escape(groups) + '"' + (id ? ' id="' + escape(id) + '"' : '') +
      ' href="' + escape(target) + '">' + inner + dot + '</a>';
  }
  return { card, link, info, frame, escape, hand, overlay, returnTo(item, id) { returns.set(item, id); },
    checkExtras(items) {
      if (items.some(item => !used.has(item))) throw new Refusal('1. A new board card has no place on its board. Place it or remove it.');
    } };
}
