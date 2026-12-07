export { prepareLaneOptions } from './lane-options.mjs';

const stageNames = {
  api: ['Who knocks','The door','Check','Comes back'],
  keys: ['The key','Where it lives','Who uses it'],
};

function plan(kind, data, options) {
  if (kind === 'backend') {
    const byId = new Map(data.nodes.map(n => [n.id,n]));
    const length = Math.max(...data.paths.map(p => p.steps.length)) + 1;
    const headings = options.stages ?? Array.from({length}, (_,i) =>
      i === 0 ? 'Start' : i === length-1 ? 'Result' : 'Step ' + (i+1));
    const lanes = data.paths.map(path => {
      const steps = path.steps.map(({id},i) => {
        const n = byId.get(id);
        return {item:n.step ?? n.question, kind:n.question ? 'question' : 'step', no:n.no, stage:i+1};
      });
      const results = path.ends.map(({id}) => byId.get(id).end);
      return {name:path.name, heading:path.name, source:steps[0].item, steps, results};
    });
    return {headings,lanes};
  }
  const lanes = data.map(row => {
    if (kind === 'api') return {name:row.door.title, source:row.check ?? row.noCheck, written:row.door,
      steps:[{item:row.caller,kind:'step'},{item:row.door,kind:'step'},
        {item:row.check ?? row.noCheck,kind:row.check ? 'question' : 'open',no:row.refusal}], results:[row.returns]};
    return {name:row.key.title, source:row.key, steps:[{item:row.key,kind:'key'},{item:row.location,kind:'step'}],
      results:[row.uses]};
  });
  return {headings:stageNames[kind],lanes};
}

function pieces(kind, data) {
  if (kind === 'backend') {
    const questions = data.nodes.filter(n => n.question).length;
    const results = data.nodes.filter(n => n.end).length;
    return {title:'The paths',subtitle:'Follow the arrows from each starting point. Press a box to read its lines.',
      sideTitle:'Where each path is written', stops:questions,
      key:[...(data.nodes.some(n => n.step) ? [['step','step']] : []),
        ...(questions ? [['question','question'],['stop','stops here']] : []), ['result','result'],['on','goes on'],
        ...(questions ? [['no','a check said no']] : [])],
      counts:[count(data.paths.length,'path'),count(questions,'question'),count(questions,'red stop'),
        count(results,'result'),count(data.nodes.length+questions,'box','boxes')]};
  }
  if (kind === 'api') {
    const questions = data.filter(r => r.check).length;
    return {title:'The doors',subtitle:'Follow the caller to the reply. Press a box to see the code behind it.',
      sideTitle:'Where the check is done',bandTitle:'Where each door is written',
      bandNote:'Open a source card to find the door in the code.',stops:questions,
      key:[['step','step'],...(questions ? [['question','question'],['stop','stops here']] : []),
        ...(questions < data.length ? [['open','no check']] : []),['result','comes back'],['on','goes on'],
        ...(questions ? [['no','a check said no']] : [])],
      counts:[count(data.length,'door'),questions+' with a check',(data.length-questions)+' with no sign-in check',count(questions,'red stop')]};
  }
  const locations = new Map();
  data.forEach(r => locations.set(r.location.title, (locations.get(r.location.title) ?? 0) + 1));
  // When many locations are shown, the strip gives their total. Each name
  // remains on its own card, where the location has its own proof.
  const places = locations.size <= 3 ? [...locations].map(([title,n]) => n+' in '+title) : [count(locations.size,'location')];
  return {title:'The keys',subtitle:'Read the names and places. Press a card to see its source.',
    sideTitle:'Where the key is named in code',stops:0,key:[['key','key'],['step','place or user'],['on','goes to']],
    counts:[count(data.length,'key'),...places,count(new Set(data.map(r=>r.uses.title)).size,'user')]};
}

function count(n, one, many = one+'s') { return n+' '+(n === 1 ? one : many); }

// A wire occupies the gap between two consecutive occupied columns. The
// reserved row below a question belongs only to its drop and its red stop.
function wire(ctx, axis, group, start, end, index, answer, proofItem) {
  const negative = axis === 'drop';
  const attributes = 'class="lane-wire lane-'+axis+'" data-groups="'+group+(negative ? ' stops' : '')+
    '" style="--from:'+start+';--to:'+end+';--order:'+index+'"';
  const stroke = '<i class="lane-stroke"></i><i class="lane-tip"></i>';
  if (!answer) return '<span '+attributes+' aria-hidden="true">'+stroke+'</span>';
  const {id,href} = ctx.link(proofItem);
  return '<a '+attributes+' id="'+ctx.escape(id)+'" href="'+ctx.escape(href)+'" aria-label="'+answer+
    ' — see the source">'+stroke+'<b>'+answer+'</b></a>';
}

function laneGrid(ctx, stages, kind, group, lane, steps, result, label) {
  const {escape,card} = ctx;
  const nodes = [...steps,{item:result,kind:kind==='keys'?'step':'result',stage:stages.length}];
  let markup = '';
  nodes.forEach(({item,kind:shape,no,stage}, i) => {
    const groups = group+(no ? ' stops' : '');
    const slot = stage*2-1;
    const style = ' style="--col:'+slot+';--order:'+(i+1)+'"';
    markup += '<div class="lane-node"'+style+'><span class="lane-mobile-stage">'+escape(stages[stage-1])+'</span>'+
      card(item,{kind:shape,groups,quiet:kind==='backend' ? '' : item.description ?? ''})+'</div>';
    if (no) {
      const stopCard = card(no,{kind:'stop',groups,quiet:kind==='backend' ? '' : no.description ?? ''});
      markup += wire(ctx,'drop',group,slot,slot+1,i+1,'no',no);
      markup += '<div class="lane-refusal"'+style+'>'+stopCard+'</div>';
    }
    if (i) {
      const prev = nodes[i-1];
      markup += wire(ctx,'across',group,(prev.stage*2),slot,i,prev.no ? 'yes' : '',prev.item);
    }
  });
  return '<section class="lane-path" aria-label="'+escape(lane.name)+'">'+
    (label ? '<h4 class="lane-heading" data-groups="'+group+'">'+escape(label)+'</h4>' : '')+
    '<div class="lane-track">'+markup+'</div></section>';
}

export function renderLaneBoard(kind, data, options = {}, ctx) {
  const {escape,card} = ctx;
  const {headings,lanes} = plan(kind,data,options);
  const parts = pieces(kind,data);
  if (kind === 'keys' && options.side) parts.sideTitle = 'Where the key is read in code';
  const order = options.lanes ?? lanes.map((l,i)=>({row:i+1,name:l.name}));
  const groups = order.map(({row,name})=>({id:'g'+row,label:name}));
  if (parts.stops) groups.push({id:'stops',label:'Where it stops'});
  const stages = headings.map((s,i)=>'<span style="grid-column:'+(i*2+1)+'">'+escape(s)+'</span>').join('');
  const paths = order.map(({row,name,stages:positions}) => {
    const lane = lanes[row-1];
    const steps = lane.steps.map((step,i)=>({...step,stage:positions?.[i] ?? i+1}));
    return lane.results.map((result,i) => {
      const heading = kind==='keys' ? '' : lane.heading ?? name;
      const label = lane.results.length>1 ? heading+' · '+(i+1)+' of '+lane.results.length : heading;
      return laneGrid(ctx,headings,kind,'g'+row,lane,steps,result,label);
    }).join('');
  }).join('');
  const columns = headings.map((_,i) => (i ? 'minmax(22px, 4%) ' : '')+'minmax(0,1fr)').join(' ');
  const map = '<div class="lane-map lm-'+kind+'" style="--track:'+columns+'">'+
    '<div class="lane-stage-row">'+stages+'</div>'+paths+'</div>';
  function citations(region) {
    const refs = options[region] ?? order;
    return refs.map(({row,extra})=>{
      const lane = lanes[row-1];
      const item = extra ? options.extra[extra-1] : region === 'band' ? lane.written : lane.source;
      const title = !extra && kind==='backend' ? lane.name : item.title;
      const stopped = kind==='api' && region==='side' && lane.steps.some(step=>step.no);
      const shortFile = item.proof.file;
      return card(item,{kind:region==='side'?'source':'band', title,quiet:shortFile,
        tag:region==='side'&&kind==='api' ? lane.source===data[row-1].noCheck ? 'Open' : 'Check' : '',
        groups:'g'+row+(stopped?' stops':'')});
    }).join('');
  }
  return ctx.frame({...parts,kind,groups,map,key:parts.key.map(([kind,label])=>({kind,label})),
    side:citations('side'),band:kind==='api' ? citations('band') : ''});
}
