import { readFileSync } from 'node:fs';
import { lineChangeSentence } from './change-pen-line-note.mjs';
import { escape } from './part-board-frame.mjs';

const styles = readFileSync(new URL('./change-pen-notes.css', import.meta.url), 'utf8');
const positionPattern = /<p class="page-position">(\d+) of \d+(?: · scroll down for the next)?<\/p>/gu;
const notesPattern = /<section class="diagram-page change-pen-notes-page" aria-labelledby="page-\d+">[\s\S]*?<\/section>/u;

function position(number, total, extraClass = '') {
  const next = number < total ? ' · scroll down for the next' : '';
  return '<p class="page-position' + extraClass + '">' + number + ' of ' + total + next + '</p>';
}

function pageCount(html, total) {
  return html.replace(positionPattern, (_, number) => position(Number(number), total));
}

function boxLink({ number, target, title, page }) {
  const label = [page, title].filter(Boolean).join(' · ') || 'Box ' + number;
  return '<li><a class="change-pen-notes-link" href="#' + escape(target) + '">' +
    '<b class="change-pen-notes-number">' + number + '</b><span>' + escape(label) + '</span></a></li>';
}

function entry({ file, line, before, after, hiddenChanged, boxes }) {
  const reads = boxes.length === 1 ? '1 box reads' : boxes.length + ' boxes read';
  return '<li class="change-pen-notes-entry"><p>Line ' + line + ' of <u>' + escape(file) +
    '</u> changed. ' + lineChangeSentence(before, after, hiddenChanged) + '</p><p class="change-pen-notes-reads">' +
    reads + ' this line:</p><ul>' + boxes.map(boxLink).join('') + '</ul></li>';
}

export function addChangePenNotes(html, rows, guidance) {
  if (!rows.length) return html;
  const scrollingPages = [...html.matchAll(positionPattern)].length;
  const total = (scrollingPages || 1) + 1;
  const firstPosition = scrollingPages ? '' : position(1, total, ' change-pen-single-position');
  const heading = '<div class="page-heading"><span class="page-number" aria-hidden="true">' +
    total + '</span><h2 id="page-' + total + '">Notes</h2>' +
    '<p class="page-summary">Select a number to jump to its box.</p>' + position(total, total) + '</div>';
  const nextSteps = '<div class="change-pen-notes-guidance"><h3>What to do now</h3>' +
    guidance.map(line => '<p>' + escape(line) + '</p>').join('') + '</div>';
  const page = '<section class="diagram-page change-pen-notes-page" aria-labelledby="page-' +
    total + '">' + heading + '<ul class="change-pen-notes-list">' + rows.map(entry).join('') +
    '</ul>' + nextSteps + '</section>';
  return pageCount(html, total).replace('</main>', () => firstPosition + page + '</main>')
    .replace('</head>', () => '<style id="change-pen-notes">' + styles + '</style></head>');
}

export function removeChangePenNotes(html) {
  if (!notesPattern.test(html)) return html;
  const prior = html.replace(notesPattern, '')
    .replace(/<p class="page-position change-pen-single-position">[^<]*<\/p>/u, '')
    .replace(/<style id="change-pen-notes">[^<]*<\/style>/u, '');
  return pageCount(prior, [...prior.matchAll(positionPattern)].length);
}
