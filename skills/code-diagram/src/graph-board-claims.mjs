import { appendDescription } from './word-origins.mjs';
import { Refusal } from './refusal.mjs';

// Cardinality is a separate, reviewable statement. Its ordered endpoints and
// end marks belong to the fingerprint even when its source is an older link.
export function bindGraphClaims(pages) {
  const o=pages.boards?.database;
  if(!o) return;
  const {sheets,links}=pages.database;
  const names=new Map(sheets.map(s=>[s.id,s.name]));
  function attach(link,from,to) {
    if(from.includes('[hidden]') || to.includes('[hidden]')) throw new Refusal('1. Give the linked sheets names that can be shown in full.');
    appendDescription(o.extra[link.extraIndex], [' Link ends: ', ' (', ') and ', ' (', ').'],
      from, link.fromMark, to, link.toMark);
  }
  for (const m of o.marks) {
    const link=links[m.index];
    attach(m,names.get(link.from),names.get(link.to));
  }
  for (const l of o.newLinks) attach(l,sheets[l.fromIndex].name,sheets[l.toIndex].name);
}
