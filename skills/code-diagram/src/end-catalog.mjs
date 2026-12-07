// Addresses use the order in the part list. Two real boxes can have the same
// title and proof, so neither is used to identify a box or its original panel.
export function endCatalog(pages) {
  const boxes = new Map();
  const arrows = new Map();
  const stops = new Map();
  function box(id, item, band, kind = 'step') {
    boxes.set(id, { item, band, kind });
  }
  function arrow(from, to, proof) {
    arrows.set(edgeKey(from, to), proof);
  }
  function stop(question, refusal) {
    stops.set(question, refusal);
    arrow(question, refusal);
  }

  const screens = new Map();
  for (const [i, item] of (pages.frontend?.screens ?? []).entries()) {
    const ref = 'frontend.' + (i + 1);
    box(ref, item, 'screens');
    screens.set(item.id, ref);
  }
  for (const link of pages.frontend?.arrows ?? []) arrow(screens.get(link.from), screens.get(link.to), link.proof);

  const server = new Map();
  for (const [i, node] of (pages.backend?.nodes ?? []).entries()) {
    const ref = 'backend.' + (i + 1);
    server.set(node.id, ref);
    if (node.question) {
      box(ref, node.question, 'server', 'check');
      box(ref + '.no', node.no, 'server', 'stop');
      stop(ref, ref + '.no');
    } else {
      box(ref, node.step || node.end, 'server', node.end ? 'data' : 'step');
    }
  }
  for (const path of pages.backend?.paths ?? []) {
    const steps = path.steps.map(({ id }) => server.get(id));
    for (let i = 1; i < steps.length; i++) arrow(steps[i - 1], steps[i]);
    for (const { id } of path.ends) arrow(steps.at(-1), server.get(id));
  }

  for (const [i, row] of (pages.api ?? []).entries()) {
    const prefix = 'api.' + (i + 1) + '.';
    box(prefix + 'caller', row.caller, 'people');
    box(prefix + 'door', row.door, 'server');
    arrow(prefix + 'caller', prefix + 'door');
  }

  const sheets = new Map();
  for (const [i, item] of (pages.database?.sheets ?? []).entries()) {
    const ref = 'database.' + (i + 1);
    box(ref, item, 'saved', 'data');
    sheets.set(item.id, ref);
  }
  for (const link of pages.database?.links ?? []) arrow(sheets.get(link.from), sheets.get(link.to), link.proof);
  for (const [i, row] of (pages.keys ?? []).entries()) box('keys.' + (i + 1), row.key, 'server');
  for (const card of pages.endToEnd?.board?.cards ?? []) box(card.id, card, 'server');
  return { boxes, arrows, stops };
}

export function edgeKey(from, to) {
  // Only catalogued addresses can reach this map. None contain spaces.
  return from + ' ' + to;
}
