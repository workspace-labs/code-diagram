import assert from 'node:assert/strict';

export function covers(rect,x,y) {
  return rect.x <= x && x <= rect.x+rect.w && rect.y <= y && y <= rect.y+rect.h;
}

export function checkGeometry(plan) {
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

