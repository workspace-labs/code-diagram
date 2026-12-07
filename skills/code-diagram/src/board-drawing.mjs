import { boardLayouts } from './board-layout.mjs';
import { controls, escape, memberships, wires } from './end-elements.mjs';

function filters(paths) {
  return [...paths.map((_,i) => ['path-'+(i+1),'end-member-'+(i+1)]),['stops','end-stopped']]
    .map(([id,on]) => {
      const selected = '.end-page:has(#end-'+id+':checked) ';
      return selected+'.board-item:not(.'+on+') { opacity:var(--faded-card-opacity); --board-ink:var(--quiet); --board-edge:var(--line); }\n'+
        selected+'.board-item.'+on+' { --board-edge:var(--route); }\n'+
        selected+'.board-item:not(.'+on+'):focus-visible { opacity:1; }\n'+
        selected+'.end-wire:not(.'+on+') { opacity:.96; }\n'+
        selected+'.end-wire:not(.'+on+') text { fill:var(--quiet); }\n'+
        selected+'.end-wire.end-go:not(.end-write,.'+on+') :is(.end-line,.end-tip) { opacity:.58; }';
    }).join('\n');
}

function key(graph) {
  const {board} = graph;
  const kinds = new Set(graph.nodes.map(n => n.kind));
  const entries = [['step','step'],['check','question'],['data','data'],['stop','stops here']];
  if (board.data.length || board.saved.length) kinds.add('data');
  if (board.people.length) kinds.add('step');
  if (board.side.length) { entries.push(['service','outside service / store']); kinds.add('service'); }
  const used = entries.filter(([kind]) => kinds.has(kind));
  if (graph.edges.some(e => e.kind !== 'no') || board.entries.length) used.push(['on','goes on']);
  if (graph.edges.some(e => e.kind === 'no')) used.push(['no','a check said no']);
  if (graph.edges.some(e => board.saved.includes(e.to))) used.push(['write','writes data']);
  used.push(['checked','Checked'],['found','File found only']);
  return '<div class="board-key board-frame" data-band="key" aria-label="Diagram key"><b class="board-label">Key</b><ul class="end-key">'+
    used.map(([kind,label]) => '<li><i aria-hidden="true" class="mark-'+kind+'"></i>'+label+'</li>').join('')+'</ul></div>';
}

export function renderBoard(graph, original, hand) {
  const {board} = graph;
  const members = new Map(board.membership.map(m => [m.ref,m.paths]));
  const nodes = new Map(graph.nodes.map(n => [n.id,n]));
  const stops = new Set(graph.edges.filter(e => e.kind === 'no').flatMap(e => [e.from,e.to]));
  function classes(ref) {
    return memberships(nodes.get(ref)?.paths ?? members.get(ref) ?? [],stops.has(ref));
  }
  function box(ref,kind,position='') {
    const {title,description,panelId,lines,tag,checked} = original(ref);
    const detail = lines ?? [description || title];
    const dot = '<i role="img" aria-label="'+(checked ? 'Checked' : 'File found only')+
      '" class="board-dot '+(checked ? 'checked' : 'found-only')+'"></i>';
    const compact = ['statement','caption','number','write-line'].includes(kind);
    const linesToShow = compact ? [] : detail;
    const inlineDetail = compact && lines?.length ? ' · ' + escape(lines.join(' · ')) : '';
    const words = '<strong>'+escape(title)+inlineDetail+'</strong>'+linesToShow.map(s => '<span class="board-line">'+escape(s)+'</span>').join('');
    return '<a class="board-box board-item board-'+kind+' '+classes(ref)+(position ? ' board-pos' : '')+
      '" data-ref="'+escape(ref)+'" href="#end-'+escape(panelId)+'" id="end-'+escape(panelId.replace('panel-','card-'))+
      '"'+(position ? ' style="'+position+'"' : '')+'>'+ (tag ? '<small class="board-tag">'+escape(tag)+'</small>' : '')+words+dot+'</a>';
  }
  function head(title,ref) {
    return '<div class="board-heading"><h3>'+title+'</h3>'+(ref ? box(ref,'caption') : '')+'</div>';
  }
  const people = board.people.map(ref => {
    const entry = board.entries.find(e => e.from === ref);
    let line = '';
    if (entry) {
      const p = entry.proof;
      const targetTitle = escape(original(entry.to).title);
      line = '<span role="img" aria-label="Opens Screen: '+targetTitle+'" class="board-drop board-item '+classes(ref)+'" data-screen="'+targetTitle+'" data-from="'+escape(ref)+'" data-to="'+escape(entry.to)+'"'+
        (p ? ' data-file="'+escape(p.file)+'" data-start-line="'+p.startLine+'" data-end-line="'+p.endLine+'"' : '')+'></span>';
    }
    return '<div class="board-person-slot">'+box(ref,'person')+line+'</div>';
  }).join('');
  const screen = board.screen.caption || board.screen.columns.length
    ? '<section class="board-screen board-frame" data-band="screen">'+head('Screen',board.screen.caption)+
      '<div class="board-columns">'+board.screen.columns.map(c => '<div><h4 class="board-label">'+escape(c.heading)+'</h4>'+
        c.items.map(ref => box(ref,'statement')).join('')+'</div>').join('')+'</div></section>' : '';
  const side = board.side.length ? '<section class="board-side" data-band="side"><h3 class="board-label">Outside services · Data</h3>'+
    board.side.map(ref => box(ref,'service')).join('')+'</section>' : '';
  const sheets = board.data.length ? '<section class="board-data board-frame" data-band="data">'+head('The data',board.dataCaption)+
    '<div class="board-sheets" style="--sheets:'+board.data.length+'">'+board.data.map(ref => box(ref,'sheet')).join('')+'</div></section>' : '';
  const numbers = board.numbers.length ? '<section class="board-numbers board-frame" data-band="numbers"><h3 class="board-label">Numbers that decide</h3>'+
    '<ul>'+board.numbers.map(ref => '<li>'+box(ref,'number')+'</li>').join('')+'</ul></section>' : '';

  const {wide,phone} = boardLayouts(graph);
  function position(r,plan,p,unit) {
    return `--${p}x:${100*r.x/plan.w}%;--${p}y:${unit*r.y}px;--${p}w:${100*r.w/plan.w}%;--${p}h:${unit*r.h}px`;
  }
  const pos = (a,b) => position(a,wide,'d',5.5)+';'+position(b,phone,'m',8);
  const labels = graph.paths.map((p,i) => '<h4 class="board-path board-label board-pos board-item end-member-'+(i+1)+
    '" style="'+pos(wide.labels[i],phone.labels[i])+'">'+escape(p.name)+'</h4>').join('');
  const stages = board.stages.map(s => '<span class="board-label">'+escape(s.heading)+'</span>').join('');
  const mobileStages = phone.stageLabels.map(r => '<span class="board-mobile-stage board-pos board-label" style="'+
    pos({x:0,y:0,w:0,h:0},r)+'">'+escape(board.stages[r.stage].heading)+'</span>').join('');
  const cards = graph.nodes.map(n => box(n.id,board.saved.includes(n.id) || n.kind === 'data' ? 'data-node' : n.kind,
    pos(wide.cards.get(n.id),phone.cards.get(n.id)))).join('');
  const written = wide.written ? '<section class="board-written board-pos" data-band="written" style="'+
    pos(wide.written,{x:0,y:0,w:44,h:1})+'"><h4>What is written</h4>'+
    board.written.map(ref => box(ref,'write-line')).join('')+'</section>' : '';
  const success = graph.nodes.some(n => n.kind !== 'stop' && !graph.edges.some(e => e.from === n.id));
  const rails = wide.entries.map(entry => {
    const mobile = phone.entries.find(e => e.from===entry.from && e.to===entry.to);
    return '<i class="board-entry-rail board-item '+memberships(entry.paths,false)+'" style="--rail-x:'+
      100*entry.x/wide.w+'%;--phone-rail-x:'+100*mobile.x/phone.w+'%"></i>';
  }).join('');
  const brain = '<section class="board-brain board-frame" data-band="brain">'+
    '<div class="board-brain-grid'+(success ? ' has-done' : '')+'" style="--entry-width:'+
    100*wide.entryGutter/wide.w+'%;--phone-entry-width:'+100*phone.entryGutter/phone.w+'%">'+head('Brain',board.brainCaption)+
    (rails ? '<div class="board-entry-rails" aria-hidden="true">'+rails+'</div>' : '')+
    '<div class="board-stages" style="--stages:'+board.stages.length+'">'+stages+
    '</div><div class="board-map" style="--wide-height:'+wide.h*5.5+'px;--phone-height:'+phone.h*8+'px">'+labels+mobileStages+
    wires(wide,'wide',hand)+wires(phone,'phone',hand)+cards+written+'</div>'+
    (success ? '<div class="board-done">Done</div>' : '')+'</div></section>';
  return '<style>'+filters(graph.paths)+'</style><div class="end-tools">'+controls(graph.paths)+'</div>'+
    '<div class="composed-board'+(side ? ' has-side' : '')+'"><div class="board-top'+(people ? ' has-people' : '')+'">'+
    (people ? '<div class="board-people" data-band="people" style="--people:'+board.people.length+'">'+people+'</div>' : '')+key(graph)+
    '</div><div class="board-middle"><div class="board-main">'+screen+brain+'</div>'+side+'</div>'+sheets+numbers+'</div>';
}
