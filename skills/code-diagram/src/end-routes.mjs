import { Refusal } from './refusal.mjs';

// The router can cross a straight wire at a right angle. Occupied corners,
// labels and cards are solid, so there are no apparent junctions between paths.
const solid = 3, horizontal = 1, vertical = 2;
const directions = [[1,0],[-1,0],[0,1],[0,-1]];

class Frontier {
  entries = [];
  push(entry) {
    let i = this.entries.length;
    this.entries.push(entry);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.entries[parent].rank <= entry.rank) break;
      this.entries[i] = this.entries[parent];
      i = parent;
    }
    this.entries[i] = entry;
  }
  pop() {
    const first = this.entries[0], last = this.entries.pop();
    if (!this.entries.length) return first;
    let i = 0;
    while (2*i + 1 < this.entries.length) {
      let next = 2*i + 1;
      if (this.entries[next+1]?.rank < this.entries[next].rank) next++;
      if (this.entries[next].rank >= last.rank) break;
      this.entries[i] = this.entries[next];
      i = next;
    }
    this.entries[i] = last;
    return first;
  }
}

function ports(rect, sides, middleOnly) {
  const { x,y,w,h } = rect;
  return sides.flatMap((side, preference) => {
    const dx = side === 'right' ? 1 : side === 'left' ? -1 : 0;
    const dy = side === 'bottom' ? 1 : side === 'top' ? -1 : 0;
    const offsets = middleOnly && dx ? [0] : [0,-1,1,-2,2];
    return offsets.map(offset => {
      const a = dx ? x + (dx > 0 ? w : 0) : x + Math.floor(w/2) + offset*2;
      const b = dy ? y + (dy > 0 ? h : 0) : y + Math.floor(h/2) + offset;
      return { x:a+dx, y:b+dy, anchor:[a,b], axis:dx ? horizontal : vertical,
        cost:preference*12 + Math.abs(offset)*4 };
    });
  });
}

function findRoute(startPorts, endPorts, board) {
  const { width, height, cells, index } = board;
  const free = p => !cells[index(p.x,p.y)] && cells[index(...p.anchor)] === solid;
  const starts = startPorts.filter(free), ends = endPorts.filter(free);
  if (!starts.length || !ends.length) return;
  const goals = new Map(ends.map(p => [index(p.x,p.y),p]));
  const queue = new Frontier(), best = new Map();
  function enqueue(x,y,axis,cost,prev) {
    const key = index(x,y)*3+axis;
    if (cost >= (best.get(key) ?? Infinity)) return;
    best.set(key,cost);
    const estimate = Math.min(...ends.map(p => Math.abs(x-p.x)+Math.abs(y-p.y)+p.cost));
    queue.push({x,y,axis,cost,key,prev,rank:cost+estimate});
  }
  for (const p of starts) enqueue(p.x,p.y,p.axis,p.cost,{anchor:p.anchor});
  while (queue.entries.length) {
    let cell = queue.pop();
    if (best.get(cell.key) !== cell.cost) continue;
    const here = index(cell.x,cell.y), goal = goals.get(here);
    if (goal) {
      const points = [goal.anchor];
      while (cell.prev) {
        points.push([cell.x,cell.y]);
        cell = cell.prev;
      }
      return [cell.anchor,...points.reverse()];
    }
    for (const [dx,dy] of directions) {
      const x = cell.x+dx, y = cell.y+dy, axis = dx ? horizontal : vertical;
      if (x < 1 || y < 1 || x >= width-1 || y >= height-1) continue;
      const occupied = cells[index(x,y)];
      if (occupied === solid || occupied === axis || (cells[here] && cell.axis !== axis)) continue;
      enqueue(x,y,axis,cell.cost + 1 + (axis !== cell.axis ? 7 : 0) + (occupied ? 16 : 0),cell);
    }
  }
}

function simplify(points) {
  return points.filter(([x,y],i) => !i || i === points.length-1 ||
    (points[i-1][0] !== points[i+1][0] && points[i-1][1] !== points[i+1][1]));
}

function remember(points, board) {
  const crossings = [];
  for (let i = 1; i < points.length-1; i++) {
    const [x,y] = points[i], cell = board.index(x,y);
    const before = points[i-1], after = points[i+1];
    const axis = before[1] === y && after[1] === y ? horizontal :
      before[0] === x && after[0] === x ? vertical : solid;
    if (board.cells[cell]) {
      crossings.push({ x,y,axis });
      board.cells[cell] = solid;
    } else {
      board.cells[cell] = axis;
    }
  }
  return crossings;
}

function labelFor(points, board) {
  // Reserve a rectangle of empty squares beside the line. The browser places
  // the answer at its centre. Subsequent wires cannot pass through its text.
  for (const [x,y] of points.slice(1,-1)) {
    const candidates = [[x+1,y-1],[x-5,y-1],[x-2,y-3],[x-2,y+1]];
    for (const [left,top] of candidates) {
      if (left < 1 || top < 1 || left+4 >= board.width || top+2 >= board.height) continue;
      if (board.clearRect(left,top,4,2)) {
        board.blockRect(left,top,4,2);
        return {x:left+2,y:top+1};
      }
    }
  }
}

// An arrow whose two ends are outside the server cannot enter its frame.
// Reserve the side corridors for those arrows while routing server traffic.
function serverObstacles(board, frame, outside) {
  const cells = board.cells.slice();
  for (let y = frame.y; y <= frame.y + frame.h; y++) {
    const row = board.index(0,y);
    if (outside) cells.fill(solid,row + frame.x,row + frame.x + frame.w + 1);
    else {
      cells.fill(solid,row,row + frame.x);
      cells.fill(solid,row + frame.x + frame.w + 1,row + board.width);
    }
  }
  return { ...board,cells };
}

function straightAcross(a,b,board) {
  if (a.y !== b.y || a.h !== b.h) return;
  const y = a.y + a.h/2;
  const points = [[a.x+a.w,y]];
  for (let x = a.x+a.w+1; x < b.x; x++) {
    if (board.cells[board.index(x,y)]) return;
    points.push([x,y]);
  }
  return [...points,[b.x,y]];
}

function route(edge, plan, board, phone) {
  const a = plan.cards.get(edge.from), b = plan.cards.get(edge.to);
  const sideBySide = !phone && a.x+a.w <= b.x && plan.bands.some(band =>
    band.band === 'server' && a.y >= band.y && b.y >= band.y &&
    a.y < band.y+band.h && b.y < band.y+band.h);
  const forward = edge.kind === 'no' ? ['bottom'] : sideBySide ? ['right','bottom','top'] :
    phone && edge.kind === 'yes' ? ['right','left','bottom'] : ['bottom','right','left','top'];
  const back = edge.kind === 'no' ? ['top'] : sideBySide ? ['left','top','bottom'] : ['top','left','right','bottom'];
  const frame = plan.bands.find(band => band.band === 'server');
  const outside = frame && [a,b].every(rect => rect.y < frame.y || rect.y > frame.y + frame.h);
  const search = frame && (outside || frame.x) ? serverObstacles(board,frame,outside) : board;
  const direct = sideBySide && straightAcross(a,b,search);
  const points = direct || findRoute(edge.entryPort ? [edge.entryPort] : ports(a,forward,edge.kind !== 'go'),
    ports(b,back,edge.kind === 'no' || board.checks.has(edge.to)),search);
  if (!points) return;
  const crossings = remember(points,board);
  const label = edge.kind === 'go' ? undefined : labelFor(points,board);
  if (edge.kind !== 'go' && !label) return;
  return { ...edge, points:simplify(points), crossings, label };
}

export function routeEdges(edges, plan, phone) {
  const width = plan.w+1, height = plan.h+1;
  const cells = new Uint8Array(width*height);
  const index = (x,y) => y*width+x;
  function blockRect(x,y,w,h) {
    for (let row = y; row <= y+h; row++) cells.fill(solid,index(x,row),index(x+w,row)+1);
  }
  function clearRect(x,y,w,h) {
    for (let row = y; row <= y+h; row++)
      for (let col = x; col <= x+w; col++) if (cells[index(col,row)]) return false;
    return true;
  }
  for (const { x,y,w,h } of [...plan.cards.values(),...plan.bands.map(b => b.heading)]) blockRect(x,y,w,h);
  const checks = new Set(edges.filter(e => e.kind === 'no').map(e => e.from));
  const board = {width,height,cells,index,blockRect,clearRect,checks};
  const ordered = [...edges].sort((a,b) => Number(b.kind === 'no')-Number(a.kind === 'no') ||
    Number(b.kind === 'yes')-Number(a.kind === 'yes'));
  return ordered.map(edge => {
    const wire = route(edge,plan,board,phone);
    if (!wire) throw new Refusal('1. The End to end arrows need more clear space. Name fewer boxes or fewer paths.');
    return wire;
  });
}
