import { appendDescription } from './word-origins.mjs';

// A row number points into the existing proven list. It never becomes a label,
// a source location or an HTML id. Agent names describe the grouping only.
export function prepareLaneOptions(kind, input, rawPage, helpers) {
  const {fields, rows, problems, unique, text, extraCount = 0} = helpers;
  const backend = kind === 'backend';
  const api = kind === 'api';
  const source = backend ? rawPage?.paths : rawPage;
  const size = Array.isArray(source) ? source.length : 0;
  const label = kind + ' board';
  const allowed = ['lanes', 'side', ...(api ? ['band'] : []), ...(backend ? ['stages'] : [])];
  const data = fields(input, allowed, label);
  const limit = backend ? 12 : 30;
  const result = {};
  function name(value, max, what) {
    const word = text(value, what);
    if ([...word].length > max || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(word)) {
      problems.push('Shorten ' + what + ' to one line of at most ' + max + ' characters.');
    }
    return word;
  }
  function rowNumber(value, where) {
    if (!Number.isInteger(value) || value < 1 || value > size) {
      problems.push(where + ' must name an existing row by its number, starting at 1.');
      return 1;
    }
    return value;
  }
  if (backend && Object.hasOwn(data, 'stages')) {
    result.stages = rows(data.stages, 2, 9, label + ' stages').map((heading, i) =>
      name(heading, 24, label + ' stage ' + (i + 1)));
    const longest = Math.max(0, ...(Array.isArray(source) ? source : []).map(p => p?.steps?.length || 0));
    if (longest >= result.stages.length) {
      problems.push('Give every backend step a stage before the final result stage, or group the steps into fewer boxes.');
    }
  }
  if (Object.hasOwn(data, 'lanes')) {
    result.lanes = rows(data.lanes, 1, limit, label + ' lanes').map((entry, i) => {
      const at = label + ' lane ' + (i + 1);
      const lane = fields(entry, backend ? ['row','name','stages'] : ['row','name'], at);
      const row = rowNumber(lane.row, at);
      const item = {row, name:name(lane.name, 32, at + ' button name')};
      if (backend && Object.hasOwn(lane, 'stages')) {
        const sequence = rows(lane.stages, 1, 8, at + ' step stages');
        const steps = source?.[row - 1]?.steps;
        if (!result.stages || !Array.isArray(steps) || sequence.length !== steps.length ||
          sequence.some((n, j) => !Number.isInteger(n) || n < 1 || n >= result.stages.length || (j && n <= sequence[j-1]))) {
          problems.push(at + ' needs one increasing stage number per step, before the final result stage. Name the board stages first.');
        }
        item.stages = sequence.filter(Number.isInteger);
      }
      return item;
    });
    unique(result.lanes.map(l => l.row), label + ' lane row');
    unique(result.lanes.map(l => l.name), label + ' lane button');
    if (result.lanes.length !== size) problems.push('Include each ' + kind + ' row once in the board lanes.');
  }
  const usedExtras = [];
  for (const region of api ? ['side','band'] : ['side']) {
    if (!Object.hasOwn(data, region)) continue;
    result[region] = rows(data[region], 0, limit, label + ' ' + region).map((entry,i) => {
      const at = label + ' ' + region + ' card ' + (i + 1);
      if (Number.isInteger(entry)) return {row:rowNumber(entry, at)};
      const ref = fields(entry, ['row','extra'], at);
      const row = rowNumber(ref.row, at);
      if (!Number.isInteger(ref.extra) || ref.extra < 1 || ref.extra > extraCount) {
        problems.push(at + ' needs the number of an extra proof card from this board.');
        return {row};
      }
      usedExtras.push(ref.extra);
      return {row, extra:ref.extra};
    });
    unique(result[region].map(ref => ref.row), label + ' ' + region + ' row');
  }
  if (new Set(usedExtras).size !== extraCount) problems.push('Place every extra ' + kind + ' proof card in the side column or band.');
  return result;
}

// A fresh agreement covers what a source says about a particular lane.
// Moving an extra citation to another door, path, or key must expire it.
export function bindLaneClaims(pages) {
  for (const kind of ['backend', 'api', 'keys']) {
    const options = pages.boards?.[kind];
    if (!options?.extra.length) continue;
    for (const region of ['side', 'band']) {
      for (const ref of options[region] ?? []) {
        if (!ref.extra) continue;
        const index = ref.row - 1;
        const title = kind === 'backend' ? pages.backend.paths[index].name
          : kind === 'api' ? pages.api[index].door.title : pages.keys[index].key.title;
        const place = kind === 'api' ? (region === 'side' ? 'Check for' : 'Door')
          : kind === 'backend' ? 'Path' : 'Key';
        appendDescription(options.extra[ref.extra - 1], [' ' + place + ': ', '.'], title);
      }
    }
  }
}
