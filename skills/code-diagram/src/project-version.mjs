import { spawnSync } from 'node:child_process';
import { constants } from 'node:fs';
import { access, lstat, readdir, realpath } from 'node:fs/promises';
import { devNull } from 'node:os';
import path from 'node:path';

// Resolve the installed program before Git enters the project. In particular,
// a relative PATH entry or a git executable shipped in the project is not Git.
async function installedGit(root) {
  for (const directory of (process.env.PATH || '').split(path.delimiter)) {
    if (!path.isAbsolute(directory)) continue;
    try {
      const file = await realpath(path.join(directory, process.platform === 'win32' ? 'git.exe' : 'git'));
      const relative = path.relative(root, file);
      if (!relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) continue;
      await access(file, constants.X_OK);
      return file;
    } catch {
      // Keep looking in the remaining PATH directories.
    }
  }
  return null;
}

function gitReader(program, root) {
  // Do not inherit a caller's Git directory, index, trace file or command overrides.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  Object.assign(env, {
    GIT_OPTIONAL_LOCKS: '0', GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1',
    GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1', LC_ALL: 'C',
    GIT_TRACE2: '0', GIT_TRACE2_EVENT: '0', GIT_TRACE2_PERF: '0',
  });
  const options = ['--no-pager', '--git-dir=' + path.join(root, '.git'), '--work-tree=' + root,
    '-c', 'core.hooksPath=' + devNull,
    '-c', 'core.untrackedCache=false', '-c', 'status.submoduleSummary=false'];
  return (...args) => {
    const result = spawnSync(program, [...options, ...args], {
      cwd: path.dirname(program), env, encoding: 'utf8', windowsHide: true,
      timeout: 30000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    });
    // Status can exit successfully after warning that a directory was unreadable.
    if (result.error || result.status !== 0 || result.stderr) throw new Error('Git could not read the version.');
    return result.stdout;
  };
}

export function today() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')].join('-');
}

export async function readProjectVersion(projectRoot) {
  const date = today();
  let commit = null;
  let shortCommit = null;
  const missing = reason => ({ date, commit, shortCommit, dirty: null, reason });
  try {
    const root = await realpath(projectRoot);
    const program = await installedGit(root);
    if (!program) return missing('git-missing');
    try {
      const entry = await lstat(path.join(root, '.git'));
      if (!entry.isFile() && !entry.isDirectory()) return missing('unavailable');
    } catch (error) {
      if (error.code === 'ENOENT') return missing('no-git');
      throw error;
    }

    const git = gitReader(program, root);
    const head = git('rev-parse', '--revs-only', 'HEAD').trimEnd();
    if (head) {
      if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(head)) return missing('unavailable');
      const short = git('rev-parse', '--short', head).trimEnd();
      if (short.length < 4 || !head.startsWith(short)) return missing('unavailable');
      commit = head;
      shortCommit = short;
    }
    const gitDir = git('rev-parse', '--absolute-git-dir').trimEnd();
    // Reading a shared index can refresh its timestamp even with optional locks off.
    if ((await readdir(gitDir)).some(name => name.startsWith('sharedindex.'))) return missing('unavailable');

    // Never start a configured clean or process filter. Requiring disabled
    // drivers makes Git fail closed if it needs one to compare file contents.
    const keys = git('config', '--includes', '--name-only', '--null', '--list').split('\0');
    if (keys.some(key => key === 'extensions.partialclone' || /^remote\..*\.promisor$/s.test(key))) {
      return missing('unavailable');
    }
    const filters = new Set(keys.filter(key => /^filter\..*\.(clean|process)$/s.test(key))
      .map(key => key.slice(0, key.lastIndexOf('.'))));
    const disabled = ['--no-optional-locks'];
    // Older Git treats core.fsmonitor=false as a hook filename. With no
    // monitor configured, it already performs a full scan.
    const version = /^git version (\d+)\.(\d+)/.exec(git('version'));
    if (!version) return missing('unavailable');
    if (+version[1] > 2 || (+version[1] === 2 && +version[2] >= 36)) {
      disabled.push('-c', 'core.fsmonitor=false');
    } else if (keys.includes('core.fsmonitor')) {
      return missing('unavailable');
    }
    for (const filter of filters) {
      // An equals sign in the driver name would change how -c parses the override.
      if (!/^filter\.[A-Za-z0-9._-]+$/.test(filter)) return missing('unavailable');
      disabled.push('-c', filter + '.clean=', '-c', filter + '.process=', '-c', filter + '.required=true');
    }

    // A nested worktree can have its own executable filters. Git also skips
    // checking files flagged assume-unchanged or skip-worktree in the index.
    const entries = git(...disabled, 'ls-files', '--stage', '-v', '-z').split('\0');
    if (entries.some(entry => /^(?:[a-zS] |. 160000 )/.test(entry))) return missing('unavailable');
    const records = git(...disabled, 'status', '--porcelain=v2', '--branch', '--no-ahead-behind',
      '--ignore-submodules=all', '--untracked-files=normal', '--no-renames', '-z').split('\0');
    const oid = records.find(line => line.startsWith('# branch.oid '))?.slice('# branch.oid '.length);
    if (!commit && oid === '(initial)') return missing('no-commit');
    if (!commit || oid !== commit) return missing('unavailable');
    const dirty = records.some(line => line !== '' && !line.startsWith('# '));
    return { date, commit, shortCommit, dirty, reason: null };
  } catch {
    return missing('unavailable');
  }
}
