import { readFileSync } from 'node:fs';

const instructions = readFileSync(new URL('../SKILL.md', import.meta.url), 'utf8');
const frontmatter = instructions.split(/^---\r?$/mu)[1];
const metadata = frontmatter?.match(/^metadata:\r?\n((?:[ \t]+[^\r\n]*(?:\r?\n|$))+)/mu)?.[1];
export const skillVersion = metadata?.match(/^\s*version:[ \t]*["']?(\d+\.\d+\.\d+)["']?[ \t]*\r?$/mu)?.[1];
if (!skillVersion) throw new Error('Cannot read the version in SKILL.md metadata.');

const dayInWords = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});

export function stampSentence({ date, commit, shortCommit, dirty, reason }) {
  const drawn = 'Drawn ' + dayInWords.format(new Date(date + 'T00:00:00Z')) + ' by code-diagram ' + skillVersion;
  if (commit) {
    const version = drawn + ' from code version ' + shortCommit;
    if (dirty === null) return version + '. Unsaved changes could not be checked.';
    return version + (dirty ? ', plus changes not yet saved.' : '.');
  }
  if (reason === 'git-missing') return drawn + '. Git is unavailable, so no code version was recorded.';
  if (reason === 'unavailable') return drawn + '. The code version could not be checked.';
  return drawn + '. This project has no saved code versions.';
}

export function renderDiagramStamp(version) {
  const { date, commit, shortCommit, dirty, reason } = version;
  const facts = commit
    ? `data-commit="${commit}" data-short-commit="${shortCommit}" data-dirty="${dirty ?? 'unknown'}"`
    : `data-reason="${reason}"`;
  return `<p class="hint file" id="diagram-stamp" data-date="${date}" ${facts}>${stampSentence(version)}</p>`;
}

export function readDiagramStamp(html) {
  // Only the tool's own title-bar line carries these facts. Source excerpts are escaped.
  const line = html.match(/<\/h1><p class="hint file" id="diagram-stamp" data-date="(\d{4}-\d{2}-\d{2})" ([^<>]+)>[^<>]*<\/p><\/header>/u);
  if (!line) return null;
  const [, date, facts] = line;
  const day = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) return null;

  const saved = facts.match(/^data-commit="([0-9a-f]{40}|[0-9a-f]{64})" data-short-commit="([0-9a-f]{4,64})" data-dirty="(true|false|unknown)"$/u);
  if (saved && saved[1].startsWith(saved[2])) {
    const dirty = saved[3] === 'unknown' ? null : saved[3] === 'true';
    return { date, commit: saved[1], shortCommit: saved[2], dirty, reason: dirty === null ? 'unavailable' : null };
  }
  const missing = facts.match(/^data-reason="(no-git|git-missing|no-commit|unavailable)"$/u);
  if (missing) return { date, commit: null, shortCommit: null, dirty: null, reason: missing[1] };
  return null;
}
