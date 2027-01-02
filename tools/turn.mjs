#!/usr/bin/env node
// Cross-platform Node.js replacement for Perl `tools/turn`.
// Independent builds, tests and renders run in parallel across worktrees.
//   node tools/turn.mjs COMMAND ...            run with the studio environment
//   node tools/turn.mjs --merge COMMAND ...    one merge at a time, alongside ordinary jobs
//   node tools/turn.mjs --alone COMMAND ...    exclusive timing
//   node tools/turn.mjs --minutes 60 COMMAND   override the 30 minute timeout (10 for --small)
//   node tools/turn.mjs                        list active and waiting commands
// --first and --now remain valid in existing scripts. Ordinary jobs have no queue.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { constants as osConstants, setPriority, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IS_WIN, REPO_ROOT, buildToolEnv } from './win/env.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e && e.code === 'EPERM';
  }
}

function getLockDir() {
  const dir = process.env.BLOOD_TURN_DIR || join(tmpdir(), 'blood-turn');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function cleanStaleAndList(dir) {
  const active = [];
  let entries = [];
  try { entries = readdirSync(dir); } catch { return active; }
  for (const file of entries.sort()) {
    if (!file.startsWith('job-')) continue;
    const full = join(dir, file);
    try {
      const text = readFileSync(full, 'utf8').trim();
      if (!text) { unlinkSync(full); continue; }
      const m = /^(\d+)\s+([\s\S]*)$/.exec(text);
      if (m) {
        const pid = Number(m[1]);
        if (!pidAlive(pid)) {
          try { unlinkSync(full); } catch { /* raced */ }
          continue;
        }
        active.push(m[2]);
      } else {
        active.push(text);
      }
    } catch { /* ignore disappearing file */ }
  }
  return active;
}

function tryAcquireFileLock(lockPath) {
  try {
    const fd = openSync(lockPath, 'wx');
    writeSync(fd, `${process.pid}\n`);
    closeSync(fd);
    return true;
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    try {
      const raw = readFileSync(lockPath, 'utf8').trim();
      const ownerPid = Number(raw);
      if (ownerPid && !pidAlive(ownerPid)) {
        try { unlinkSync(lockPath); } catch { /* raced */ }
      } else if (!ownerPid && Date.now() - statSync(lockPath).mtimeMs > 5000) {
        try { unlinkSync(lockPath); } catch { /* raced */ }
      }
    } catch { /* ignore disappearing lock */ }
    return false;
  }
}

async function acquireExclusiveLock(lockPath) {
  while (!tryAcquireFileLock(lockPath)) {
    await sleep(100);
  }
  return () => {
    try { unlinkSync(lockPath); } catch { /* already gone */ }
  };
}

function countLiveShared(dir) {
  let count = 0;
  let entries = [];
  try { entries = readdirSync(dir); } catch { return 0; }
  for (const file of entries) {
    if (!file.startsWith('shared-')) continue;
    const full = join(dir, file);
    try {
      const pid = Number(readFileSync(full, 'utf8').trim());
      if (!pidAlive(pid)) {
        try { unlinkSync(full); } catch { /* raced */ }
      } else {
        count++;
      }
    } catch { /* raced */ }
  }
  return count;
}

async function acquireJobLock(dir, alone) {
  const exclPath = join(dir, 'alone.lock');
  if (alone) {
    const gatePath = join(dir, 'jobs-gate.lock');
    const releaseGate = await acquireExclusiveLock(gatePath);
    try {
      while (countLiveShared(dir) > 0) await sleep(100);
      const releaseExcl = await acquireExclusiveLock(exclPath);
      return () => {
        releaseExcl();
        releaseGate();
      };
    } catch (e) {
      releaseGate();
      throw e;
    }
  } else {
    const gatePath = join(dir, 'jobs-gate.lock');
    let sharedPath = '';
    for (;;) {
      const releaseGate = await acquireExclusiveLock(gatePath);
      try {
        if (existsSync(exclPath)) {
          try {
            const owner = Number(readFileSync(exclPath, 'utf8').trim());
            if (owner && !pidAlive(owner)) unlinkSync(exclPath);
            else { releaseGate(); await sleep(100); continue; }
          } catch { /* raced */ }
        }
        sharedPath = join(dir, `shared-${process.pid}-${randomBytes(4).toString('hex')}`);
        writeFileSync(sharedPath, `${process.pid}\n`);
        releaseGate();
        return () => {
          try { unlinkSync(sharedPath); } catch { /* already gone */ }
        };
      } catch (e) {
        releaseGate();
        throw e;
      }
    }
  }
}

export function parseTurnArgs(argv) {
  let merge = false;
  let alone = false;
  let small = false;
  let minutes = 0;
  let i = 0;
  while (i < argv.length && /^--(merge|alone|small|first|now|minutes)$/.test(argv[i])) {
    const opt = argv[i++];
    if (opt === '--merge') merge = true;
    else if (opt === '--alone') alone = true;
    else if (opt === '--small') small = true;
    else if (opt === '--minutes') {
      const val = argv[i++] ?? '';
      if (!/^[1-9]\d*$/.test(val)) {
        const err = new Error('--minutes wants a number');
        err.exitCode = 1;
        throw err;
      }
      minutes = Number(val);
    }
  }
  if (alone && (merge || small)) {
    const err = new Error('leave out --merge and --small for an exclusive timing');
    err.exitCode = 1;
    throw err;
  }
  minutes = minutes || (small ? 10 : 30);
  return { merge, alone, small, minutes, cmdArgs: argv.slice(i) };
}

function writeJobStatus(jobPath, status, desc) {
  try {
    writeFileSync(jobPath, `${process.pid} ${status} ${desc.slice(0, 160)}\n`, 'utf8');
  } catch { /* ignore */ }
}

/**
 * Run a command with Bloodlathe's turn lock, lower CPU priority, and timeout.
 * Returns `{ code, stdout, stderr }`.
 */
export async function runTurn(rawArgs, opts = {}) {
  const { merge, alone, small, minutes, cmdArgs } = parseTurnArgs(rawArgs);
  const dir = getLockDir();

  if (cmdArgs.length === 0) {
    const active = cleanStaleAndList(dir);
    return { code: 0, stdout: active.length ? active.join('\n') + '\n' : 'free\n', stderr: '' };
  }

  const [cmd, ...args] = cmdArgs;
  const cwd = opts.cwd || process.cwd();
  const stdoutOpt = opts.stdout ?? 'inherit';
  const stderrOpt = opts.stderr ?? 'inherit';
  const logFile = opts.logFile ?? null;
  const captureStdout = Boolean(opts.captureStdout);
  const captureStderr = Boolean(opts.captureStderr);

  const runDirect = async (place) => {
    const { runCmd } = await import('./win/env.mjs');
    const envExtra = place ? { BLOOD_TURN: place } : {};
    const priority = (!merge && place)
      ? (small ? osConstants.priority.PRIORITY_LOW : osConstants.priority.PRIORITY_BELOW_NORMAL)
      : null;

    // For priority adjustment we spawn directly here if needed; otherwise delegate to runCmd.
    if (priority === null) {
      return runCmd(cmd, args, {
        cwd,
        env: { ...opts.env, ...envExtra },
        stdout: stdoutOpt,
        stderr: stderrOpt,
        logFile,
        captureStdout,
        captureStderr,
        timeoutMs: minutes * 60_000,
      });
    }

    const { createWriteStream, mkdirSync: mkd } = await import('node:fs');
    const { dirname } = await import('node:path');
    const stdoutIsFile = typeof stdoutOpt === 'string' && !['inherit', 'pipe', 'ignore'].includes(stdoutOpt);
    const stderrIsStdout = stderrOpt === 'stdout';
    const stderrIsFile = !stderrIsStdout && typeof stderrOpt === 'string' && !['inherit', 'pipe', 'ignore'].includes(stderrOpt);
    const pipeOut = captureStdout || stdoutIsFile || Boolean(logFile) || stdoutOpt === 'pipe' || (stderrIsStdout && Boolean(logFile));
    const pipeErr = captureStderr || stderrIsFile || stderrIsStdout || Boolean(logFile) || stderrOpt === 'pipe';

    const outStream = stdoutIsFile ? (mkd(dirname(stdoutOpt), { recursive: true }), createWriteStream(stdoutOpt, { flags: opts.appendStdout ? 'a' : 'w' })) : null;
    const errStream = stderrIsFile ? (mkd(dirname(stderrOpt), { recursive: true }), createWriteStream(stderrOpt, { flags: opts.appendStderr ? 'a' : 'w' })) : null;
    const logStream = logFile ? (mkd(dirname(logFile), { recursive: true }), createWriteStream(logFile, { flags: 'a' })) : null;
    const outChunks = captureStdout ? [] : null;
    const errChunks = captureStderr ? [] : null;

    return new Promise((res) => {
      const child = spawn(cmd, args, {
        cwd,
        env: buildToolEnv({ extra: { ...opts.env, ...envExtra } }),
        stdio: ['ignore', pipeOut ? 'pipe' : stdoutOpt, pipeErr ? 'pipe' : stderrOpt],
        windowsHide: true,
      });
      if (child.pid) {
        try { setPriority(child.pid, priority); } catch { /* ignore unsupported priority */ }
      }
      const timer = setTimeout(() => {
        try {
          if (IS_WIN && child.pid) {
            spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
          } else {
            child.kill('SIGTERM');
          }
        } catch { /* ignore */ }
      }, minutes * 60_000);

      let done = false;
      const finish = (code, errMsg = '') => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const closes = [];
        for (const s of [outStream, errStream, logStream]) {
          if (s) closes.push(new Promise((ok) => s.end(ok)));
        }
        Promise.all(closes).then(() => res({
          code: code ?? 1,
          stdout: outChunks ? Buffer.concat(outChunks).toString('utf8') : '',
          stderr: errChunks ? Buffer.concat(errChunks).toString('utf8') : errMsg,
        }));
      };

      if (child.stdout) {
        child.stdout.on('data', (chunk) => {
          if (outChunks) outChunks.push(chunk);
          if (outStream) outStream.write(chunk);
          else if (!captureStdout && stdoutOpt === 'inherit') process.stdout.write(chunk);
          if (logStream) logStream.write(chunk);
        });
      }
      if (child.stderr) {
        child.stderr.on('data', (chunk) => {
          if (errChunks) errChunks.push(chunk);
          if (stderrIsStdout) {
            if (outStream) outStream.write(chunk);
            else if (!captureStdout && stdoutOpt === 'inherit') process.stdout.write(chunk);
          } else if (errStream) errStream.write(chunk);
          else if (!captureStderr && stderrOpt === 'inherit') process.stderr.write(chunk);
          if (logStream) logStream.write(chunk);
        });
      }
      child.on('error', (err) => {
        const msg = `${cmd}: ${err.message}\n`;
        if (stderrOpt === 'inherit') process.stderr.write(msg);
        if (logStream) logStream.write(msg);
        finish(1, err.message);
      });
      child.on('close', (code) => finish(code ?? 1));
    });
  };

  if (process.env.BLOOD_TURN) {
    return runDirect('');
  }

  cleanStaleAndList(dir);
  const jobPath = join(dir, `job-${process.pid}-${randomBytes(4).toString('hex')}`);
  const desc = `${cwd}: ${cmdArgs.join(' ')}`.replace(/\s+/g, ' ');
  let releaseJob = () => {};
  let releaseMerge = () => {};
  const cleanup = () => {
    releaseMerge();
    releaseMerge = () => {};
    releaseJob();
    releaseJob = () => {};
    try { unlinkSync(jobPath); } catch { /* already gone */ }
  };

  const onSig = () => {
    cleanup();
    process.exit(130);
  };
  process.once('SIGINT', onSig);
  process.once('SIGTERM', onSig);

  try {
    writeJobStatus(jobPath, 'waits:', desc);
    releaseJob = await acquireJobLock(dir, alone);
    if (merge) releaseMerge = await acquireExclusiveLock(join(dir, 'merge.lock'));
    const place = alone ? 'alone' : merge ? 'merge' : 'build';
    writeJobStatus(jobPath, `${place}:`, desc);
    return await runDirect(place);
  } finally {
    process.removeListener('SIGINT', onSig);
    process.removeListener('SIGTERM', onSig);
    cleanup();
  }
}

const isMain = process.argv[1] && (IS_WIN
  ? resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()
  : resolve(process.argv[1]) === fileURLToPath(import.meta.url));

if (isMain) {
  try {
    const res = await runTurn(process.argv.slice(2), { cwd: process.cwd() });
    if (res.stdout) process.stdout.write(res.stdout);
    process.exit(res.code);
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    process.exit(e.exitCode || 1);
  }
}
