import assert from 'node:assert/strict';
import test from 'node:test';
import { endLayouts } from './end-layout.mjs';
import { renderEnd } from './end-drawing.mjs';

function graphFor(runs, questions = []) {
  const nodes = new Map(), edges = new Map();
  function node(id, path) {
    const band = {p:'people',c:'screens',b:'server',q:'server',s:'saved',n:'server'}[id[0]];
    const kind = {q:'check',n:'stop',s:'data'}[id[0]] ?? 'step';
    if (!nodes.has(id)) nodes.set(id,{id,band,kind,paths:[]});
    if (path !== undefined) nodes.get(id).paths.push(path);
  }
  function edge(from,to,path) {
    const key = from+' '+to;
    if (!edges.has(key)) edges.set(key,{from,to,kind:to.startsWith('n') ? 'no' : from.startsWith('q') ? 'yes' : 'go',paths:[]});
    if (path !== undefined) edges.get(key).paths.push(path);
  }
  for (const [index, run] of runs.entries()) {
    run.forEach(id => node(id,index));
    run.slice(1).forEach((id,i) => edge(run[i],id,index));
  }
  for (const [q,n] of questions) { node(n); edge(q,n); }
  return {paths:runs.map((_,i) => ({name:'Journey '+(i+1)})),nodes:[...nodes.values()],edges:[...edges.values()]};
}

function covers(rect,x,y) {
  return rect.x <= x && x <= rect.x+rect.w && rect.y <= y && y <= rect.y+rect.h;
}

function checkGeometry(plan) {
  const occupied = new Map(), crossings = [];
  const rects = [...plan.cards,...plan.bands.map(b => [b.band,b.heading])];
  const labels = plan.wires.filter(w => w.label).map(({label}) => ({x:label.x-2,y:label.y-1,w:4,h:2}));
  for (const [id,rect] of rects) {
    assert.ok(rect.x >= 0 && rect.x+rect.w <= plan.w && rect.y >= 0 && rect.y+rect.h <= plan.h,id);
  }
  for (const wire of plan.wires) {
    assert.ok(covers(plan.cards.get(wire.from),...wire.points[0]));
    assert.ok(covers(plan.cards.get(wire.to),...wire.points.at(-1)));
    const thisWire = new Map();
    for (let i = 1; i < wire.points.length; i++) {
      const [sx,sy] = wire.points[i-1], [ex,ey] = wire.points[i];
      const dx = Math.sign(ex-sx), dy = Math.sign(ey-sy);
      assert.equal(Math.abs(dx)+Math.abs(dy),1,'orthogonal segment');
      const len = Math.abs(ex-sx)+Math.abs(ey-sy);
      for (let pos=0; pos<=len; pos++) {
        const x = sx+pos*dx, y = sy+pos*dy;
        const endpoint = i===1 && !pos ? wire.from : i===wire.points.length-1 && pos===len ? wire.to : '';
        assert.ok(rects.every(([id,r]) => id === endpoint || !covers(r,x,y)), 'arrow enters a card or band title');
        assert.ok(labels.every(r => !covers(r,x,y)),'arrow enters answer text');
        const key = x+','+y;
        const axis = dx ? 1 : 2;
        const interior = pos>0 && pos<len;
        thisWire.set(key, interior ? axis : 3);
        if (occupied.has(key)) {
          assert.ok(interior && occupied.get(key) !== 3 && occupied.get(key) !== axis,'coincident stretches or corners');
          crossings.push({x,y,axis});
        }
      }
    }
    for (const [key,axis] of thisWire) occupied.set(key,occupied.has(key) ? 3 : axis);
  }
  const order = a => [a.x,a.y,a.axis].join(',');
  assert.deepEqual(crossings.map(order).sort(),plan.wires.flatMap(w => w.crossings).map(order).sort(),
    'each wire crossing has its own bridge');
}

test('wide and phone paths avoid cards, answer labels and band titles; independent wires have distinct ports',() => {
  const graph = graphFor([
    ['p1','c1','b1','q1','b3','s1'], ['p2','c2','b2','q1','b3','s1'],
    ['p1','c3','s2'],
  ],[['q1','n1']]);
  for (const plan of Object.values(endLayouts(graph))) {
    checkGeometry(plan);
    const stop = plan.cards.get('n1'), check = plan.cards.get('q1');
    assert.ok(stop.y > check.y+check.h && stop.x === check.x);
    assert.ok(plan.wires.find(w => w.kind === 'no').label);
    assert.ok(plan.wires.find(w => w.kind === 'yes').label);
  }
});

test('six paths and twelve screens fit both layouts, with visible bridges on crossings',() => {
  const graph = graphFor(Array.from({length:6},(_,i) =>
    ['p'+i,'c'+i,'c'+(i+6),'b'+i,'q'+i,'s'+i]), Array.from({length:6},(_,i) => ['q'+i,'n'+i]));
  const plans = endLayouts(graph);
  for (const plan of Object.values(plans)) {
    assert.equal(plan.cards.size,42);
    checkGeometry(plan);
  }
  assert.ok(Object.values(plans).some(plan => plan.wires.some(w => w.crossings.length)));
  const drawing = renderEnd(graph,id => ({title:id,description:id,panelId:'panel-1'}));
  assert.match(drawing,/class="end-line" d="[^"]*Q/u);
  assert.match(drawing,/class="end-line" d="M[^"]+M/u);
});

test('a route too wide to read gives a numbered reason',() => {
  const graph = graphFor([Array.from({length:11},(_,i) => 'b'+i)]);
  assert.throws(() => endLayouts(graph),/^Error: 1\. .*Name fewer boxes or fewer paths/u);
});

test('crowded converging arrows are refused when they exhaust a question’s distinct inlets',() => {
  const graph = graphFor(Array.from({length:12},(_,i) =>
    ['p'+i,'q1','b1']), [['q1','n1']]);
  assert.throws(() => endLayouts(graph),/^Error: 1\. .*clear space\. Name fewer boxes or fewer paths/u);
});

test('a local save passes around the entire server frame on desktop and phone',() => {
  const graph = graphFor([['p1','c1','s1'], ['p1','c2','b1','q1','b2','s2']], [['q1','n1']]);
  const {wide,phone} = endLayouts(graph);
  for (const plan of [wide,phone]) {
    checkGeometry(plan);
    const frame = plan.bands.find(band => band.band === 'server');
    const bypass = plan.wires.find(w => w.from === 'c1' && w.to === 's1');
    assert.ok(bypass.points[0][1] < frame.y && bypass.points.at(-1)[1] > frame.y+frame.h);
    for (let i=1; i<bypass.points.length; i++) {
      const [x,y] = bypass.points[i-1], [ex,ey] = bypass.points[i];
      const dx = Math.sign(ex-x), dy = Math.sign(ey-y);
      for (let j=0; j<=Math.abs(ex-x)+Math.abs(ey-y); j++) {
        assert.ok(!covers(frame,x+dx*j,y+dy*j),'an off-server save enters or touches the server frame');
      }
    }
  }
  for (const [from,to] of [['b1','q1'],['q1','b2']]) {
    const a = wide.cards.get(from), b = wide.cards.get(to);
    const connection = wide.wires.find(w => w.from === from && w.to === to);
    assert.deepEqual(connection.points, [[a.x+a.w,a.y+a.h/2],[b.x,b.y+b.h/2]]);
  }
});
