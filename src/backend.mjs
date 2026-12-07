import { backendGroups } from './backend-layout.mjs';
import { drawBackendGroup } from './backend-drawing.mjs';

export function prepareBackend(input, helpers) {
  const { fields, text, rows, proof, unique, problems } = helpers;
  const data = fields(input, ['nodes', 'paths'], 'Backend');
  const ids = new Map();
  function words(value, label) {
    const item = { title: text(value.title, label + ' title'), proof: proof(value.proof, label) };
    if (Object.hasOwn(value, 'description')) item.description = text(value.description, label + ' description');
    return item;
  }
  const nodes = rows(data.nodes, 2, 144, 'Backend boxes').map((value, i) => {
    const label = 'Backend box ' + (i + 1);
    const node = fields(value, ['id', 'kind', 'title', 'description', 'proof', 'no'], label);
    if (typeof node.id !== 'string' || !node.id.trim() || ids.has(node.id)) {
      problems.push(label + ' needs its own nonempty text id.');
    }
    const id = 'server-' + (i + 1);
    const kind = ['step', 'question', 'end'].includes(node.kind) ? node.kind : 'step';
    if (kind !== node.kind) problems.push(label + ' must be a step, question or end.');
    const item = { id, [kind]: words(node, label) };
    if (kind === 'question') {
      if (!node.no) problems.push(label + ' is a question. Give its no answer a stop.');
      item.no = words(fields(node.no, ['title', 'description', 'proof'], label + ' stop'), label + ' stop');
    } else if (Object.hasOwn(node, 'no')) problems.push(label + ' can have a no stop only when it is a question.');
    ids.set(node.id, item);
    return item;
  });
  const used = new Set();
  function references(array, ending, label) {
    return array.map((value, i) => {
      const node = ids.get(value);
      if (!node || Boolean(node.end) !== ending) {
        problems.push(label + ' ' + (i + 1) + (ending ? ' must name an end box.' : ' must name a step or question.'));
      } else used.add(node.id);
      return { id: node?.id };
    });
  }
  const paths = rows(data.paths, 1, 12, 'Backend paths').map((value, i) => {
    const label = 'Backend path ' + (i + 1);
    const path = fields(value, ['name', 'steps', 'ends'], label);
    const steps = references(rows(path.steps, 1, 8, label + ' steps'), false, label + ' step');
    const ends = references(rows(path.ends, 1, 4, label + ' ends'), true, label + ' end');
    unique(steps.map(n => n.id), label + ' step');
    unique(ends.map(n => n.id), label + ' end');
    return { name: text(path.name, label + ' name'), steps, ends };
  });
  unique(paths.map(path => path.name), 'A backend path name');
  if (nodes.some(node => !used.has(node.id))) problems.push('Each backend box must belong to a path.');
  if (!problems.length) checkJoins(paths, problems);
  const model = { nodes, paths };
  if (!problems.length && backendGroups(model).some(group => group.narrow.lanes > 4)) {
    problems.push('Too many backend branches cross in the phone view. Draw fewer paths together.');
  }
  return model;
}

// The drawing is a set of routes that merge. A second success branch at a
// previously shared step has no single onward arrow; refuse it before drawing.
function checkJoins(paths, problems) {
  const successors = new Map();
  const outputs = new Map();
  const entries = new Set();
  for (const [i, path] of paths.entries()) {
    const endSet = path.ends.map(item => item.id).sort().join(',');
    const label = 'Backend path ' + (i + 1);
    if (entries.has(path.steps[0].id)) problems.push(label + ' needs a distinct first step so its start is clear.');
    entries.add(path.steps[0].id);
    for (const [j, { id }] of path.steps.entries()) {
      const next = path.steps[j + 1]?.id ?? 'ends:' + endSet;
      if (successors.has(id) && next !== successors.get(id)) {
        problems.push(label + ' splits after a shared box. The onward arrow must have one clear destination.');
        break;
      }
      successors.set(id, next);
    }
    for (const { id } of path.ends) {
      if (outputs.has(id) && outputs.get(id) !== endSet) {
        problems.push(label + ' partly overlaps another set of ends. The output branches cannot be drawn clearly.');
        break;
      }
      outputs.set(id, endSet);
    }
  }
}

export function renderBackend(data, box, hand) {
  return backendGroups(data, hand).map(group => drawBackendGroup(group, box, hand)).join('');
}
