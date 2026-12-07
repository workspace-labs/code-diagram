import { checkBoardPlacement, prepareBoard, resolveBoard } from './board-model.mjs';
import { endCatalog, edgeKey } from './end-catalog.mjs';
import { Refusal } from './refusal.mjs';
export { endCatalog } from './end-catalog.mjs';

export function prepareEndToEnd(input, pages, helpers) {
  const { fields, rows, text, problems, proof, unique } = helpers;
  const catalog = endCatalog(pages);
  const { boxes, arrows, stops } = catalog;
  const data = fields(input, ['paths', 'links', 'board'], 'End to end');
  const board = Object.hasOwn(data, 'board')
    ? prepareBoard(data.board, catalog, helpers, Array.isArray(data.paths) ? data.paths : []) : undefined;
  const supplied = new Map();
  for (const [i, value] of rows(Object.hasOwn(data, 'links') ? data.links : [], 0, 192, 'End to end links').entries()) {
    const label = 'End to end link ' + (i + 1);
    const link = fields(value, ['from', 'to', 'proof'], label);
    const evidence = proof(link.proof, label);
    if (!boxes.has(link.from) || !boxes.has(link.to)) {
      problems.push(label + (board ? ' must name a known part-page or board box at both ends.' : ' must name an existing part-page box at both ends.'));
      continue;
    }
    const key = edgeKey(link.from, link.to);
    if (supplied.has(key)) problems.push(label + ' repeats a link already in the list.');
    supplied.set(key, { evidence, label });
  }
  const nodes = new Map();
  const edges = new Map();
  function include(id) {
    if (!nodes.has(id)) {
      const { band, kind } = boxes.get(id);
      nodes.set(id, { id, band, kind, paths: [] });
    }
    return nodes.get(id);
  }
  function connect(from, to) {
    const key = edgeKey(from, to);
    if (!edges.has(key)) {
      const kind = stops.get(from) === to ? 'no' : stops.has(from) ? 'yes' : 'go';
      const edge = { from, to, kind, paths: [] };
      const evidence = supplied.get(key)?.evidence ?? arrows.get(key);
      if (evidence !== undefined) edge.proof = evidence;
      edges.set(key, edge);
    }
    return edges.get(key);
  }
  function boundedRun(value, min, max, label) {
    if (Array.isArray(value) && value.length > max) {
      problems.push(label + ' can show at most ' + max + ' entries. Name fewer boxes or fewer paths.');
      return [];
    }
    return rows(value, min, max, label);
  }
  const paths = boundedRun(data.paths, 1, board ? 4 : 12, 'End to end paths').map((value, i) => {
    const label = 'End to end path ' + (i + 1);
    const path = fields(value, ['name', 'boxes'], label);
    const name = text(path.name, label + ' name');
    if (['everything', 'where it stops'].includes(name.trim().toLowerCase())) {
      problems.push(label + ' needs its own name, different from the two built-in buttons.');
    }
    const run = boundedRun(path.boxes, 2, 64, label + ' boxes');
    unique(run, label + ' box');
    for (const [j, ref] of run.entries()) {
      if (!boxes.has(ref)) {
        problems.push(label + ', box ' + (j + 1) + (board ? ' must name a board card or a part-page box.' : ' must name a box already on a part page.'));
        continue;
      }
      const node = include(ref);
      node.paths.push(i);
      if (stops.has(ref)) {
        // All decisions show their failure branch. The path button lights
        // that branch only when the ordered list actually takes it.
        include(stops.get(ref));
        connect(ref, stops.get(ref));
      }
      const from = run[j - 1];
      if (node.kind === 'stop' && (j < run.length - 1 || stops.get(from) !== ref)) {
        problems.push(label + ' can name a stop only as the final box after its own question.');
      }
      if (!boxes.has(from)) continue;
      const key = edgeKey(from, ref);
      if (!arrows.has(key) && !supplied.has(key)) {
        problems.push(label + ', arrow ' + j + ' needs a link with its own file and lines. These boxes have no such arrow on a part page.');
        continue;
      }
      connect(from, ref).paths.push(i);
    }
    return { name };
  });
  unique(paths.map(path => path.name.trim().toLowerCase()), 'An End to end path name');
  for (const [key, link] of supplied) {
    if (!edges.has(key)) problems.push(link.label + ' is unused. Name consecutive boxes of a path or leave this link out.');
  }
  const graph = { paths, nodes: [...nodes.values()], edges: [...edges.values()] };
  if (board) {
    checkBoardPlacement(board, graph.nodes, graph.edges, problems);
    graph.board = board;
  }
  return graph;
}

// The renderer gets box text from the original part-page panel. Only path
// names and checked arrow proof indices need resolving here.
export function resolveEndToEnd(graph, proofs, hide, localIdentity) {
  const paths = graph.paths.map(({ name }) => ({ name: hide(name) }));
  if (new Set(paths.map(p => p.name.trim().toLowerCase())).size !== paths.length) {
    throw new Refusal('1. Two End to end path buttons would have the same name after hiding private text. Give each path a different plain name.');
  }
  return {
    paths,
    nodes: graph.nodes,
    ...(graph.board && { board: resolveBoard(graph.board, proofs, hide, localIdentity) }),
    edges: graph.edges.map(edge => Object.hasOwn(edge, 'proof') ? { ...edge, proof: proofs[edge.proof] } : edge),
  };
}
