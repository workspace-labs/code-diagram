import { createHash, createHmac, randomBytes } from 'node:crypto';
import { hiddenKey } from './hidden-key.mjs';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Only the closure sees the derived secret. The two public markers let a new
// reader distinguish a moved project from an unavailable key. Released readers
// see an unfamiliar folder whenever evidence needs the new format.
export async function keyedEvidence(root, identity, create = false) {
  const key = await hiddenKey(root, { create });
  const local = createHmac('sha256', key ?? randomBytes(32))
    .update(JSON.stringify(['code-diagram hidden letters v1', identity])).digest();
  const sign = values => createHmac('sha256', local).update(JSON.stringify(values)).digest('hex');
  return { sign, available: Boolean(key), folder: sign('drawing folder'), location: hash(identity) };
}

// Arrays are the historical folder identity. Old drawings and their second
// readings continue to use their original byte representation.
export function privateFingerprint(identity, ...values) {
  return identity?.sign ? identity.sign(values) : hash([identity, ...values]);
}
