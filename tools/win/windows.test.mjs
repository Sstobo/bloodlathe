// Native Windows compatibility tests for Bloodlathe's cross-platform layer.
// node --test tools/win/windows.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { behind } from '../../stage/show.mjs';
import { findCodex, resolveCodexCommand } from '../art/chatgpt.mjs';
import { parseTurnArgs, runTurn } from '../turn.mjs';
import { buildToolEnv, exeName } from './env.mjs';

test('stage behind() serves humanoid.moves and blocks traversal with Windows slashes', () => {
  const moves = behind('/library/parts/humanoid/humanoid.moves');
  assert.ok(moves && moves.replaceAll('\\', '/').endsWith('library/parts/humanoid/humanoid.moves'));
  assert.equal(behind('/../../etc/passwd'), null);
  assert.equal(behind('/..\\..\\windows\\win.ini'), null);
  const idx = behind('/');
  assert.ok(idx && idx.replaceAll('\\', '/').endsWith('stage/index.html'));
});

test('chatgpt findCodex() on Windows skips extensionless POSIX wrapper and resolves npm codex.cmd', () => {
  if (process.platform !== 'win32') return;
  const dir = mkdtempSync(join(tmpdir(), 'codex-test-'));
  const oldPath = process.env.PATH;
  const oldBin = process.env.CODEX_BIN;
  const oldAppData = process.env.APPDATA;
  try {
    delete process.env.CODEX_BIN;
    delete process.env.APPDATA;
    writeFileSync(join(dir, 'codex'), '#!/bin/sh\necho posix\n');
    const jsPath = join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    mkdirSync(join(dir, 'node_modules', '@openai', 'codex', 'bin'), { recursive: true });
    writeFileSync(jsPath, '// stub\n');
    const cmdPath = join(dir, 'codex.cmd');
    writeFileSync(cmdPath, '@ECHO off\r\n"node" "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n');

    process.env.PATH = dir;
    assert.equal(findCodex(), cmdPath);
    const resolved = resolveCodexCommand(cmdPath, ['login', 'status']);
    assert.equal(resolved.cmd, process.execPath);
    assert.equal(resolved.shell, false);
    assert.equal(resolved.args[0].toLowerCase(), jsPath.toLowerCase());
    assert.deepEqual(resolved.args.slice(1), ['login', 'status']);
  } finally {
    process.env.PATH = oldPath;
    if (oldBin === undefined) delete process.env.CODEX_BIN;
    else process.env.CODEX_BIN = oldBin;
    if (oldAppData === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = oldAppData;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('turn.mjs parses flags, runs commands, and reports free after completion', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'turn-test-'));
  const oldTurnDir = process.env.BLOOD_TURN_DIR;
  try {
    process.env.BLOOD_TURN_DIR = dir;
    assert.throws(() => parseTurnArgs(['--minutes', 'abc', 'node']), /wants a number/);
    assert.throws(() => parseTurnArgs(['--alone', '--merge', 'node']), /leave out/);
    assert.equal(parseTurnArgs(['--small', 'node']).minutes, 10);

    const before = await runTurn([]);
    assert.equal(before.stdout.trim(), 'free');

    const run = await runTurn([process.execPath, '-e', 'console.log("hi-turn")'], { captureStdout: true });
    assert.equal(run.code, 0);
    assert.match(run.stdout, /hi-turn/);

    const after = await runTurn([]);
    assert.equal(after.stdout.trim(), 'free');
  } finally {
    if (oldTurnDir === undefined) delete process.env.BLOOD_TURN_DIR;
    else process.env.BLOOD_TURN_DIR = oldTurnDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('env.mjs appends .exe on Windows and sets git LF overrides when requested', () => {
  if (process.platform === 'win32') {
    assert.equal(exeName('out/spin'), 'out/spin.exe');
    assert.equal(exeName('out/spin.exe'), 'out/spin.exe');
  } else {
    assert.equal(exeName('out/spin'), 'out/spin');
  }
  const e = buildToolEnv({ gitLf: true });
  assert.equal(e.GIT_CONFIG_COUNT, '2');
  assert.equal(e.GIT_CONFIG_VALUE_0, 'false');
  assert.equal(e.GIT_CONFIG_VALUE_1, 'lf');
});

test('bloodlathe.mjs handles help, skeletons, and questions natively', () => {
  const help = spawnSync(process.execPath, ['bloodlathe.mjs', 'help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /setup/);

  const skel = spawnSync(process.execPath, ['bloodlathe.mjs', 'skeletons'], { encoding: 'utf8' });
  assert.equal(skel.status, 0);
  assert.match(skel.stdout, /wolf|human/i);

  const q = spawnSync(process.execPath, ['bloodlathe.mjs', 'questions'], { encoding: 'utf8' });
  assert.equal(q.status, 0);
  assert.equal(typeof JSON.parse(q.stdout), 'object');

  const qAnimal = spawnSync(process.execPath, ['bloodlathe.mjs', 'questions', 'animal'], { encoding: 'utf8' });
  assert.equal(qAnimal.status, 0);
  assert.equal(typeof JSON.parse(qAnimal.stdout), 'object');

  assert.ok(resolve('bloodlathe.mjs').length > 0);
});
