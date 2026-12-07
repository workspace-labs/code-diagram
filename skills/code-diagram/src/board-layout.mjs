import { layoutRefusal } from './end-layout.mjs';
import { routeEdges } from './end-routes.mjs';

// A stage owns a column. The first path through a shared box owns its seat;
// the other paths arrive at the same seat by a separately routed arrow.
function seats(graph) {
  const stages = new Map();
  graph.board.stages.forEach((stage, i) => stage.boxes.forEach(ref => stages.set(ref, i)));
  const stops = new Map(graph.edges.filter(e => e.kind === 'no').map(e => [e.from, e.to]));
  const occupied = new Set();
  return graph.nodes.filter(n => n.kind !== 'stop').map(n => {
    const column = stages.get(n.id);
    const row = n.paths.find(r => !occupied.has(r + '/' + column));
    if (row === undefined || column === undefined) {
      throw layoutRefusal('Two boxes need the same seat. Put consecutive steps in different stages.');
    }
    occupied.add(row + '/' + column);
    return { id:n.id, column, row, stop:stops.get(n.id) };
  });
}

function plan(graph, slots, phone) {
  const count = graph.board.stages.length;
  const pitch = Math.max(20, Math.floor(136 / count));
  const starts = graph.board.starts ?? [];
  const entryGutter = starts.length ? 3 + 2*starts.length : 0;
  const inset = phone ? 0 : entryGutter;
  const w = phone ? 44 : count * pitch + 2 + inset;
  const cards = new Map(), labels = [], stageLabels = [];
  let y = 0;
  // Phone stage labels are part of the same physical diagram as the cards.
  // Reserve their rectangles before routing, including the height of the text.
  for (let i = 0; i < graph.paths.length; i++) {
    const row = slots.filter(s => s.row === i).sort((a,b) => a.column-b.column);
    const headingWidth = phone ? 33 : Math.min(w-4, graph.paths[i].name.length+5);
    // A row name may use the clear space beside the previous row's stop.
    // Move it below that stop if the first stage also contains a question.
    if (!phone) {
      for (const rect of cards.values()) {
        if (rect.x <= inset+2+headingWidth && rect.y+rect.h >= y+1)
          y = Math.max(y,rect.y+rect.h);
      }
    }
    const heading = { x:phone ? Math.max(5,entryGutter) : inset+2, y:y+1, w:Math.min(headingWidth,w-entryGutter-2), h:2 };
    labels.push(heading);
    y += 4;
    if (!row.length) continue;
    const top = y;
    for (const seat of row) {
      const width = phone ? 25 : pitch - 7;
      const x = phone ? 10 : inset + 3 + seat.column * pitch;
      if (phone) {
        stageLabels.push({stage:seat.column, x, y, w:width, h:2});
        y += 3;
      }
      const cardY = phone ? y : top;
      cards.set(seat.id, {x,y:cardY,w:width,h:8});
      if (seat.stop) cards.set(seat.stop, {x,y:cardY+12,w:width,h:6});
      if (phone) y += seat.stop ? 24 : 14;
    }
    if (!phone) y = top + (row.some(s => s.stop) ? 18 : 8) + (i === graph.paths.length-1 ? 1 : -2);
  }

  // Use an unoccupied stretch at the foot of the grid when there is room.
  // Reserve it with the router, like a heading, before drawing the first line.
  let written;
  if (graph.board.written.length && !phone) {
    const width = Math.min(w-6, Math.max(49, Math.floor(w*.47)));
    const height = Math.ceil((26 + graph.board.written.length*14) / 5.5);
    const obstacles = [...cards.values(),...labels];
    for (let top = Math.max(1,y-height); top <= y && !written; top++) {
      for (let x = inset+3; x+width <= w-2; x++) {
        if (!obstacles.some(r => x <= r.x+r.w+1 && x+width >= r.x-1 &&
          top <= r.y+r.h+1 && top+height >= r.y-1)) {
          written = {x,y:top,w:width,h:height}; break;
        }
      }
    }
    written ??= {x:inset+3,y:y+1,w:width,h:height};
    y = Math.max(y,written.y+height+1);
  }
  const h = y+1;
  const bands = [
    {band:'server', x:0, y:0, w,h, heading:labels[0]},
    ...[...labels.slice(1), ...stageLabels, ...(written ? [written] : [])].map(heading => ({ heading })),
  ];
  // The entry gutter runs from the bottom of the Screen frame, past the
  // Brain heading, into the same obstacle-aware router as the internal paths.
  // Give the longest descents the outermost lanes to avoid needless crossings.
  const ordered = [...starts].sort((a,b) => cards.get(b.to).y-cards.get(a.to).y);
  const entries = ordered.map((start,i) => {
    const id = '@entry-'+i;
    const x = 2+i*2;
    cards.set(id,{x,y:0,w:0,h:0});
    return {...start,id,x};
  });
  const layout = { w,h,cards,bands,labels,stageLabels,written,entries,entryGutter };
  const edges = graph.edges.map(edge => ({...edge,writes:graph.board.saved.includes(edge.to)}));
  for (const {from,to,proof,paths,id,x} of entries) {
    edges.push({from:id,to,sourceRef:from,kind:'go',paths,proof,entryPort:{x,y:1,anchor:[x,0],axis:2,cost:0}});
  }
  return {...layout, wires:routeEdges(edges,layout,phone)};
}

export function boardLayouts(graph) {
  const slots = seats(graph);
  return {wide:plan(graph,slots,false),phone:plan(graph,slots,true)};
}
