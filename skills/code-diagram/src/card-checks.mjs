import { createHash } from 'node:crypto';
import { privateFingerprint } from './hidden-evidence.mjs';
import { Refusal } from './refusal.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Redacted proofs keep their private revisions in memory until the panel or
// reading is signed. New drawings bind these revisions to a local secret.
const privateRevisions = new WeakMap();
// A second reading changes the source portion of an agreement. Preserve the
// separate binding to private card wording without storing that wording.
const privateWords = new WeakMap();
// A reader packet can hide more of a row than a new drawing does. Keep a
// folder-bound revision of the entire source range, independent of its mask.
const sourceRevisions = new WeakMap();
// Only the agreement calculation needs the complete redacted function in memory.
const completeExcerpts = new WeakMap();

export function maskedRowRevision(localIdentity, file, rawLine) {
  if (localIdentity) return digest([localIdentity, file, rawLine]);
}

export function bindHiddenEvidence(safe, original, localFileIdentity, hiddenWords = []) {
  if (!localFileIdentity) return safe;
  sourceRevisions.set(safe, privateFingerprint(localFileIdentity, original.lines));
  if (hiddenWords.length) privateWords.set(safe, privateFingerprint(localFileIdentity, hiddenWords, 'card wording'));
  if (safe.hiddenLines || hiddenWords.length) {
    privateRevisions.set(safe, privateFingerprint(localFileIdentity, original.lines, hiddenWords));
  }
  return safe;
}

export function bindHiddenWords(proof, localFileIdentity, hiddenWords) {
  if (!hiddenWords.length) return proof;
  const copy = { ...proof };
  sourceRevisions.set(copy, sourceRevisions.get(proof));
  if (completeExcerpts.has(proof)) completeExcerpts.set(copy, completeExcerpts.get(proof));
  privateWords.set(copy, privateFingerprint(localFileIdentity, privateWords.get(proof), hiddenWords, 'board wording'));
  privateRevisions.set(copy, privateFingerprint(localFileIdentity, privateRevisions.get(proof), hiddenWords, 'board evidence'));
  return copy;
}

export function bindExcerpt(excerpt, full) {
  // Masked bodies already have a private revision. Clear bodies can travel
  // with their agreement, including changes below the visible excerpt.
  privateRevisions.set(excerpt, privateRevisions.get(full) ?? digest(full.lines));
  sourceRevisions.set(excerpt, sourceRevisions.get(full));
  completeExcerpts.set(excerpt, full.lines);
  if (privateWords.has(full)) privateWords.set(excerpt, privateWords.get(full));
  return excerpt;
}

// The card's own source is bound anew on each reading.
function readerClaim(number, page, title, description, file, role, proof) {
  return digest([number, page, title, description, file, role, privateWords.get(proof)]);
}

export function readerFingerprint(claim, startLine, lines, letters) {
  return digest([claim, startLine, lines, letters]);
}

export function maskedReaderFingerprint(claim, startLine, sourceRevision) {
  if (sourceRevision) return digest([claim, startLine, 'masked source', sourceRevision]);
}

// A child can be read after its key changes. Keep its wording and the key's
// description, then bind the exact current declaration to this reading.
export function keyEvidence(letters, occurrence) {
  return digest([letters, occurrence]);
}

export function keyChildClaim(words, evidence) {
  return digest(['key child', words, evidence]);
}

function drawFingerprint(number, title, description, proof, role) {
  const evidence = [number, title, description, proof.file, proof.startLine, proof.endLine,
    proof.lines, privateRevisions.get(proof)];
  return digest(role === undefined ? evidence : [...evidence, role]);
}

// Earlier panels did not save the claim separately. Only reuse a public
// claim if its saved fingerprint proves every input, including its board role.
export function recoverReaderClaim(box) {
  const { number, page, title, description, file, startLine, was, role } = box;
  const proof = { file, startLine, endLine: startLine + was.length - 1, lines: was };
  if (drawFingerprint(number, title, description, proof, role) === box.proof) {
    return readerClaim(number, page, title, description, file, role, proof);
  }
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
  function card(number, title, description, proof, role, page, keyOwner) {
    total++;
    const fingerprint = drawFingerprint(number, title, description, proof, role);
    const claim = readerClaim(number, page, title, description, proof.file, role, proof);
    let keyWords, currentKeyClaim;
    if (keyOwner?.proof.letters) {
      const owner = keyOwner.proof;
      const place = [role[0], keyOwner.title, keyOwner.description ?? null, owner.file, owner.lines, privateWords.get(owner)];
      keyWords = readerClaim(number, page, title, description, proof.file, place, proof);
      const occurrence = owner.repeated ? [owner.startLine, owner.repeatedFile] : undefined;
      currentKeyClaim = keyChildClaim(keyWords, keyEvidence(owner.letters, occurrence));
    }
    const reported = reports.get(number);
    let matches = false;
    if (reported !== undefined) {
      reports.delete(number);
      const lines = completeExcerpts.get(proof) ?? proof.lines;
      const matchesReading = reading => reported === readerFingerprint(reading, proof.startLine, lines, proof.letters) ||
        reported === maskedReaderFingerprint(reading, proof.startLine, sourceRevisions.get(proof));
      matches = reported === fingerprint || matchesReading(claim) || (currentKeyClaim !== undefined && matchesReading(currentKeyClaim));
      if (!matches) {
        const next = keyOwner ? 'If its key changed, have this card read again with the current key on the new drawing.' :
          'Have the current card checked again.';
        problems.push(`The agreement for card ${number} does not match its current words, file, lines or place on the board. ${next}`);
      } else {
        checked++;
      }
    }
    return { checked: matches, fingerprint, claim, keyWords };
  }
  function finish() {
    for (const number of reports.keys()) problems.push(`The check result names card ${number}, which has no panel in this list.`);
    refuse(problems);
    return { checked, total };
  }
  return { card, finish };
}
