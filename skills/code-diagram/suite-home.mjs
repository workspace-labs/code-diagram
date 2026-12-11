// Imported before test code, once per process, including single-file runs.
import { lstatSync, mkdtempSync, rmSync, statSync, watch } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';

function metadata(file, inspect = lstatSync) {
  try {
    const stat = inspect(file, { bigint: true });
    return [stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].join('/');
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(error.code)) return error.code;
    throw error;
  }
}

function guardHome(home) {
  const folder = path.join(home, '.code-diagram');
  const key = path.join(folder, 'hidden-letters.key');
  function isDirectory() {
    try { return lstatSync(folder).isDirectory(); }
    catch (error) {
      if (['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(error.code)) return false;
      throw error;
    }
  }
  // lstat inspects metadata only. Never open the key or follow a linked folder.
  const snapshot = () => [metadata(folder), isDirectory() ? metadata(key) : ''].join('|');
  const before = snapshot();
  const parentStamp = () => metadata(home, statSync);
  const initialParent = parentStamp();
  let lastNamedEvent = initialParent;
  const watchers = [];
  let changed = false;

  function observe(directory, onEvent, onUnavailable) {
    try {
      const watcher = watch(directory, { persistent: false }, onEvent);
      // Some filesystems cannot report events. The metadata comparison still runs.
      watcher.on('error', () => {
        onUnavailable?.();
        watcher.close();
      });
      watchers.push(watcher);
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'ENOSYS', 'ENOSPC', 'EMFILE', 'ENFILE', 'ENOTSUP'].includes(error.code)) throw error;
      onUnavailable?.();
    }
  }
  observe(home, (event, name) => {
    if (name?.toLowerCase() === '.code-diagram') changed = true;
    if (name) lastNamedEvent = parentStamp();
  }, () => { lastNamedEvent = null; });
  // Watching a removed folder can spin on Windows. The parent watcher and
  // metadata comparison still detect changes there.
  if (process.platform !== 'win32' && isDirectory()) observe(folder, () => { changed = true; });

  return {
    parentChanged: () => parentStamp() !== initialParent,
    finish() {
      for (const watcher of watchers) watcher.close();
      if (changed || snapshot() !== before) return "The runner's .code-diagram changed during the tests.";
      const currentParent = parentStamp();
      if (currentParent !== initialParent && currentParent !== lastNamedEvent) {
        return "Could not verify the runner's .code-diagram because its home changed without a file notification.";
      }
    },
  };
}

const homes = new Set([homedir(), process.env.HOME, process.env.USERPROFILE].filter(Boolean).map(home => path.resolve(home)));
const guards = [...homes].map(guardHome);
const temporary = mkdtempSync(path.join(tmpdir(), 'code-diagram-suite-'));
// Chrome needs the original Windows profile to recognise its separate test data.
// Only the browser helper restores it; cases and Node children keep the test home.
if (process.platform === 'win32' && process.env.USERPROFILE) {
  process.env.CODE_DIAGRAM_TEST_ORIGINAL_USERPROFILE ??= process.env.USERPROFILE;
}
process.env.HOME = process.env.USERPROFILE = temporary;

// A final create followed by a removal leaves only the parent directory timestamp.
// Allow pending filesystem notifications to distinguish it from an unrelated file.
// If the filesystem cannot identify the change, finish() fails the run.
process.once('beforeExit', () => {
  if (guards.some(guard => guard.parentChanged())) setTimeout(() => {}, 100);
});

// Node skips exit hooks on its default signal path. Keep the usual shell status.
process.once('SIGINT', () => process.exit(130));
process.once('SIGTERM', () => process.exit(143));
process.once('exit', () => {
  try {
    for (const guard of guards) {
      const problem = guard.finish();
      if (problem) {
        process.stderr.write(problem + '\n');
        process.exitCode = 1;
      }
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
