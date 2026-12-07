import { bindHiddenWords } from './card-checks.mjs';
import { edgeKey } from './end-catalog.mjs';
import { Refusal } from './refusal.mjs';

// The panel and the reader's agreement cover every supplied caption and tag.
export function boardDescription(card) {
  return [card.tag, ...card.lines].filter(Boolean).join('\n') || card.title;
}

export function prepareBoard(input, catalog, helpers, paths) {
  const { fields, text, rows, unique, proof, problems } = helpers;
  const { boxes, arrows, stops } = catalog;
  const pathCount = paths.length;
  const value = fields(input, ['cards', 'people', 'screen', 'brainCaption', 'stages', 'side',
    'written', 'dataCaption', 'data', 'numbers', 'membership', 'entries', 'starts', 'questions', 'saved'], 'End to end board');
  function list(object, key, limit, label, minimum = 0) {
    const list = Object.hasOwn(object, key) ? object[key] : [];
    if (Array.isArray(list) && list.length > limit) {
      problems.push(label + ' has room for ' + limit + ' entries. Reduce that list.');
      return [];
    }
    return rows(list, minimum, limit, label);
  }
  const cards = list(value, 'cards', 152, 'Board cards').map((input, index) => {
    const label = 'Board card ' + (index + 1);
    const card = fields(input, ['id', 'title', 'lines', 'tag', 'proof'], label);
    const item = {
      id: card.id, title: text(card.title, label + ' title'),
      lines: list(card, 'lines', 4, label + ' lines').map(line => text(line, label + ' line')),
      proof: proof(card.proof, label),
    };
    if (Object.hasOwn(card, 'tag')) item.tag = text(card.tag, label + ' tag');
    if (typeof card.id !== 'string' || !/^board\.[a-z0-9][a-z0-9-]{0,63}$/u.test(card.id) || boxes.has(card.id)) {
      problems.push(label + ' needs a unique id starting with board. followed by lowercase letters, numbers or dashes.');
    } else {
      boxes.set(card.id, { item, band: 'server', kind: 'step' });
    }
    return item;
  });
  function ref(id, label) {
    if (!boxes.has(id)) problems.push(label + ' must name a part-page box or a board card with proof.');
    return id;
  }
  function refs(object, key, limit, label, minimum) {
    return list(object, key, limit, label, minimum).map((id, i) => ref(id, label + ' entry ' + (i + 1)));
  }
  const board = { cards };
  for (const [field, max] of Object.entries({ people: 6, side: 6, written: 8, data: 8, numbers: 10, saved: 4 })) {
    board[field] = refs(value, field, max, 'Board ' + field);
  }
  for (const field of ['brainCaption', 'dataCaption']) {
    if (Object.hasOwn(value, field)) board[field] = ref(value[field], 'Board ' + field);
  }
  const screen = Object.hasOwn(value, 'screen') ? fields(value.screen, ['columns', 'caption'], 'Screen band') : {};
  board.screen = { columns: list(screen, 'columns', 3, 'Screen columns').map((input, i) => {
    const label = 'Screen column ' + (i + 1);
    const column = fields(input, ['heading', 'items'], label);
    return { heading: text(column.heading, label + ' heading'), items: refs(column, 'items', 8, label + ' lines', 1) };
  }) };
  if (Object.hasOwn(screen, 'caption')) board.screen.caption = ref(screen.caption, 'Screen caption');
  board.stages = list(value, 'stages', 8, 'Brain stages', 3).map((input, i) => {
    const label = 'Brain stage ' + (i + 1);
    const stage = fields(input, ['heading', 'boxes'], label);
    return { heading: text(stage.heading, label + ' heading'), boxes: refs(stage, 'boxes', 4, label + ' boxes', 1) };
  });
  unique(board.stages.map(s => s.heading.trim().toLowerCase()), 'A Brain stage heading');

  for (const [index, input] of list(value, 'questions', 32, 'Board questions').entries()) {
    const label = 'Board question ' + (index + 1);
    const question = fields(input, ['ref', 'stop', 'proof'], label);
    const evidence = proof(question.proof, label + ' to stop');
    const source = boxes.get(question.ref);
    const target = boxes.get(question.stop);
    if (!source || !target || !cards.includes(source.item) || !cards.includes(target.item) ||
        source === target || source.kind !== 'step' || target.kind !== 'step') {
      problems.push(label + ' needs a distinct new question and stop card, each used by one decision.');
    } else {
      source.kind = 'check';
      target.kind = 'stop';
      stops.set(question.ref, question.stop);
      arrows.set(edgeKey(question.ref, question.stop), evidence);
    }
  }

  const screenRefs = new Set([board.screen.caption, ...board.screen.columns.flatMap(col => col.items)].filter(Boolean));
  function connection(entry, label) {
    const key = typeof entry.from === 'string' && typeof entry.to === 'string' ? edgeKey(entry.from, entry.to) : '';
    const edge = { from: entry.from, to: entry.to };
    if (Object.hasOwn(entry, 'proof')) edge.proof = proof(entry.proof, label);
    else if (!arrows.has(key)) problems.push(label + ' needs its own file and lines because there is no matching part-page arrow.');
    else if (arrows.get(key) !== undefined) edge.proof = arrows.get(key);
    return edge;
  }
  board.entries = list(value, 'entries', 6, 'People arrows').map((input, i) => {
    const label = 'Person arrow ' + (i + 1);
    const entry = fields(input, ['from', 'to', 'proof'], label);
    if (!board.people.includes(entry.from) || !screenRefs.has(entry.to)) {
      problems.push(label + ' must lead from a person to a box or caption in the Screen band.');
    }
    return connection(entry, label);
  });
  board.starts = list(value, 'starts', 4, 'Screen start arrows').map((input, i) => {
    const label = 'Screen start arrow ' + (i + 1);
    const start = fields(input, ['from', 'to', 'proof'], label);
    const members = paths.flatMap((p, j) => Array.isArray(p?.boxes) && p.boxes[0] === start.to ? [j] : []);
    if (!screenRefs.has(start.from) || !members.length) {
      problems.push(label + ' must lead from the Screen band to the first box of a named path.');
    }
    return { ...connection(start, label), paths: members };
  });
  unique(board.starts.map(edge => JSON.stringify([edge.from, edge.to])), 'A Screen start arrow');
  unique(board.entries.map(e => e.from), 'A person arrow');
  if (screenRefs.size && board.people.some(id => !board.entries.some(edge => edge.from === id))) {
    problems.push('Give each person a proven arrow into the Screen band or leave that person out.');
  }
  board.membership = list(value, 'membership', 152, 'Board path memberships').map((input, i) => {
    const label = 'Board path membership ' + (i + 1);
    const member = fields(input, ['ref', 'paths'], label);
    const paths = list(member, 'paths', 4, label + ' paths', 1);
    if (paths.some(p => !Number.isInteger(p) || p < 1 || p > pathCount)) {
      problems.push(label + ' must use path numbers from the path list, starting at 1.');
    }
    unique(paths, label + ' path');
    return { ref: ref(member.ref, label), paths: paths.map(p => Number.isInteger(p) ? p - 1 : -1) };
  });
  unique(board.membership.map(m => m.ref), 'A board path membership');
  return board;
}

export function checkBoardPlacement(board, nodes, edges, problems) {
  const stageOf = new Map();
  const nodeById = new Map(nodes.map(node => [node.id, node]));
  board.stages.forEach((stage, index) => {
    for (const ref of stage.boxes) {
      const node = nodeById.get(ref);
      if (stageOf.has(ref) || !node || node.kind === 'stop') {
        problems.push('Brain stage ' + (index + 1) + ' must place each path box once. Leave stops to the tool.');
      }
      stageOf.set(ref, index);
    }
  });
  if (nodes.some(node => node.kind !== 'stop' && !stageOf.has(node.id))) {
    problems.push('Give every Brain path box one stage. The tool places each stop below its question.');
  }
  if (edges.some(edge => edge.kind !== 'no' && stageOf.get(edge.from) >= stageOf.get(edge.to))) {
    problems.push('Give consecutive Brain boxes successive stages from left to right, or reduce the path.');
  }
  if (board.saved.some(ref => !stageOf.has(ref) || nodeById.get(ref)?.kind === 'check' ||
      edges.some(edge => edge.from === ref))) {
    problems.push('Use a final Brain path box for each saved result.');
  }
  if (new Set(board.saved).size !== board.saved.length) problems.push('List each saved result once.');
  if (board.dataCaption && !board.data.length) problems.push('Give the data caption a data card or leave the caption out.');
  const surrounding = [...board.people, ...board.side, ...board.data, ...board.written, ...board.numbers,
    ...board.screen.columns.flatMap(c => c.items), board.screen.caption, board.brainCaption, board.dataCaption].filter(Boolean);
  const placed = [...surrounding, ...nodes.map(n => n.id)];
  if (new Set(placed).size !== placed.length) problems.push('Place each card in one board location. Joined paths share one box.');
  if (board.cards.some(card => !placed.includes(card.id))) problems.push('Remove unused board cards, or give each a visible place.');
  if (board.membership.some(member => !surrounding.includes(member.ref))) {
    problems.push('Give path memberships only to cards around the Brain paths. Ordered paths already select their own boxes.');
  }
}

export function resolveBoard(board, proofs, hide, localIdentity) {
  const cards = board.cards.map(card => {
    if (hide(card.id) !== card.id) throw new Refusal('1. A board card id contains private text. Give it a neutral id.');
    const safe = { ...card, title: hide(card.title), lines: card.lines.map(hide) };
    if (card.tag) safe.tag = hide(card.tag);
    const originalWords = [card.title, card.tag, ...card.lines];
    const hasPrivateWords = originalWords.some(word => word && hide(word) !== word);
    safe.proof = bindHiddenWords(proofs[card.proof], localIdentity, hasPrivateWords ? originalWords : []);
    return safe;
  });
  const headings = items => items.map(item => ({ ...item, heading: hide(item.heading) }));
  const resolveEdge = edge => Object.hasOwn(edge, 'proof') ? { ...edge, proof: proofs[edge.proof] } : edge;
  return { ...board, cards, stages: headings(board.stages), screen: { ...board.screen, columns: headings(board.screen.columns) },
    entries: board.entries.map(resolveEdge), starts: board.starts.map(resolveEdge) };
}
