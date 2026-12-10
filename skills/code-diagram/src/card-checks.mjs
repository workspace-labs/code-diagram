import { createHash } from 'node:crypto';
import { Refusal } from './refusal.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Redacted proofs carry an opaque revision in memory. The local file identity
// keeps a shared diagram from being a public hash of a masked password.
const privateRevisions = new WeakMap();

export function maskedRowRevision(localIdentity, file, rawLine) {
  if (localIdentity) return digest([localIdentity, file, rawLine]);
}

export function bindHiddenEvidence(safe, original, localFileIdentity, hiddenWords = []) {
  if (safe.hiddenLines || hiddenWords.length) {
    privateRevisions.set(safe, digest([localFileIdentity, original.lines, hiddenWords]));
  }
  return safe;
}

export function bindHiddenWords(proof, localFileIdentity, hiddenWords) {
  if (!hiddenWords.length) return proof;
  const copy = { ...proof };
  privateRevisions.set(copy, digest([privateRevisions.get(proof), localFileIdentity, hiddenWords]));
  return copy;
}

export function bindExcerpt(excerpt, full) {
  // Masked bodies already have a private revision. Clear bodies can travel
  // with their agreement, including changes below the visible excerpt.
  privateRevisions.set(excerpt, privateRevisions.get(full) ?? digest(full.lines));
  return excerpt;
}

function refuse(problems) {
  if (problems.length) throw new Refusal(problems.map((reason, index) => `${index + 1}. ${reason}`).join('\n'));
}

export function resultEntries(result) {
  if (!result || Object.keys(result).length !== 1 || !Array.isArray(result.agreed)) {
    throw new Refusal('1. The check result needs an object containing only an agreed list.');
  }
  return result.agreed;
}

export function agreementMap(agreed) {
  const reports = new Map();
  const problems = [];
  for (const [index, entry] of agreed.entries()) {
    const label = 'Check result entry ' + (index + 1);
    if (!entry || !Number.isSafeInteger(entry.card) || entry.card < 1 ||
        typeof entry.fingerprint !== 'string' || !/^[0-9a-f]{64}$/u.test(entry.fingerprint) ||
        Object.keys(entry).length !== 2) {
      problems.push(label + ' needs a positive card number and the fingerprint from its drawn panel.');
    } else if (reports.has(entry.card)) {
      problems.push(label + ' repeats card ' + entry.card + '. Record its agreement only once.');
    } else {
      reports.set(entry.card, entry.fingerprint);
    }
  }
  refuse(problems);
  return reports;
}

export function makeCardChecks(agreed = []) {
  const reports = agreementMap(agreed);
  const problems = [];
  let total = 0;
  let checked = 0;
  // A part-page box also carries its place on the board, its role and what it
  // belongs to, so an agreement with one door's check cannot pass to an open
  // door or to another door's check.
  function card(number, title, description, proof, role) {
    total++;
    const evidence = [number, title, description, proof.file, proof.startLine, proof.endLine,
      proof.lines, privateRevisions.get(proof)];
    const fingerprint = digest(role === undefined ? evidence : [...evidence, role]);
    const reported = reports.get(number);
    if (reported !== undefined) {
      reports.delete(number);
      if (reported !== fingerprint) {
        problems.push(`The agreement for card ${number} does not match its current words, file, lines or place on the board. Have the current card checked again.`);
      } else {
        checked++;
      }
    }
    return { checked: reported === fingerprint, fingerprint };
  }
  function finish() {
    for (const number of reports.keys()) problems.push(`The check result names card ${number}, which has no panel in this list.`);
    refuse(problems);
    return { checked, total };
  }
  return { card, finish };
}
