// Shared environment, filesystem, and subprocess helpers for Bloodlathe's native Windows CLI and pipeline.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const IS_WIN = process.platform === 'win32';

/** Append `.exe` on Windows when not already present. */
export function exeName(base) {
  if (!IS_WIN) return base;
  return base.toLowerCase().endsWith('.exe') ? base : `${base}.exe`;
}

/** Convert backslashes to forward slashes for consistent logging and Blood tool args. */
export function toPosix(p) {
  return String(p).replaceAll('\\', '/');
}

function existingDirs(list) {
  return list.filter((d) => d && existsSync(d));
}

function llvmSearchDirs() {
  const dirs = [];
  if (IS_WIN) {
    if (process.env.LOCALAPPDATA) dirs.push(join(process.env.LOCALAPPDATA, 'Programs', 'Blood-LLVM', 'bin'));
    const profile = process.env.USERPROFILE || homedir();
    if (profile) dirs.push(join(profile, 'scoop', 'apps', 'llvm', 'current', 'bin'));
    dirs.push('C:\\Program Files\\LLVM\\bin');
    const archSub = (process.env.PROCESSOR_ARCHITECTURE === 'ARM64' || process.env.PROCESSOR_ARCHITEW6432 === 'ARM64') ? 'ARM64' : 'x64';
    for (const ver of ['18', '2026', '2022']) {
      for (const ed of ['BuildTools', 'Community', 'Professional', 'Enterprise', 'Insiders']) {
        dirs.push(`C:\\Program Files\\Microsoft Visual Studio\\${ver}\\${ed}\\VC\\Tools\\Llvm\\${archSub}\\bin`);
        dirs.push(`C:\\Program Files (x86)\\Microsoft Visual Studio\\${ver}\\${ed}\\VC\\Tools\\Llvm\\${archSub}\\bin`);
      }
    }
    dirs.push('C:\\Program Files (x86)\\LLVM\\bin');
  }
  return dirs;
}

/**
 * Build an environment object with Blood and LLVM bins prepended to PATH.
 * Pass `{ gitLf: true }` when invoking `blood pkg fetch` so system core.autocrlf=true
 * cannot corrupt LF-pinned blake3 hashes.
 */
export function buildToolEnv({ extra = {}, gitLf = false } = {}) {
  const env = { ...process.env, ...extra };
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
  const curPath = env[pathKey] || '';
  const prepend = [];

  if (IS_WIN) {
    if (env.LOCALAPPDATA) prepend.push(join(env.LOCALAPPDATA, 'Programs', 'Blood', 'bin'));
    const home = env.USERPROFILE || env.HOME || homedir();
    if (home) prepend.push(join(home, '.blood', 'bin'));
    if (env.BLOOD_CC && existsSync(env.BLOOD_CC)) prepend.push(dirname(env.BLOOD_CC));
    prepend.push(...llvmSearchDirs());
  } else {
    const home = env.HOME || homedir();
    if (home) prepend.push(join(home, '.blood', 'bin'));
  }

  const validPrepend = existingDirs(prepend);
  const existingSet = new Set(curPath.split(delimiter).filter(Boolean).map((p) => (IS_WIN ? p.toLowerCase() : p)));
  const additions = [];
  const addedSet = new Set();
  for (const dir of validPrepend) {
    const key = IS_WIN ? dir.toLowerCase() : dir;
    if (!existingSet.has(key) && !addedSet.has(key)) {
      additions.push(dir);
      addedSet.add(key);
    }
  }
  if (additions.length) env[pathKey] = [...additions, curPath].filter(Boolean).join(delimiter);

  if (IS_WIN && env.LOCALAPPDATA) {
    const portableLlvmBin = join(env.LOCALAPPDATA, 'Programs', 'Blood-LLVM', 'bin');
    const clang = join(portableLlvmBin, 'clang.exe');
    const llvmDll = join(portableLlvmBin, 'LLVM-C.dll');
    if (!env.BLOOD_CC && existsSync(clang)) env.BLOOD_CC = clang;
    if (!env.BLOOD_LLVM_DLL && existsSync(llvmDll)) env.BLOOD_LLVM_DLL = llvmDll;
  }

  if (gitLf) {
    env.GIT_CONFIG_COUNT = '2';
    env.GIT_CONFIG_KEY_0 = 'core.autocrlf';
    env.GIT_CONFIG_VALUE_0 = 'false';
    env.GIT_CONFIG_KEY_1 = 'core.eol';
    env.GIT_CONFIG_VALUE_1 = 'lf';
  }
  return env;
}

/** Locate `blood` / `blood.exe` on PATH or standard install directories. */
export function findBloodBin() {
  const env = buildToolEnv();
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
  const name = IS_WIN ? 'blood.exe' : 'blood';
  for (const dir of (env[pathKey] || '').split(delimiter).filter(Boolean)) {
    const cand = join(dir, name);
    if (existsSync(cand)) return cand;
  }
  return null;
}

/** Return true if a directory tree contains any `.blood` file newer than `mtimeMs`. */
export function hasNewerBloodFile(dirs, mtimeMs) {
  for (const rawDir of dirs) {
    const dir = resolve(REPO_ROOT, rawDir);
    if (!existsSync(dir)) continue;
    let st;
    try { st = statSync(dir); } catch { continue; }
    if (st.isFile()) {
      if (dir.endsWith('.blood') && st.mtimeMs > mtimeMs) return true;
      continue;
    }
    const stack = [dir];
    while (stack.length) {
      const cur = stack.pop();
      let entries;
      try { entries = readdirSync(cur, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        const full = join(cur, e.name);
        if (e.isDirectory()) {
          if (e.name !== 'out' && e.name !== 'target' && e.name !== '.git') stack.push(full);
        } else if (e.name.endsWith('.blood')) {
          try {
            if (statSync(full).mtimeMs > mtimeMs) return true;
          } catch { /* ignore disappearing file */ }
        }
      }
    }
  }
  return false;
}

/** Return true if `a` exists and is strictly newer than `b` (or `b` does not exist). */
export function isNewer(a, b) {
  if (!existsSync(a)) return false;
  if (!existsSync(b)) return true;
  try { return statSync(a).mtimeMs > statSync(b).mtimeMs; } catch { return false; }
}

/** Return true if the `.glb` file contains `"skins"`. */
export function fileHasSkins(glbPath) {
  try {
    return readFileSync(glbPath).includes('"skins"');
  } catch {
    return false;
  }
}

/** Return SHA-256 hex digest of a file (replacement for `cksum`). */
export function fileChecksum(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

/** Read and parse a JSON file, returning `fallback` if missing or invalid. */
export function readJson(filePath, fallback = null) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Return true if two files have identical bytes (replacement for `cmp -s`). */
export function filesEqual(a, b) {
  try {
    const sa = statSync(a);
    const sb = statSync(b);
    if (sa.size !== sb.size) return false;
    return readFileSync(a).equals(readFileSync(b));
  } catch {
    return false;
  }
}

/** Ensure a directory exists. */
export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
}

/** Remove a file if it exists without throwing. */
export function removeFile(filePath) {
  try { unlinkSync(filePath); } catch { /* ignore */ }
}

/** Write UTF-8 text (creating parent dir). */
export function writeText(filePath, text) {
  ensureDir(dirname(filePath));
  writeFileSync(filePath, text, 'utf8');
}

/** Format an error tail (last N lines of a file) to stderr. */
export function printTail(filePath, lines = 5, stream = process.stderr) {
  try {
    const content = readFileSync(filePath, 'utf8').trimEnd();
    if (!content) return;
    const all = content.split(/\r?\n/);
    stream.write(all.slice(-lines).join('\n') + '\n');
  } catch { /* ignore */ }
}

/**
 * Spawn a child process cleanly with Blood/LLVM env.
 * Options:
 *   - cwd: working directory (defaults to REPO_ROOT)
 *   - env: extra env vars merged into buildToolEnv()
 *   - gitLf: enable LF git overrides
 *   - stdout: 'inherit' | 'pipe' | 'ignore' | path (string)
 *   - stderr: 'inherit' | 'pipe' | 'ignore' | path | 'stdout'
 *   - appendStdout / appendStderr: boolean
 *   - captureStdout / captureStderr: boolean (returns text in result)
 *   - logFile: path to tee stdout+stderr into (append)
 *   - onStdout / onStderr: callbacks receiving Buffer chunks
 *   - signal / timeoutMs: optional abort/timeout
 */
export function runCmd(cmd, args = [], opts = {}) {
  return new Promise((res) => {
    const {
      cwd = REPO_ROOT,
      env: extraEnv = {},
      gitLf = false,
      stdout = 'inherit',
      stderr = 'inherit',
      appendStdout = false,
      appendStderr = false,
      captureStdout = false,
      captureStderr = false,
      logFile = null,
      timeoutMs = 0,
    } = opts;

    const stdoutIsFile = typeof stdout === 'string' && !['inherit', 'pipe', 'ignore'].includes(stdout);
    const stderrIsStdout = stderr === 'stdout';
    const stderrIsFile = !stderrIsStdout && typeof stderr === 'string' && !['inherit', 'pipe', 'ignore'].includes(stderr);

    const pipeOut = captureStdout || stdoutIsFile || Boolean(logFile) || stdout === 'pipe' || (stderrIsStdout && Boolean(logFile));
    const pipeErr = captureStderr || stderrIsFile || stderrIsStdout || Boolean(logFile) || stderr === 'pipe';

    const stdio = [
      'ignore',
      pipeOut ? 'pipe' : stdout,
      pipeErr ? 'pipe' : stderr,
    ];

    const outStream = stdoutIsFile ? (ensureDir(dirname(stdout)), createWriteStream(stdout, { flags: appendStdout ? 'a' : 'w' })) : null;
    const errStream = stderrIsFile ? (ensureDir(dirname(stderr)), createWriteStream(stderr, { flags: appendStderr ? 'a' : 'w' })) : null;
    const logStream = logFile ? (ensureDir(dirname(logFile)), createWriteStream(logFile, { flags: 'a' })) : null;

    const outChunks = captureStdout ? [] : null;
    const errChunks = captureStderr ? [] : null;

    let resolved = false;
    let timer = null;

    const finish = (code, errMsg = '') => {
      if (resolved) return;
      resolved = true;
      if (timer) clearTimeout(timer);
      const closePromises = [];
      for (const s of [outStream, errStream, logStream]) {
        if (s) closePromises.push(new Promise((done) => { s.end(done); }));
      }
      Promise.all(closePromises).then(() => {
        const result = {
          code: code ?? 1,
          stdout: outChunks ? Buffer.concat(outChunks).toString('utf8') : '',
          stderr: errChunks ? Buffer.concat(errChunks).toString('utf8') : errMsg,
        };
        res(result);
      });
    };

    const childEnv = buildToolEnv({ extra: extraEnv, gitLf });
    const child = spawn(cmd, args, {
      cwd,
      env: childEnv,
      stdio,
      windowsHide: true,
    });

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        try {
          if (IS_WIN && child.pid) {
            spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
          } else {
            child.kill('SIGTERM');
          }
        } catch { /* ignore */ }
      }, timeoutMs);
    }

    if (child.stdout) {
      child.stdout.on('data', (chunk) => {
        if (outChunks) outChunks.push(chunk);
        if (outStream) outStream.write(chunk);
        else if (!captureStdout && stdout === 'inherit') process.stdout.write(chunk);
        if (logStream) logStream.write(chunk);
      });
    }

    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        if (errChunks) errChunks.push(chunk);
        if (stderrIsStdout) {
          if (outStream) outStream.write(chunk);
          else if (!captureStdout && stdout === 'inherit') process.stdout.write(chunk);
        } else if (errStream) {
          errStream.write(chunk);
        } else if (!captureStderr && stderr === 'inherit') {
          process.stderr.write(chunk);
        }
        if (logStream) logStream.write(chunk);
      });
    }

    child.on('error', (err) => {
      if (stderr === 'inherit' && !pipeErr) process.stderr.write(`${cmd}: ${err.message}\n`);
      else if (stderrIsStdout && outStream) outStream.write(`${cmd}: ${err.message}\n`);
      else if (errStream) errStream.write(`${cmd}: ${err.message}\n`);
      else if (stderr === 'inherit') process.stderr.write(`${cmd}: ${err.message}\n`);
      if (logStream) logStream.write(`${cmd}: ${err.message}\n`);
      finish(1, err.message);
    });

    child.on('close', (code) => {
      finish(code ?? 1);
    });
  });
}

/** Print lines to both stdout and optional logFile (for `logged()` steps). */
export function emit(text, logFile = null, toStderr = false) {
  const line = text.endsWith('\n') ? text : `${text}\n`;
  if (toStderr) process.stderr.write(line);
  else process.stdout.write(line);
  if (logFile) {
    ensureDir(dirname(logFile));
    try { writeFileSync(logFile, line, { flag: 'a' }); } catch { /* ignore */ }
  }
}

/** Build a Blood package via `tools/turn.mjs` if its binary is missing or older than sources. */
export async function ensureBuilt(outBase, pkgDir, watchDirs, opts = {}) {
  const outExe = exeName(outBase);
  const fullExe = resolve(REPO_ROOT, outExe);
  let needBuild = !existsSync(fullExe);
  if (!needBuild) {
    const binMtime = statSync(fullExe).mtimeMs;
    needBuild = hasNewerBloodFile(watchDirs, binMtime);
  }
  if (!needBuild) return;
  const { runTurn } = await import('../turn.mjs');
  const blood = findBloodBin() || (IS_WIN ? 'blood.exe' : 'blood');
  const res = await runTurn([blood, 'build', pkgDir, '-o', outExe], {
    cwd: REPO_ROOT,
    stdout: opts.stdout ?? 'inherit',
    stderr: opts.stderr ?? 'inherit',
    logFile: opts.logFile ?? null,
  });
  if (res.code !== 0) {
    const err = new Error(`blood build ${pkgDir} -o ${outExe} failed with exit code ${res.code}`);
    err.exitCode = res.code;
    throw err;
  }
}
