import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

// Chromium's debugging pipe uses NUL-terminated JSON in each direction. No
// server, debugging port or browser automation package is needed.
export async function chromiumPage(browserBin, profileDir, { manyFragments = false } = {}) {
  const env = { ...process.env };
  if (process.platform === 'win32' && env.CODE_DIAGRAM_TEST_ORIGINAL_USERPROFILE) {
    env.USERPROFILE = env.CODE_DIAGRAM_TEST_ORIGINAL_USERPROFILE;
  }
  const child = spawn(browserBin, [
    // The panel audit follows hundreds of in-file links in one second. Chrome
    // rate-limits those navigations at normal settings.
    ...(manyFragments ? ['--disable-ipc-flooding-protection'] : []),
    '--headless', '--remote-debugging-pipe', '--disable-background-networking',
    '--disable-component-update', '--disable-extensions', '--disable-sync', '--use-mock-keychain',
    '--no-first-run', '--no-default-browser-check', '--host-resolver-rules=MAP * ~NOTFOUND',
    '--user-data-dir=' + profileDir, 'about:blank',
  ], { env, stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let diagnostics = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-1500); });
  const pending = new Map();
  let nextId = 0;
  let partial = '';
  let closed = false;
  function stopped(error) {
    closed = true;
    for (const item of pending.values()) item.reject(error);
    pending.clear();
    // A browser helper may still hold the far end of stderr after Chrome
    // exits. Release our pipes so a completed test can finish immediately.
    for (const pipe of child.stdio) pipe?.destroy();
  }
  child.once('error', stopped);
  child.once('exit', () => stopped(new Error('Chromium exited. ' + diagnostics)));
  child.stdio[3].on('error', stopped);
  child.stdio[4].setEncoding('utf8').on('data', chunk => {
    const frames = (partial + chunk).split('\0');
    partial = frames.pop();
    for (const frame of frames) {
      if (!frame) continue;
      const reply = JSON.parse(frame);
      const item = pending.get(reply.id);
      if (!item) continue;
      pending.delete(reply.id);
      if (reply.error) item.reject(new Error(item.method + ': ' + reply.error.message));
      else item.resolve(reply.result);
    }
  });
  function command(method, params = {}, sessionId) {
    if (closed) return Promise.reject(new Error('Chromium is closed. ' + diagnostics));
    const id = ++nextId;
    let timeout;
    return new Promise((resolve, reject) => {
      timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Chromium timed out on ' + method + '. ' + diagnostics));
      }, 10000);
      pending.set(id, { method, resolve, reject });
      child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    }).finally(() => clearTimeout(timeout));
  }
  async function close() {
    if (closed) return;
    const exit = once(child, 'exit');
    const timeout = setTimeout(() => child.kill('SIGKILL'), 2000);
    try { await command('Browser.close').catch(() => {}); await exit; }
    finally { clearTimeout(timeout); }
  }
  try {
    const { targetId } = await command('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await command('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => command(method, params, sessionId);
    await send('Page.enable');
    await send('Page.bringToFront');
    await send('Network.enable');
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    async function read(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression, returnByValue: true, awaitPromise: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    }
    async function loaded(url) {
      for (let attempt = 0; attempt < 150; attempt++) {
        if (await read('location.href === ' + JSON.stringify(url) + ' && document.readyState === "complete"')) {
          await read('document.fonts.ready.then(() => true)');
          return;
        }
        await delay(20);
      }
      throw new Error('Did not finish opening ' + url);
    }
    async function navigate(url) {
      const reply = await send('Page.navigate', { url });
      if (reply.errorText) throw new Error(reply.errorText);
      await loaded(url);
    }
    async function key(keyName) {
      const code = { Tab: 9, Enter: 13, ArrowLeft: 37, ArrowRight: 39 }[keyName];
      if (!code) throw new Error('Unknown test key ' + keyName);
      const params = { key: keyName, code: keyName, windowsVirtualKeyCode: code };
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...params });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
    }
    return { send, read, navigate, loaded, key, close };
  } catch (error) {
    await close();
    throw error;
  }
}
