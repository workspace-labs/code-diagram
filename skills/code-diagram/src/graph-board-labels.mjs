import { Refusal } from './refusal.mjs';

function intersects(a,b) {
  return a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
}
function clearance(s) {
  return {x:Math.min(s.x,s.x2)-1.8,y:Math.min(s.y,s.y2)-1.8,w:Math.abs(s.x-s.x2)+3.6,h:Math.abs(s.y-s.y2)+3.6};
}

// Reserve a real rectangle for the clickable words, outside every segment,
// card and previously accepted label. Fail closed if none of the sides fit.
export function graphLabels(plan) {
  const used=[...plan.boxes.values(),...plan.routes.flatMap(r=>r.segments.map(clearance))];
  for(const r of plan.routes) {
    const last=r.segments.at(-1);
    if(!r.edge.fromMark) {
      const dx=Math.sign(last.x2-last.x),dy=Math.sign(last.y2-last.y);
      used.push({x:last.x2-Math.max(dx*9,0)-Math.abs(dy)*5,y:last.y2-Math.max(dy*9,0)-Math.abs(dx)*5,
        w:dx?9:10,h:dy?9:10});
    }
    for(const match of r.path.matchAll(/Q([\d.]+) ([\d.]+)/gu)) {
      used.push({x:Number(match[1])-9,y:Number(match[2])-5,w:12,h:10});
    }
  }
  const result=new Map();
  function place(text,candidates) {
    for (const b of candidates) {
      if(b.w<8 || b.x<0 || b.y<0 || b.x+b.w>plan.width || b.y+b.h>plan.height || used.some(o=>intersects(b,o))) continue;
      used.push(b);
      return {...b,text};
    }
    throw new Refusal('1. A connection has no clear space for its words. Reorder its boxes or split the group so the label can sit beside its line.');
  }
  for(const r of plan.routes) {
    const e=r.edge,parts=r.segments,words=[];
    if(e.fromMark) {
      for(const [s,word,start] of [[parts[0],e.fromMark,true],[parts.at(-1),e.toMark,false]]) {
        const x=start?s.x:s.x2,y=start?s.y:s.y2,dir=(start?1:-1)*Math.sign(s.x2-s.x);
        const w=word==='1'?12:word==='many'?29:34, choices=[];
        if(dir) {
          for(const dy of [-16,3]) choices.push({x:dir===1?x+1:x-w-1,y:y+dy,w,h:13});
        } else {
          const sign=(start?1:-1)*Math.sign(s.y2-s.y);
          for(const dx of [4,-w-4]) choices.push({x:x+dx,y:sign===1?y+3:y-16,w,h:13});
        }
        words.push(place(word,choices));
      }
    } else {
      const choices=[];
      const runs=parts.filter(s=>s.y===s.y2).sort((a,b)=>Math.abs(b.x-b.x2)-Math.abs(a.x-a.x2));
      for(const s of runs) {
        const span=Math.abs(s.x-s.x2)-8;
        for(const w of [Math.min(span,165),Math.min(span,80),Math.min(span,44),Math.min(span,32)]) {
          for(const x of [(s.x+s.x2-w)/2, Math.min(s.x,s.x2)+3,Math.max(s.x,s.x2)-w-3]) {
          for(const h of (e.label.length>w/6 ? [24,13] : [13])) {
            for(const y of [s.y-h-3,s.y+3,s.y-h-7,s.y+7]) choices.push({x,y,w,h});
          }
          }
        }
      }
      for(const s of parts.filter(p=>p.x===p.x2)) {
        for(const w of [96,76,55,32]) for(const dx of [8,-w-8]) {
          choices.push({x:s.x+dx,y:(s.y+s.y2)/2-6.5,w,h:13});
        }
      }
      words.push(place(e.label,choices));
    }
    result.set(r,words);
  }
  return result;
}
