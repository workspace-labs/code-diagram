import './suite-home.mjs';
import { readdirSync } from 'node:fs';
import { describe } from 'node:test';

// One discovery entry gives the whole run one home on both Node 20 and 22.
// Group by file so each file keeps its own before/after hooks.
function registerCases(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isDirectory() && entry.name !== 'node_modules') {
      registerCases(new URL(encodeURIComponent(entry.name) + '/', directory));
    } else if (entry.isFile() && entry.name.endsWith('.case.mjs')) {
      const file = new URL(encodeURIComponent(entry.name), directory);
      describe(entry.name, () => import(file.href));
    }
  }
}

registerCases(new URL('.', import.meta.url));
