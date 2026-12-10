// The plain place of a part-page box on its board, for the fresh reader who
// checks changed boxes from their lines alone. The same words can be true as a
// check and misleading as an open door, so the reader judges them in this place.
const places = {
  'frontend:shared': () => 'a piece the screens share',
  'frontend:page': () => 'a page address',
  'frontend:screen': () => 'a screen',
  'frontend:opens': () => 'a screen opening another screen',
  'database:sheet': () => 'a sheet',
  'database:column': sheet => 'a column of the sheet ' + sheet,
  'database:link': () => 'a link between two sheets',
  'backend:step': () => 'a step of the request',
  'backend:question': () => 'a question the request must pass',
  'backend:end': () => 'a result of the request',
  'backend:stop': question => 'where the request stops when ' + question + ' says no',
  'api:caller': door => 'who calls the door ' + door,
  'api:door': () => 'the door: its method and address',
  'api:check': door => 'the check the door ' + door + ' makes before it answers',
  'api:no-check': door => 'no check: what the door ' + door + ' allows without one',
  'api:returns': door => 'what the door ' + door + ' sends back',
  'api:refusal': door => 'what the door ' + door + ' answers when the check says no',
  'keys:key': () => "the key's name",
  'keys:location': key => 'where the key ' + key + ' lives',
  'keys:uses': key => 'what uses the key ' + key,
};

const lines = (start, end) => start === end ? 'line ' + start : 'lines ' + start + '–' + end;
const validAnchor = item => Array.isArray(item) && item.length === 4 && typeof item[0] === 'string' &&
  typeof item[1] === 'string' && Number.isSafeInteger(item[2]) && Number.isSafeInteger(item[3]);

const ownerRoles = new Set(['frontend:screen', 'backend:question', 'api:door', 'database:sheet', 'keys:key']);
const key = (role, anchor) => JSON.stringify([role.split(':')[0], ...anchor]);

export function ownerLocationKey(box) {
  const role = box.role?.[0];
  if (ownerRoles.has(role)) return key(role, [box.title, box.file, box.startLine, box.startLine + box.was.length - 1]);
}

// The record keeps [role], or [role, the owner's title or null, the owners'
// anchors]. The anchors tell the reader apart two owners with the same title.
export function boardPlace(saved, currentOwners) {
  if (!Array.isArray(saved) || typeof saved[0] !== 'string' || !Object.hasOwn(places, saved[0])) return undefined;
  const place = places[saved[0]];
  if (place.length && typeof saved[1] !== 'string') return undefined;
  const owners = saved[2] ?? [];
  if (!Array.isArray(owners) || !owners.every(validAnchor)) return undefined;
  const cited = owners.map(anchor => {
    const [title, file, start, end] = anchor;
    const current = currentOwners.get(key(saved[0], anchor));
    if (current === undefined) return title + ' was drawn at ' + file + ', ' + lines(start, end) + '. Its current location could not be verified';
    return title + ' is at ' + file + ', ' + lines(current, current + end - start);
  });
  return place(saved[1]) + (cited.length ? ' (' + cited.join('; ') + ')' : '');
}
