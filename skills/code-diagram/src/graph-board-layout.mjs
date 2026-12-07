import { Refusal } from './refusal.mjs';

const width = 1000, pad = 12;
const centre = box => box.y + box.h/2;
const fail = () => { throw new Refusal('1. The graph has no clear space for its connections. Split the screen groups or reorder the boxes in their columns.'); };
const overlap = (a,b,c,d) => Math.min(Math.max(a,b),Math.max(c,d)) - Math.max(Math.min(a,b),Math.min(c,d));

export function defaultLanes(indexes, edges) {
  const neighbours = new Map(indexes.map(i=>[i,new Set()]));
  for(const e of edges) { neighbours.get(e.from).add(e.to); neighbours.get(e.to).add(e.from); }
  const unseen = new Set(indexes);
  const lanes = [];
  for(const first of unseen) {
    const order=[first];
    unseen.delete(first);
    for(const id of order) for(const next of neighbours.get(id)) if(unseen.delete(next)) order.push(next);
    for(let i=0;i<order.length;i+=4) lanes.push({name:'Group '+(lanes.length+1), columns:order.slice(i,i+4).map(x=>[x])});
  }
  if(lanes.length>12) throw new Refusal('1. More than 12 groups are needed. Name larger groups or reduce the connected boxes.');
  return lanes;
}

function segments(points) {
  return points.slice(1).map(([x2,y2],i)=>({x:points[i][0],y:points[i][1],x2,y2})).filter(s=>s.x!==s.x2 || s.y!==s.y2);
}
function blocked(s,box) {
  if (s.x===s.x2) return s.x>box.x && s.x<box.x+box.w && overlap(s.y,s.y2,box.y,box.y+box.h)>0;
  return s.y>box.y && s.y<box.y+box.h && overlap(s.x,s.x2,box.x,box.x+box.w)>0;
}
function touches(a,b) {
  if(a.x===a.x2 && b.x===b.x2) return a.x===b.x && overlap(a.y,a.y2,b.y,b.y2)>=0;
  if(a.y===a.y2 && b.y===b.y2) return a.y===b.y && overlap(a.x,a.x2,b.x,b.x2)>=0;
  const [v,h]=a.x===a.x2 ? [a,b] : [b,a];
  const spans=(n,p,q)=>n>=Math.min(p,q) && n<=Math.max(p,q);
  return spans(v.x,h.x,h.x2) && spans(h.y,v.y,v.y2) && !crossing(v,h);
}
function crossing(a,b) {
  if(a.x!==a.x2 || b.y!==b.y2) return false;
  const clear = (x,l,r) => x>Math.min(l,r)+7 && x<Math.max(l,r)-7;
  return clear(a.x,b.x,b.x2) && clear(b.y,a.y,a.y2);
}

export function graphLayout(columns, edges, {database=false, centres=[], headings=false}={}) {
  const n=columns.length;
  const cardH=database ? 56 : 44;
  const gap=database ? 72 : 100;
  const w=Math.min(205,(width-2*pad-(n-1)*gap)/n);
  const pitch=database ? 62 : 60;
  const rows=Math.max(...columns.map(c=>c.length));
  const indexCol=new Map(columns.flatMap((col,i)=>col.map(id=>[id,i])));
  const bypass=edges.filter(e=>Math.abs(indexCol.get(e.from)-indexCol.get(e.to))>1);
  const top=(headings ? 32 : 4) + (bypass.length ? 20+bypass.length*16 : 0);
  const h=cardH+(rows-1)*pitch;
  const boxes=new Map();
  for(const [ci,col] of columns.entries()) for(const [ri,id] of col.entries()) {
    const tall=col.length===1 && rows>1 && (centres.includes(id) || (!database && edges.filter(e=>e.to===id).length>=3));
    let row=ri;
    if(col.length===1) {
      row=(rows-1)/2;
      // Align a chain entering or leaving a stack with its one neighbour.
      const adjacent=edges.filter(e=>e.from===id || e.to===id).map(e=>e.from===id ? e.to : e.from);
      if (!database && adjacent.length===1) {
        const stack=columns[indexCol.get(adjacent[0])];
        if(stack.length>1) row=stack.indexOf(adjacent[0]);
      }
    } else if(database) row=ri*(rows-1)/(col.length-1);
    boxes.set(id,{x:pad+ci*(w+gap),y:top+(tall?0:row*pitch),w,h:tall?h:cardH,ci});
  }
  const all=[],routes=[];
  function candidate(points) {
    const parts=segments(points);
    if(parts.some(s=>[...boxes.values()].some(b=>blocked(s,b)) || all.some(t=>touches(s,t)))) return;
    const complete=[...all,...parts];
    for(const h of complete.filter(s=>s.y===s.y2)) {
      const hits=complete.filter(v=>crossing(v,h)).map(v=>v.x).sort((a,b)=>a-b);
      if(hits.some((x,i)=>i && x-hits[i-1]<14)) return;
    }
    return parts;
  }
  for(const e of edges) {
    const a=boxes.get(e.from),b=boxes.get(e.to);
    let route;
    const search=(points)=>{ if(!route) route=candidate(points); };
    const sides=a.ci!==b.ci;
    const neighbour=Math.abs(a.ci-b.ci)===1;
    if(neighbour) {
      const left=a.x<b.x, ax=left?a.x+a.w:a.x,bx=left?b.x:b.x+b.w;
      const sharedLow=Math.max(a.y,b.y)+5,sharedHigh=Math.min(a.y+a.h,b.y+b.h)-5;
      const mid=(sharedLow+sharedHigh)/2;
      const duplicates=edges.filter(x=>x.from===e.from && x.to===e.to || x.from===e.to && x.to===e.from);
      const offset=(duplicates.indexOf(e)-(duplicates.length-1)/2)*20;
      for(const shift of [offset,0,-8,8,-14,14]) {
        const y=mid+shift;
        if(y>=sharedLow && y<=sharedHigh) search([[ax,y],[bx,y]]);
      }
      for(const shift of [Math.sign(centre(b)-centre(a))*14,0,8,-8,15,-15]) for(const frac of [.45,.65,.28,.8,.18]) {
        const ay=centre(a)+shift,by=centre(b)+shift,x=ax+(bx-ax)*frac;
        search([[ax,ay],[x,ay],[x,by],[bx,by]]);
      }
    } else if(!sides) {
      const down=centre(a)<centre(b);
      const ay=down?a.y+a.h:a.y,by=down?b.y:b.y+b.h;
      for(const frac of [.42,.66,.25,.8]) {const x=a.x+frac*a.w;search([[x,ay],[x,by]]);}
    } else {
      const y=top-14-16*bypass.indexOf(e);
      for(const frac of [.5,.3,.7]) {
        const ax=a.x+a.w*frac,bx=b.x+b.w*frac;
        search([[ax,a.y],[ax,y],[bx,y],[bx,b.y]]);
      }
    }
    if(!route) fail();
    routes.push({edge:e,segments:route});
    all.push(...route);
  }
  // Assemble bridges at proper crossings. Their host track and both ends
  // remain unchanged, so clean and hand-drawn lines use identical geometry.
  for (const r of routes) {
    r.path='M'+r.segments[0].x+' '+r.segments[0].y;
    for(const s of r.segments) {
      const sign=Math.sign(s.y2-s.y);
      const crossings=all.filter(t=>crossing(s,t)).map(t=>t.y).sort((a,b)=>sign*(a-b));
      for(const at of new Set(crossings)) r.path+='L'+s.x+' '+(at-3*sign)+'Q'+(s.x+7)+' '+at+' '+s.x+' '+(at+3*sign);
      if(s.y===s.y2) {
        const dx=Math.sign(s.x2-s.x);
        const gaps=all.filter(t=>crossing(t,s)).map(t=>t.x).sort((a,b)=>dx*(a-b));
        for(const at of new Set(gaps)) r.path+='L'+(at-6*dx)+' '+s.y+'M'+(at+6*dx)+' '+s.y;
      }
      r.path+='L'+s.x2+' '+s.y2;
    }
  }
  return {width,height:top+h+6,boxes,routes};
}
