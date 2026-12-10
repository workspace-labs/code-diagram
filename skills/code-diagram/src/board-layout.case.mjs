import '../suite-home.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { boardLayouts } from './board-layout.mjs';
import { checkGeometry } from './route-geometry-test-helper.mjs';

function fixture(paths,stageCount,joinAt) {
  const stages = Array.from({length:stageCount},(_,i) => ({heading:'Stage '+i,boxes:[]}));
  const nodes = new Map(), edges = new Map();
  for (let p=0; p<paths; p++) {
    let from;
    for (let c=0; c<stageCount; c++) {
      const id = 's'+c+'-'+(c >= joinAt ? 'shared' : p);
      const kind = c===1 ? 'check' : 'step';
      if (!nodes.has(id)) {
        stages[c].boxes.push(id);
        nodes.set(id,{id,kind,paths:[]});
        if (kind === 'check') {
          nodes.set(id+'-stop',{id:id+'-stop',kind:'stop',paths:[]});
          edges.set(id+'-stop',{from:id,to:id+'-stop',kind:'no',paths:[]});
        }
      }
      nodes.get(id).paths.push(p);
      if (from) {
        const key = from+' '+id;
        if (!edges.has(key)) edges.set(key,{from,to:id,kind:c===2 ? 'yes' : 'go',paths:[]});
        edges.get(key).paths.push(p);
      }
      from = id;
    }
  }
  return {paths:Array.from({length:paths},(_,i) => ({name:'Journey '+(i+1)})),
    nodes:[...nodes.values()],edges:[...edges.values()],
    board:{stages,saved:stages.at(-1).boxes,written:['entry','change','receipt']}};
}

for (const [paths,stages,join] of [[1,3,3],[3,5,3],[4,8,4]]) {
  test(paths+' named paths align to '+stages+' stages and route around all text',() => {
    const graph = fixture(paths,stages,join);
    const {wide,phone} = boardLayouts(graph);
    for (const plan of [wide,phone]) {
      checkGeometry(plan);
      assert.equal(plan.cards.size,graph.nodes.length);
      for (const {from,to} of graph.edges.filter(edge => edge.kind === 'no')) {
        const question = plan.cards.get(from), stop = plan.cards.get(to);
        assert.equal(question.x,stop.x);
        assert.ok(stop.y > question.y+question.h);
      }
    }
    const columns = graph.board.stages.map(stage => stage.boxes.map(id => wide.cards.get(id).x));
    assert.ok(columns.every(xs => xs.every(x => x===xs[0])));
    assert.ok(columns.slice(1).every((xs,i) => xs[0]>columns[i][0]));
    assert.equal(wide.labels.length,paths);
    assert.equal(phone.stageLabels.length,graph.nodes.filter(n => n.kind!=='stop').length);
    assert.ok(wide.bands.some(b => b.heading===wide.written),'the written panel reserves its own rectangle');
  });
}

test('independent crossings in a split after a join receive visible bridges',() => {
  const graph = fixture(3,5,5);
  const second = graph.edges.find(e => e.from==='s2-0');
  const third = graph.edges.find(e => e.from==='s2-2');
  [second.to,third.to] = [third.to,second.to];
  const {wide,phone} = boardLayouts(graph);
  checkGeometry(wide);
  checkGeometry(phone);
  assert.ok([wide,phone].some(plan => plan.wires.some(w => w.crossings.length)));
});

test('each proven start enters the Brain on its own rail, even from one shared Screen item',() => {
  const graph = fixture(4,8,4);
  graph.board.starts = graph.paths.map((_,i) => ({from:'shared-screen',to:'s0-'+i,paths:[i]}));
  for (const plan of Object.values(boardLayouts(graph))) {
    checkGeometry(plan);
    assert.equal(new Set(plan.entries.map(e => e.x)).size,4);
    for (const entry of plan.entries) {
      const route = plan.wires.find(w => w.from === entry.id);
      assert.deepEqual(route.points[0],[entry.x,0]);
      assert.equal(route.sourceRef,entry.from);
      assert.equal(route.to,entry.to);
      assert.deepEqual(route.paths,entry.paths);
    }
  }
});
