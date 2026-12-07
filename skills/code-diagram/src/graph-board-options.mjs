function coversLinkedScreens(lanes, ids, linked) {
  // Range validation drops oversized lists. Count the submitted screen IDs
  // so a layout limit cannot manufacture a missing screen.
  const remaining = new Set(linked);
  for (const lane of lanes) {
    if (!Array.isArray(lane?.columns)) continue;
    for (const column of lane.columns) {
      if (!Array.isArray(column)) continue;
      for (const id of column) {
        if (!remaining.delete(ids.get(id))) return false;
      }
    }
  }
  return remaining.size === 0;
}

// Store positions in the validated lists, never project IDs or arbitrary selectors.
export function prepareGraphOptions(kind, input, raw, h) {
  const front = kind === 'frontend';
  const keys = front ? ['lanes', 'addresses', 'side', 'band'] : ['columns', 'centres', 'marks', 'newLinks', 'side', 'band'];
  const o = h.fields(input, keys, kind + ' board');
  const nodes = front ? raw.screens : raw.sheets;
  const ids = new Map((Array.isArray(nodes) ? nodes : []).map((s, i) => [s?.id, i]));
  const issues = h.problems;
  const seq = (value, min, max, what) => h.rows(value, min, max, kind + ' board ' + what);
  const position = (id, what) => {
    if (!ids.has(id)) issues.push(kind + ' board ' + what + ' must name a listed box.');
    return ids.get(id);
  };
  function number(n, max, what) {
    if (!Number.isInteger(n) || n < 1 || n > max) issues.push(kind + ' board ' + what + ' needs a valid list number starting at 1.');
    return n - 1;
  }
  function name(v, what) {
    const label = h.text(v, kind + ' board ' + what);
    if (label.length > 44) issues.push(kind + ' board heading is too long. Shorten it to 44 characters.');
    return label;
  }
  const out = {};
  if (front) {
    const pages = Array.isArray(raw.pages) ? raw.pages : [];
    const manual = new Map();
    for (const entry of seq(o.addresses ?? [], 0, 64, 'addresses')) {
      const e = h.fields(entry, ['screen','page'], 'A board address');
      const left = position(e.screen, 'address'), right = number(e.page, pages.length, 'address page');
      const screen=nodes?.[left], page=pages[right];
      const matchesTitle=x=>x?.title===screen?.title;
      const unique=screen && page && nodes.filter(matchesTitle).length===1 && pages.filter(matchesTitle).length===1;
      const matchesFile=x=>matchesTitle(x) && x.proof?.file===screen?.proof?.file;
      const sameSource=screen && page && matchesFile(page) && nodes.filter(matchesFile).length===1 && pages.filter(matchesFile).length===1;
      if (!matchesTitle(page) || (!unique && !sameSource)) issues.push('An address must name the same screen without ambiguity. Where titles repeat, match a unique shared source file.');
      if (manual.has(left) || [...manual.values()].includes(right)) issues.push('Match each screen and address at most once.');
      manual.set(left,right);
    }
    const used = new Set(manual.values());
    out.addresses = (Array.isArray(nodes) ? nodes : []).map((s,i) => {
      if (manual.has(i)) return manual.get(i);
      if (nodes.filter(x => x?.title === s?.title).length !== 1) return -1;
      const matches = pages.flatMap((p,j) => p?.title === s?.title && !used.has(j) ? [j] : []);
      return matches.length === 1 ? matches[0] : -1;
    });
    if ('lanes' in o) out.lanes = seq(o.lanes,0,12,'lanes').map(row => {
      const lane = h.fields(row,['name','columns'],'A screen lane');
      return { name:name(lane.name,'lane name'), columns:seq(lane.columns,1,5,'lane columns').map(c =>
        seq(c,1,6,'boxes per column').map(id=>position(id,'column'))) };
    });
  } else {
    if ('columns' in o) out.columns = seq(o.columns,0,5,'columns').map(row => {
      const col = h.fields(row,['name','sheets'],'A sheet column');
      return {name:name(col.name,'column name'),sheets:seq(col.sheets,1,12,'sheets in a column').map(id=>position(id,'column'))};
    });
    out.centres = seq(o.centres ?? [],0,8,'centres').map(id=>position(id,'centre'));
    h.unique(out.centres,'A sheet centre');
    function marks(row) {
      const ends = [row.fromMark,row.toMark];
      if (ends.every(x=>x==='many') || !ends.every(x => ['1','many','up to 1'].includes(x))) {
        issues.push('Give both proven sheet end marks using 1, many or up to 1.');
      }
      return { fromMark:ends[0], toMark:ends[1] };
    }
    out.marks = seq(o.marks ?? [],0,30,'link marks').map(row=>{
      const e = h.fields(row,['link','fromMark','toMark','extra'],'Sheet link marks');
      return {index:number(e.link,raw.links?.length ?? 0,'link marks'),extraIndex:number(e.extra,h.extraCount,'end mark proof'),...marks(e)};
    });
    h.unique(out.marks.map(x=>x.index),'A sheet link with end marks');
    out.newLinks = seq(o.newLinks ?? [],0,24,'additional links').map(row=>{
      const e = h.fields(row,['from','to','fromMark','toMark','extra'],'An additional sheet link');
      const fromIndex = position(e.from,'link'), toIndex = position(e.to,'link');
      if (fromIndex === toIndex) issues.push('Draw a link between two different sheets.');
      return {fromIndex,toIndex,...marks(e), extraIndex:number(e.extra,h.extraCount,'link evidence')};
    });
  }
  const edges = front ? raw.arrows : raw.links;
  const linked = new Set((Array.isArray(edges) ? edges : []).flatMap(e=>[ids.get(e?.from),ids.get(e?.to)]));
  for (const e of out.newLinks ?? []) { linked.add(e.fromIndex); linked.add(e.toIndex); }
  const listed = out.columns?.flatMap(col=>col.sheets);
  const invalidPlacement = front
    ? Array.isArray(o.lanes) && !coversLinkedScreens(o.lanes, ids, linked)
    : listed && (new Set(listed).size !== listed.length || listed.length !== linked.size || listed.some(i=>!linked.has(i)));
  if (invalidPlacement) {
    issues.push(kind + ' board placement must list every connected box exactly once. Put unlinked boxes in the band.');
  }
  if (out.centres?.some(i=>!linked.has(i))) issues.push('A centre must name a sheet on the map.');
  if (out.lanes?.some(l=>l.columns.flat().length>24)) issues.push('Use at most 24 screens per lane. Split the lane at a connection.');
  const remaining = [...ids.values()].filter(i=>!linked.has(i));
  out.band = o.band === undefined ? remaining : seq(o.band,0,32,'band').map(id=>position(id,'band'));
  if (out.band.length !== remaining.length || new Set(out.band).size !== remaining.length || out.band.some(i=>!remaining.includes(i))) {
    issues.push(kind+' board band must include each unlinked box once.');
  }
  const unmatched = front && Array.isArray(raw.pages) ? raw.pages.length-new Set(out.addresses.filter(i=>i>=0)).size : 0;
  if (out.band.length+unmatched>32) issues.push(kind+' board band has more than 32 cards. Group or reduce the unconnected boxes.');
  const sideCount = front ? (Array.isArray(raw.shared) ? raw.shared.length : 0) : h.extraCount;
  out.side = o.side === undefined ? (front ? Array.from({length:sideCount},(_,i)=>i) : []) :
    seq(o.side,0,12,'side cards').map(n=>number(n,sideCount,'side card'));
  h.unique(out.side,'A side card');
  if (front && out.side.length !== sideCount) issues.push('Include every shared piece in the side column.');
  if (out.side.length>12) issues.push('Use at most 12 side cards. Reduce the shared pieces.');
  if (!front) {
    const used = new Set([...out.side,...out.marks.map(x=>x.extraIndex),...out.newLinks.map(x=>x.extraIndex)]);
    if (used.size!==h.extraCount) issues.push('Place each added Database proof on a link or in the side column.');
  } else if (h.extraCount) issues.push('The Frontend board uses the listed screens, arrows, shared pieces and page rows.');
  return out;
}
