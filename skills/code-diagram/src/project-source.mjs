import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

// This local directory identity already binds agreements for hidden evidence.
export async function directoryIdentity(root) {
  const info = await stat(root, { bigint: true });
  if (info.isDirectory()) return [root, String(info.dev), String(info.ino), String(info.birthtimeNs)];
}

export async function readSource(root, file) {
  try {
    const resolved = await realpath(path.join(root, file));
    const relative = path.relative(root, resolved);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
      return { problem: 'leads outside the project.' };
    }
    if (!(await stat(resolved)).isFile()) return { problem: 'is not a regular file.' };

    const bytes = await readFile(resolved);
    const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    if (/[\x00-\x08\x0e-\x1f\x7f]/u.test(source)) {
      return { problem: 'is not a UTF-8 text file.' };
    }
    const lines = source.split(/\r\n|\n|\r/u);
    // A final line ending terminates the preceding line. An empty file has no lines.
    if (lines.at(-1) === '') lines.pop();
    return { lines };
  } catch (error) {
    if (error.code === 'ERR_ENCODING_INVALID_ENCODED_DATA') {
      return { problem: 'is not a UTF-8 text file.' };
    }
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      return { problem: 'does not exist in the project.' };
    }
    return { problem: 'could not be read.' };
  }
}
