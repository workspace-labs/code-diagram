import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chmod, link, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { hiddenKey } from './hidden-key.mjs';

const posix = process.platform !== 'win32';

async function fixture(t) {
  const base = await mkdtemp(path.join(tmpdir(), 'hidden-key-'));
  const home = path.join(base, 'home');
  const project = path.join(base, 'project');
  await Promise.all([mkdir(home), mkdir(project)]);
  const previous = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = process.env.USERPROFILE = home;
  t.after(async () => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await rm(base, { recursive: true, force: true });
  });
  const dir = path.join(home, '.code-diagram');
  return { home, project, dir, file: path.join(dir, 'hidden-letters.key') };
}

test('looking for a key writes nothing; concurrent first drawings share one private file', async t => {
  const { home, project, dir, file } = await fixture(t);
  assert.ok((await hiddenKey(project)) === null);
  assert.deepEqual(await readdir(home), []);
  const keys = await Promise.all(Array.from({ length: 12 }, () => hiddenKey(project, { create: true })));
  assert.ok(keys.every(key => key?.length === 32 && key.equals(keys[0])));
  assert.deepEqual(await readdir(dir), [path.basename(file)]);
  assert.ok((await hiddenKey(project)).equals(keys[0]));
  if (posix) {
    assert.equal((await stat(dir)).mode & 0o777, 0o700);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
  }
});

test('an empty, truncated or same-size damaged key is never replaced or accepted', async t => {
  const { project, file } = await fixture(t);
  assert.ok(await hiddenKey(project, { create: true }));
  const before = await stat(file);
  const damaged = await readFile(file);
  damaged[0] ^= 1;
  for (const bytes of [damaged, damaged.subarray(0, 12), Buffer.alloc(0)]) {
    await writeFile(file, bytes);
    assert.ok((await hiddenKey(project)) === null);
    assert.ok((await hiddenKey(project, { create: true })) === null);
    assert.ok((await readFile(file)).equals(bytes));
    assert.equal((await stat(file)).ino, before.ino);
  }
});

test('a project containing the key destination cannot receive a new key, even through a home alias', async t => {
  const { home, project, dir } = await fixture(t);
  assert.ok((await hiddenKey(home, { create: true })) === null);
  const alias = path.join(home, 'alias');
  await symlink(project, alias, 'junction');
  process.env.HOME = process.env.USERPROFILE = alias;
  assert.ok((await hiddenKey(project, { create: true })) === null);
  assert.deepEqual(await readdir(project), []);
  process.env.HOME = process.env.USERPROFILE = home;
  await symlink(project, dir, 'junction');
  assert.ok((await hiddenKey(project, { create: true })) === null);
  assert.deepEqual(await readdir(project), []);
});

test('private storage ignores a key linked into the project or exposed by permissions', { skip: !posix }, async t => {
  const { project, dir, file } = await fixture(t);
  assert.ok(await hiddenKey(project, { create: true }));
  const saved = await readFile(file);
  await chmod(file, 0o644);
  assert.ok((await hiddenKey(project, { create: true })) === null);
  await chmod(file, 0o600);
  await chmod(dir, 0o755);
  assert.ok((await hiddenKey(project, { create: true })) === null);
  await chmod(dir, 0o700);
  await link(file, path.join(project, 'alias'));
  assert.ok((await hiddenKey(project, { create: true })) === null);
  assert.ok((await readFile(file)).equals(saved));
});

test('macOS access grants override mode bits; drawing refuses them before writing key bytes', { skip: process.platform !== 'darwin' }, async t => {
  const { execFileSync } = await import('node:child_process');
  const { home, project, dir, file } = await fixture(t);
  const grant = 'everyone allow list,search,readattr,file_inherit,directory_inherit';
  const acl = (...args) => execFileSync('/bin/chmod', args, { stdio: 'pipe' });
  acl('+a', grant, home);
  assert.ok((await hiddenKey(project, { create: true })) === null);
  assert.deepEqual(await readdir(home), []);
  acl('-a', grant, home);
  acl('+a', 'everyone deny delete', home);
  await mkdir(dir, { mode: 0o700 });
  acl('+a', grant, dir);
  assert.ok((await hiddenKey(project, { create: true })) === null);
  assert.deepEqual(await readdir(dir), []);
  acl('-a', grant, dir);
  const key = await hiddenKey(project, { create: true });
  assert.ok(key?.length === 32);
  acl('+a', 'everyone allow read', file);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.ok((await hiddenKey(project)) === null);
  assert.ok((await hiddenKey(project, { create: true })) === null);
  acl('-a', 'everyone allow read', file);
  assert.ok((await hiddenKey(project)).equals(key));
  acl('-a', 'everyone deny delete', home);
});
