import { Refusal } from './refusal.mjs';

export const keyNameLimit = 30;

export function isKeyName(value) {
  return typeof value === 'string' && /^[\p{L}_][\p{L}\p{N}_.-]*$/u.test(value);
}

export function readPrivateNames(list) {
  if (list == null || !Object.hasOwn(list, 'privateNames')) return undefined;
  const names = list.privateNames;
  if (!Array.isArray(names)) throw new Refusal('1. privateNames needs a list of key names.');
  if (names.length > keyNameLimit) {
    throw new Refusal(`1. privateNames can contain at most ${keyNameLimit} names. Remove entries from position ${keyNameLimit + 1} onward.`);
  }
  const seen = new Set();
  for (const [index, name] of names.entries()) {
    const position = index + 1;
    if (!isKeyName(name)) {
      throw new Refusal(`1. privateNames entry ${position}: give a key name starting with a letter or underscore. Use only letters, digits, underscores, dots and hyphens.`);
    }
    if (seen.has(name)) {
      throw new Refusal(`1. privateNames entry ${position}: this key name already appears earlier in the list.`);
    }
    seen.add(name);
  }
  return names;
}

export function trackPrivateNames(names) {
  const wanted = new Set(names);
  const found = new Set();
  const values = new Set();
  return {
    name(name) {
      if (wanted.has(name)) found.add(name);
      const leaf = name.split('.').at(-1);
      if (wanted.has(leaf)) found.add(leaf);
    },
    value(value) {
      if (wanted.has(value)) values.add(value);
    },
    validate(hide) {
      for (const [index, name] of names.entries()) {
        const label = `1. privateNames entry ${index + 1}`;
        if (hide(name) !== name || (!found.has(name) && values.has(name))) {
          throw new Refusal(`${label} looks like a private value. Give only the key's name.`);
        }
        if (!found.has(name)) {
          throw new Refusal(`${label} is not a setting name found in the project. Check its spelling.`);
        }
      }
    },
  };
}
