import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const run = promisify(execFile);
const keyBytes = 32;
const filename = 'hidden-letters.key';
const checksum = bytes => createHash('sha256').update(bytes).digest();
const posix = process.platform !== 'win32';

function ownerOnly(info) {
  return !posix || (info.uid === process.getuid() && (info.mode & 0o077) === 0);
}

// macOS extended ACLs can grant access even when every group/other mode bit
// is zero. Node's stat does not expose them. Accept only ordinary mode lines
// and deny-only entries (including the customary home-folder delete denial).
async function privateAcl(...paths) {
  if (process.platform !== 'darwin') return true;
  const { stdout, stderr } = await run('/bin/ls', ['-ldben', ...paths], {
    env: { LC_ALL: 'C', HOME: homedir(), USERPROFILE: homedir() }, timeout: 3000,
  });
  const rows = stdout.trimEnd().split('\n');
  const mode = /^[-d][rwxSsTt-]{9}[@+ ]/u;
  return !stderr && rows.filter(row => mode.test(row)).length === paths.length &&
    rows.every(row => mode.test(row) || /^\s*\d+: .+ deny [a-z_,]+$/u.test(row));
}

function sameFile(a, b) {
  return a.ino !== 0n && a.ino === b.ino && a.dev === b.dev;
}

async function insideProject(directory, root, projectStat) {
  // Compare actual directories too, in case this volume has case-insensitive names.
  for (let current = directory; ; current = path.dirname(current)) {
    if (current === root || sameFile(await stat(current, { bigint: true }), projectStat)) return true;
    if (current === path.dirname(current)) return false;
  }
}

async function readKey(file, waitForWriter = false) {
  let info = await lstat(file);
  // A simultaneous first drawing can reserve the filename just before writing.
  if (waitForWriter && info.isFile() && info.size === 0) {
    for (const wait of [10, 40]) {
      await delay(wait);
      info = await lstat(file);
      if (info.size !== 0) break;
    }
  }
  if (!info.isFile() || info.nlink !== 1 || !ownerOnly(info)) return null;
  if (!await privateAcl(file)) return null;
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const current = await handle.stat();
    if (!current.isFile() || current.nlink !== 1 || !ownerOnly(current) ||
        current.dev !== info.dev || current.ino !== info.ino || current.size !== keyBytes * 2) return null;
    const record = Buffer.alloc(keyBytes * 2);
    const { bytesRead } = await handle.read(record);
    const key = record.subarray(0, keyBytes);
    return bytesRead === record.length && checksum(key).equals(record.subarray(keyBytes)) ? key : null;
  } finally {
    await handle.close();
  }
}

async function createOrRead(file) {
  let handle;
  try {
    handle = await open(file, 'wx', 0o600);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return readKey(file, true);
  }
  try {
    if (!ownerOnly(await handle.stat()) || !await privateAcl(file)) return null;
    const key = randomBytes(keyBytes);
    await handle.writeFile(Buffer.concat([key, checksum(key)]));
    await handle.sync();
    return key;
  } finally {
    await handle.close();
  }
}

// Storage errors only remove the ability to compare hidden letters. Never expose
// filesystem error text (or any key bytes) through a user-facing command.
export async function hiddenKey(projectRoot, { create = false } = {}) {
  try {
    const [home, root] = await Promise.all([realpath(homedir()), realpath(projectRoot)]);
    const projectStat = await stat(root, { bigint: true });
    const homeStat = await stat(home);
    if (posix && (homeStat.uid !== process.getuid() || (homeStat.mode & 0o022) !== 0)) return null;
    if (await insideProject(home, root, projectStat)) return null;
    const dir = path.join(home, '.code-diagram');
    let directory;
    try { directory = await lstat(dir); }
    catch (error) {
      if (!create || error.code !== 'ENOENT' || !await privateAcl(home)) return null;
      try { await mkdir(dir, { mode: 0o700 }); }
      catch (mkdirError) { if (mkdirError.code !== 'EEXIST') throw mkdirError; }
      directory = await lstat(dir);
    }
    if (!directory.isDirectory() || !ownerOnly(directory) ||
        sameFile(await stat(dir, { bigint: true }), projectStat) || !await privateAcl(home, dir)) return null;
    const file = path.join(dir, filename);
    return await (create ? createOrRead(file) : readKey(file));
  } catch {
    return null;
  }
}
