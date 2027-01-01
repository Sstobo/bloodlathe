// Native cross-platform Node.js port of Bloodlathe's studio/bloodlathe/*.sh pipeline scripts.
// Preserves upstream shell scripts untouched for macOS/Linux while giving Windows a zero-dependency native runtime.
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { runTurn } from '../turn.mjs';
import {
  REPO_ROOT,
  emit,
  ensureBuilt,
  ensureDir,
  exeName,
  fileChecksum,
  fileHasSkins,
  isNewer,
  printTail,
  readJson,
  removeFile,
  runCmd,
  writeText,
} from './env.mjs';

const SCRIPTS = 'studio/bloodlathe/skill/scripts';
const STEPS_MJS = `${SCRIPTS}/steps.mjs`;
const SHAPE_MJS = `${SCRIPTS}/shape.mjs`;
const CLOSE_MJS = `${SCRIPTS}/close.mjs`;
const SHEETS_MJS = `${SCRIPTS}/sheets.mjs`;
const SKELETONS_MJS = `${SCRIPTS}/skeletons.mjs`;
const BRIEF_MJS = `${SCRIPTS}/brief.mjs`;
const BODIES_MJS = `${SCRIPTS}/bodies.mjs`;

const toolExe = (name) => exeName(`out/${name}`);
const absTool = (name) => resolve(REPO_ROOT, toolExe(name));
const logOpt = (ctx) => (ctx && ctx.logFile ? ctx.logFile : null);
const outEmit = (text, ctx, toStderr = false) => emit(text, logOpt(ctx), toStderr);

function cpFile(src, dst) {
  ensureDir(resolve(dst, '..'));
  copyFileSync(src, dst);
}

function mvFile(src, dst) {
  ensureDir(resolve(dst, '..'));
  try {
    renameSync(src, dst);
  } catch {
    copyFileSync(src, dst);
    removeFile(src);
  }
}

function readTextSafe(filePath) {
  try { return readFileSync(filePath, 'utf8'); } catch { return ''; }
}

function appendText(filePath, text) {
  ensureDir(resolve(filePath, '..'));
  appendFileSync(filePath, text, 'utf8');
}

function hasCloseDrawings(me) {
  const dir = join(me, 'close');
  if (!existsSync(dir)) return false;
  try {
    return readdirSync(dir).some((f) => f.endsWith('.png') && !f.endsWith('-photo.png'));
  } catch {
    return false;
  }
}

function tailStr(filePath, lines = 5) {
  const txt = readTextSafe(filePath).trimEnd();
  if (!txt) return '';
  return txt.split(/\r?\n/).slice(-lines).join('\n');
}

function emitTail(filePath, lines, ctx, toStderr = false) {
  const s = tailStr(filePath, lines);
  if (s) outEmit(s, ctx, toStderr);
}

function emitFile(filePath, ctx, toStderr = false) {
  const s = readTextSafe(filePath);
  if (s) outEmit(s, ctx, toStderr);
}

async function stepsAt(name, step, ctx) {
  await runCmd(process.execPath, [STEPS_MJS, 'at', name, step], {
    stdout: 'inherit', stderr: 'inherit', logFile: logOpt(ctx),
  }).catch(() => {});
}

async function stepsBuilt(name, step, fromSec, folder, ctx) {
  await runCmd(process.execPath, [STEPS_MJS, 'built', name, step, String(fromSec), folder], {
    stdout: 'inherit', stderr: 'inherit', logFile: logOpt(ctx),
  }).catch(() => {});
}

async function stepsSay(name, msg) {
  await runCmd(process.execPath, [STEPS_MJS, 'say', name, msg], {
    stdout: 'inherit', stderr: 'inherit',
  }).catch(() => {});
}

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function recordTime(oDir, step, fromSec, ctx) {
  const line = `${step} ${nowSec() - fromSec} s`;
  outEmit(line, ctx);
  appendText(join(oDir, 'times.txt'), line + '\n');
}

function findCreatureOutDir(name, dirs) {
  let found = '';
  for (const d of dirs) {
    if (existsSync(join('out', d, name, `${name}.glb`))) found = join('out', d, name).replaceAll('\\', '/');
  }
  return found;
}

function parseEyesCare(reportText, fmtFn) {
  const parts = [];
  for (const line of reportText.split(/\r?\n/)) {
    if (!line.includes(' eyes; ')) continue;
    for (const seg of line.split(';')) {
      const m = seg.trim().split(/\s+/);
      const mmIdx = m.indexOf('mm');
      if (mmIdx >= 1 && m[mmIdx + 1] === 'at' && m.length >= mmIdx + 5) {
        const size = Number(m[mmIdx - 1]);
        const x = Number(m[mmIdx + 2]);
        const y = Number(m[mmIdx + 3]);
        const z = Number(m[mmIdx + 4]);
        if ([size, x, y, z].every((n) => Number.isFinite(n))) {
          parts.push(fmtFn(size, x, y, z));
        }
      }
    }
  }
  return parts;
}

function parseJoints(jointsText) {
  const map = new Map();
  for (const line of jointsText.split(/\r?\n/)) {
    const f = line.trim().split(/\s+/);
    if (f.length >= 4) {
      map.set(f[0], [Number(f[1]), Number(f[2]), Number(f[3])]);
    }
  }
  return map;
}

function reportHasEyes(reportPath) {
  return /^[1-9]\d* eyes; /m.test(readTextSafe(reportPath));
}

function checkSpinSideFit(reportPath, ctx) {
  let bad = false;
  let cur = '';
  for (const line of readTextSafe(reportPath).split(/\r?\n/)) {
    const mDraw = /^(head|hand|foot)(-right)?: drawn/.exec(line);
    if (mDraw) cur = mDraw[1] + (mDraw[2] || '');
    const mLeave = /^The drawings leave.*angles, ([0-9.]+)/.exec(line);
    if (mLeave && cur && Number(mLeave[1]) > 7) {
      outEmit(`${cur}: its sides don't fit one shape, ${mLeave[1]} % left over, at most 7   NOT GOOD: drawn again it would come out better`, ctx);
      bad = true;
    }
  }
  return bad;
}

function splitWords(str) {
  return String(str || '').trim().split(/\s+/).filter(Boolean);
}

// ---------------------------------------------------------------------------
// sharp.sh
// ---------------------------------------------------------------------------
export async function runSharp(name, mode = 'all', extra = '', ctx = {}) {
  const me = `studio/creatures/${name}`;
  const kindRes = await runCmd(process.execPath, [CLOSE_MJS, me, '--kind'], { captureStdout: true, stderr: 'inherit', logFile: logOpt(ctx) });
  const kind = kindRes.stdout.trim();
  let o = '';
  let how = '';
  if (kind === 'person') { o = `out/figure/${name}`; how = ''; }
  else if (kind === 'whole') { o = `out/figure/${name}`; how = 'whole'; }
  else if (kind === 'beast') { o = `out/beast/${name}/trunk`; how = 'beast'; }
  else if (kind === 'animal') { o = `out/beast/${name}/body`; how = 'beast'; }
  else {
    outEmit('Each piece of such a body has a sheet of its own already. Nothing to do', ctx);
    return 0;
  }

  if (!existsSync(`${o}/body.glb`)) {
    outEmit('Build it first', ctx, true);
    return 1;
  }

  await ensureBuilt('out/close', 'studio/bloodlathe/close', [
    'studio/bloodlathe/close', 'studio/bloodlathe/spin', 'studio/bloodlathe/shapes', 'engine/model',
  ], { logFile: logOpt(ctx) });

  if (!existsSync(`${o}/body-drawn.glb`)) cpFile(`${o}/body.glb`, `${o}/body-drawn.glb`);

  if (mode === 'photo' || mode === 'all') {
    ensureDir(`${me}/close`);
    const r = await runTurn([absTool('close'), 'photo', `${o}/body-drawn.glb`, `${me}/close`, ...splitWords(how)], { logFile: logOpt(ctx) });
    if (r.code !== 0) return r.code;
    if (mode === 'photo') return 0;
    const c = await runCmd(process.execPath, [CLOSE_MJS, me], { logFile: logOpt(ctx) });
    return c.code;
  }
  if (mode === 'closer') {
    if (kind !== 'person') {
      outEmit('Only a person has close-ups', ctx);
      return 0;
    }
    const args = ['closer', `${o}/body-drawn.glb`, `${me}/close`];
    if (extra) args.push('anyway');
    const r = await runTurn([absTool('close'), ...args], { stderr: `${o}/closer.txt`, stdout: 'inherit', logFile: logOpt(ctx) });
    emitFile(`${o}/closer.txt`, ctx, true);
    return r.code;
  }
  if (mode === 'lay') {
    const layHow = kind === 'whole' ? 'whole fine=2' : how;
    const r = await runTurn([absTool('close'), 'lay', `${o}/body-drawn.glb`, `${me}/close`, `${o}/body.glb`, ...splitWords(layHow)], { logFile: logOpt(ctx) });
    return r.code;
  }
  outEmit('photo, closer, lay, or nothing', ctx, true);
  return 1;
}

// ---------------------------------------------------------------------------
// materials.sh
// ---------------------------------------------------------------------------
export async function runMaterials(name, mode = '', ctx = {}) {
  const me = `studio/creatures/${name}`;
  const o = findCreatureOutDir(name, ['figure', 'beast']);
  if (!o) {
    outEmit(`There is no model of ${name} with bones yet`, ctx, true);
    return 1;
  }

  for (const n of [name, `${name}-full`]) {
    const glb = `${o}/${n}.glb`;
    const plain = `${o}/${n}-plain.glb`;
    const sum = `${o}/${n}-plain.sum`;
    if (!existsSync(glb)) {
      removeFile(plain);
      removeFile(sum);
      continue;
    }
    const isOurs = existsSync(plain) && existsSync(sum) && fileChecksum(glb) === readTextSafe(sum).trim();
    if (isOurs) mvFile(plain, glb);
    removeFile(plain);
    removeFile(sum);
  }
  if (mode === 'off') return 0;

  await ensureBuilt('out/stuff', 'studio/bloodlathe/stuff', [
    'studio/bloodlathe/stuff', 'studio/bloodlathe/light', 'studio/bloodlathe/shapes', 'engine/model',
  ], { logFile: logOpt(ctx) });

  const told = existsSync(`${me}/materials.json`) ? `${me}/materials.json` : '-';
  const b = readJson(`${me}/brief.json`, {}) || {};
  const bareArms = typeof b.arms === 'string' && !/^own|\bskin\b|metal=/.test(b.arms);
  const bareFeet = typeof b.feet === 'string' ? b.feet !== 'own' : b.sheets?.feet === 'bare' && !/^own/.test(b.arms ?? 'own');
  const bare = [bareArms && 'arms', bareFeet && 'feet'].filter(Boolean).join(',');

  let good = 0;
  for (const n of [name, `${name}-full`]) {
    const glb = `${o}/${n}.glb`;
    if (!existsSync(glb)) continue;
    let see = '';
    if (n === name) {
      removeFile(`${o}/materials-seen.png`);
      if (told !== '-') see = `${o}/materials-seen.png`;
    }
    const plain = `${o}/${n}-plain.glb`;
    const nextGlb = `${o}/${n}-new.glb`;
    const txt = `${o}/${n}.txt`;
    cpFile(glb, plain);
    const args = [told, plain, nextGlb];
    if (see) args.push(see);
    if (bare) args.push(`bare=${bare}`);
    const r = await runCmd(absTool('stuff'), args, { stdout: txt, stderr: 'stdout' });
    if (r.code !== 0 && r.code !== 2) {
      emitFile(txt, ctx);
      removeFile(nextGlb);
      removeFile(plain);
      removeFile(txt);
      return 1;
    }
    mvFile(nextGlb, glb);
    writeText(`${o}/${n}-plain.sum`, fileChecksum(glb) + '\n');
    if (n === name) {
      mvFile(txt, `${o}/materials.txt`);
      good = r.code;
    } else {
      removeFile(txt);
    }
  }
  emitFile(`${o}/materials.txt`, ctx);
  return good;
}

// ---------------------------------------------------------------------------
// explode.sh
// ---------------------------------------------------------------------------
export async function runExplode(name, extraArgs = [], ctx = {}) {
  const o = findCreatureOutDir(name, ['figure', 'beast']);
  if (!o) {
    outEmit(`There is no model of ${name} with bones yet`, ctx, true);
    return 1;
  }
  await stepsAt(name, 'explode', ctx);
  const piecesFile = `${o}/${name}-pieces.glb`;
  removeFile(piecesFile);
  if (!fileHasSkins(`${o}/${name}.glb`)) {
    outEmit("It has no bones, so it can't be cut into pieces", ctx, true);
    return 1;
  }
  await ensureBuilt('out/explode', 'studio/bloodlathe/explode', [
    'studio/bloodlathe/explode', 'testing/sprites/thin', 'engine/model',
  ], { logFile: logOpt(ctx) });

  const me = `studio/creatures/${name}`;
  const b = readJson(`${me}/brief.json`, {}) || {};
  const ch = readJson(`${me}/character.json`, {}) || {};
  const kilos = Number(ch.kilos ?? b.kilos) || 0;
  const desc = [b.identity, b.line, b.sheets?.who].filter((x) => typeof x === 'string').join(' ');
  const machine = b.machine || /\b(robots?|robotic|mechs?|mechanical|machines?|androids?|automatons?|drones?)\b/i.test(desc);
  const defaults = [];
  if (kilos) defaults.push(`kilos=${kilos}`);
  defaults.push(`inside=${b.inside ?? (machine ? 'steel' : 'flesh')}`);

  const r = await runCmd(absTool('explode'), [`${o}/${name}.glb`, piecesFile, ...defaults, ...extraArgs], {
    stdout: 'inherit', stderr: 'inherit', logFile: logOpt(ctx),
  });
  if (!existsSync(piecesFile)) return 1;
  outEmit(`Its pieces: ${piecesFile}`, ctx);
  return r.code;
}

// ---------------------------------------------------------------------------
// wings.sh
// ---------------------------------------------------------------------------
export async function runWings(name, words = [], ctx = {}) {
  const me = `studio/creatures/${name}`;
  let o = `out/figure/${name}`;
  if (!existsSync(`${o}/${name}.glb`)) o = `out/beast/${name}`;
  if (!existsSync(`${me}/brief.json`) || !existsSync(`${o}/${name}.glb`)) {
    outEmit(`there is no finished ${name} yet: build it first`, ctx, true);
    return 1;
  }
  if (words.length > 0) {
    const f = `${me}/brief.json`;
    const b = readJson(f, {});
    const kind = words.find((w) => /^(bat|feathers|none)$/.test(w)) ?? String(b.wings ?? 'bat').split(' ')[0];
    const bad = words.find((w) => !/^(bat|feathers|none|(size|span)=\d+(\.\d+)?|colours=#[0-9a-f]{6}(,#[0-9a-f]{6})?)$/i.test(w));
    if (bad) {
      outEmit(`bat, feathers, none, span=6, size=1.2 or colours=#rrggbb,#rrggbb, not ${bad}`, ctx, true);
      return 1;
    }
    if (kind === 'none') delete b.wings;
    else if (b.four_arms) {
      outEmit('Wings and four arms on one body are not possible yet. Take the arms off first: .\\bloodlathe.cmd fourarms NAME none', ctx, true);
      return 1;
    } else {
      const said = words.filter((w) => w.includes('='));
      const old = String(b.wings ?? '').split(' ').filter((w) => w.startsWith('span=') && !said.some((x) => /^s(ize|pan)=/.test(x)));
      b.wings = [kind, ...said, ...old].join(' ');
    }
    writeText(f, JSON.stringify(b, null, 2) + '\n');
  }
  await stepsAt(name, 'wings', ctx);
  for (const n of [name, `${name}-full`]) {
    if (existsSync(`${o}/${n}-wingless.glb`)) mvFile(`${o}/${n}-wingless.glb`, `${o}/${n}.glb`);
  }
  removeFile(`${o}/wings.txt`);
  const wings = (readJson(`${me}/brief.json`, {}) || {}).wings ?? '';
  if (!wings) return 0;

  await ensureBuilt('out/wings', 'studio/bloodlathe/wings', [
    'studio/bloodlathe/wings', 'testing/limbs', 'engine/play/moves', 'engine/model',
  ], { logFile: logOpt(ctx) });

  let good = 0;
  const from = nowSec();
  for (const n of [name, `${name}-full`]) {
    if (!existsSync(`${o}/${n}.glb`)) continue;
    cpFile(`${o}/${n}.glb`, `${o}/${n}-wingless.glb`);
    const r = await runCmd(absTool('wings'), ['on', `${o}/${n}-wingless.glb`, `${o}/${n}.glb`, ...splitWords(wings)], {
      logFile: logOpt(ctx),
    });
    if (r.code !== 0) {
      mvFile(`${o}/${n}-wingless.glb`, `${o}/${n}.glb`);
      return 1;
    }
  }
  const chk = await runCmd(absTool('wings'), ['check', `${o}/${name}.glb`], { stdout: `${o}/wings.txt`, stderr: 'inherit' });
  if (chk.code !== 0) good = 2;
  await stepsBuilt(name, 'wings', from, o, ctx);
  emitFile(`${o}/wings.txt`, ctx);
  return good;
}

// ---------------------------------------------------------------------------
// fourarms.sh
// ---------------------------------------------------------------------------
export async function runFourarms(name, words = [], ctx = {}) {
  const me = `studio/creatures/${name}`;
  const o = `out/figure/${name}`;
  if (!existsSync(`${me}/brief.json`) || !existsSync(`${o}/${name}.glb`)) {
    outEmit(`there is no finished ${name} yet: build it first`, ctx, true);
    return 1;
  }
  if (words.length > 0) {
    const f = `${me}/brief.json`;
    const b = readJson(f, {});
    const bad = words.find((w) => !/^(on|none|(enamel|trim)=#[0-9a-f]{6})$/i.test(w));
    if (bad) {
      outEmit(`on, none, enamel=#rrggbb or trim=#rrggbb, not ${bad}`, ctx, true);
      return 1;
    }
    if (words.includes('none')) delete b.four_arms;
    else {
      if (b.wings) {
        outEmit('Wings and four arms on one body are not possible yet. Take the wings off first: .\\bloodlathe.cmd wings NAME none', ctx, true);
        return 1;
      }
      b.four_arms = ['on', ...words.filter((w) => w.includes('='))].join(' ');
    }
    writeText(f, JSON.stringify(b, null, 2) + '\n');
  }
  await stepsAt(name, 'fourarms', ctx);
  for (const n of [name, `${name}-full`]) {
    if (existsSync(`${o}/${n}-twoarmed.glb`)) mvFile(`${o}/${n}-twoarmed.glb`, `${o}/${n}.glb`);
  }
  removeFile(`${o}/fourarms.txt`);
  const four = (readJson(`${me}/brief.json`, {}) || {}).four_arms ?? '';
  if (!four) return 0;

  await ensureBuilt('out/fourarms', 'studio/bloodlathe/fourarms', [
    'studio/bloodlathe/fourarms', 'engine/play/moves', 'engine/model',
  ], { logFile: logOpt(ctx) });

  let good = 0;
  const from = nowSec();
  for (const n of [`${name}-full`, name]) {
    if (!existsSync(`${o}/${n}.glb`)) continue;
    cpFile(`${o}/${n}.glb`, `${o}/${n}-twoarmed.glb`);
    const extra = four.startsWith('on') ? splitWords(four.slice(2)) : splitWords(four);
    const r = await runCmd(absTool('fourarms'), ['on', `${o}/${n}-twoarmed.glb`, `${o}/${n}.glb`, ...extra], {
      stdout: `${o}/fourarms.txt`, stderr: 'inherit',
    });
    if (r.code !== 0) {
      if (r.code !== 2) {
        emitFile(`${o}/fourarms.txt`, ctx);
        mvFile(`${o}/${n}-twoarmed.glb`, `${o}/${n}.glb`);
        return 1;
      }
      good = 2;
    }
  }
  const chk = await runCmd(absTool('fourarms'), ['check', `${o}/${name}.glb`], { stdout: `${o}/fourarms.txt`, appendStdout: true, stderr: 'inherit' });
  if (chk.code !== 0) good = 2;
  await stepsBuilt(name, 'fourarms', from, o, ctx);
  emitFile(`${o}/fourarms.txt`, ctx);
  return good;
}

// ---------------------------------------------------------------------------
// far.sh
// ---------------------------------------------------------------------------
export async function runFar(name, extraArgs = [], ctx = {}) {
  const o = findCreatureOutDir(name, ['figure', 'beast', 'prop']);
  if (!o) {
    outEmit(`There is no model of ${name} yet`, ctx, true);
    return 1;
  }
  await ensureBuilt('out/far', 'studio/bloodlathe/far', [
    'studio/bloodlathe/far', 'testing/sprites/thin', 'engine/model',
  ], { logFile: logOpt(ctx) });
  rmSync(`${o}/far`, { recursive: true, force: true });
  ensureDir(`${o}/far`);
  const r = await runCmd(absTool('far'), [`${o}/${name}.glb`, `${o}/far`, ...extraArgs], { logFile: logOpt(ctx) });
  if (r.code !== 0) return r.code;
  outEmit(`Ready for far away: ${o}/far/`, ctx);
  return 0;
}

// ---------------------------------------------------------------------------
// prop.sh
// ---------------------------------------------------------------------------
export async function runProp(name, args = [], ctx = {}) {
  const me = `studio/creatures/${name}`;
  const o = `out/prop/${name}`;
  ensureDir(o);
  for (const t of ['spin', 'arms']) {
    await ensureBuilt(`out/${t}`, `studio/bloodlathe/${t}`, [
      `studio/bloodlathe/${t}`, 'studio/bloodlathe/shapes', 'engine/model',
    ], { logFile: logOpt(ctx) });
  }
  if (args[0] === 'look') {
    const r = await runCmd(absTool('spin'), [`${me}/source/prop.png`, '--views'], { logFile: logOpt(ctx) });
    return r.code;
  }
  removeFile(`${o}/prop.png`);
  removeFile(`${o}/views.json`);
  removeFile(`${o}/prop.glb`);
  for (const f of ['prop.json', 'views.json', 'source/surface.png', 'source/prop.png']) {
    if (existsSync(`${me}/${f}`)) cpFile(`${me}/${f}`, `${o}/${basename(f)}`);
  }
  await stepsAt(name, 'prop', ctx);
  const from = nowSec();
  const r = await runCmd(absTool('spin'), [o, '--prop'], { stdout: `${o}/seen.txt`, stderr: 'stdout' });
  emitFile(`${o}/seen.txt`, ctx);
  if (r.code !== 0) return 1;
  const lean = await runCmd(absTool('arms'), ['lean', `${o}/prop.glb`, `${o}/${name}.glb`], { logFile: logOpt(ctx) });
  if (lean.code !== 0) return lean.code;
  const weigh = await runCmd(absTool('arms'), ['weigh', `${o}/${name}.glb`], { captureStdout: true, stderr: 'inherit' });
  if (weigh.stdout) {
    outEmit(weigh.stdout, ctx);
    appendText(`${o}/seen.txt`, weigh.stdout);
  }
  if (weigh.code !== 0) return weigh.code;
  await stepsBuilt(name, 'prop', from, o, ctx);
  outEmit(`${o}/${name}.glb`, ctx);
  return readTextSafe(`${o}/seen.txt`).includes('NOT GOOD') ? 2 : 0;
}

// ---------------------------------------------------------------------------
// figure.sh
// ---------------------------------------------------------------------------
export async function runFigure(name, rawArgs = [], ctx = {}) {
  const args = [...rawArgs];
  let quick = false;
  let both = ['full', 'game'];
  if (args[0] === 'quick') {
    quick = true;
    both = ['game'];
    args.shift();
  }

  const me = `studio/creatures/${name}`;
  const o = `out/figure/${name}`;
  const rig = 'library/parts/humanoid';
  ensureDir(o);

  const brief = readJson(`${me}/brief.json`, {}) || {};
  const tall = brief.tall !== undefined && brief.tall !== null ? String(brief.tall) : '';
  if (!tall) {
    outEmit("brief.json doesn't say how tall", ctx, true);
    return 1;
  }

  const tools = [
    ['spin', 'spin'],
    ['weigh', 'weight'],
    ['perform-tool', 'perform'],
    ['light', 'light'],
    ['loose', 'loose'],
    ['arms', 'arms'],
    ['wear', 'wear'],
  ];
  for (const [outName, pkg] of tools) {
    await ensureBuilt(`out/${outName}`, `studio/bloodlathe/${pkg}`, [
      `studio/bloodlathe/${pkg}`, 'studio/bloodlathe/shapes', 'engine/play', 'engine/model', 'engine/physics/cloth',
    ], { logFile: logOpt(ctx) });
  }

  let options = splitWords(brief.spin || '--straight --unturned');
  const wearText = readTextSafe(`${me}/source/wear.json`);
  if (wearText.includes('"hair"') && !options.includes('--temples')) options.push('--temples');
  const hand = brief.hand_percent !== undefined && brief.hand_percent !== null ? String(brief.hand_percent) : '';
  if (hand) options.push('--hand', hand);

  let arms = typeof brief.arms === 'string' ? brief.arms : '';
  if (!arms) {
    outEmit('brief.json doesn\'t say "arms": man or woman, or own if its hands are nothing like a person\'s', ctx, true);
    return 1;
  }
  let feet = typeof brief.feet === 'string' ? brief.feet : '';
  if (!feet) {
    feet = 'own';
    if (brief.sheets?.feet === 'bare' && arms !== 'own') {
      feet = `${arms.split(/\s+/)[0]} most=2`;
    }
  }
  const hands = typeof brief.hands === 'string' ? brief.hands : '';
  if (!['', 'drawn', 'person', 'brute', 'stout'].includes(hands)) {
    outEmit(`"hands" in brief.json is drawn, person, brute or stout, not ${hands}`, ctx, true);
    return 1;
  }
  if (arms.includes(' skin')) {
    const by = !quick || existsSync(`${me}/source/hand.png`) ? ` skin=${me}/source/hand.png` : '';
    arms = arms.replace(' skin', by);
  }
  if (arms !== 'own' && !arms.includes('cut=') && wearText.includes('"robe"')) {
    arms = `${arms} bare=0.2`;
  }

  let eyesFull = ['eye-left:eye=eye-left:3000:512', 'eye-right:eye=eye-right:3000:512'];
  let eyesGame = ['eye-left:eye=eye-left:400:256', 'eye-right:eye=eye-right:400:256'];
  let eyesOn = ['eye-left=Head', 'eye-right=Head'];
  if (options.includes('--no-eyes')) {
    eyesFull = [];
    eyesGame = [];
    eyesOn = [];
  }

  const gear = existsSync(`${me}/gear.json`) ? `${me}/gear.json` : '';
  const movesJson = readJson(`${rig}/moves.json`, []) || [];
  const strikes = movesJson
    .filter((m) => !m.loops && Array.isArray(m.beats) && m.beats.some((b) => /^(hits|blocks|lets go)$/.test(b.word)))
    .map((m) => m.name);
  let fights = [...strikes];
  let swings = brief.swings !== undefined && brief.swings !== null ? String(brief.swings) : 'own';
  if (brief.fights === 'recorded') {
    fights = [];
    swings = '0';
  }

  let good = 0;
  if (existsSync(`${me}/source/master.png`)) options.push('--like', `${me}/source/master.png`);
  if (quick) {
    options.push('--quick');
    for (const n of [name, `${name}-full`]) {
      removeFile(`${o}/${n}.glb`);
      removeFile(`${o}/${n}-bare.glb`);
      removeFile(`${o}/${n}-unfit.glb`);
      removeFile(`${o}/${n}-wingless.glb`);
    }
    removeFile(`${o}/game.glb`);
  }

  const quickFallback = (code) => {
    if (quick && code === 1 && !existsSync(`${o}/${name}.glb`) && existsSync(`${o}/game.glb`)) {
      cpFile(`${o}/game.glb`, `${o}/${name}.glb`);
      outEmit('It stands there painted, but its bones did not come: the lines above say why', ctx);
      return 2;
    }
    return code;
  };

  if (args[0] !== 'look') {
    for (const n of [name, `${name}-full`]) {
      for (const w of ['wingless', 'twoarmed']) {
        if (existsSync(`${o}/${n}-${w}.glb`)) mvFile(`${o}/${n}-${w}.glb`, `${o}/${n}.glb`);
      }
    }
  }

  let side = 2048;
  let press = [];
  let heavy = [];
  if (hasCloseDrawings(me)) {
    side = 4096;
    press = ['tight'];
    heavy = ['kilobytes=10000', 'graphics=130'];
  }
  const near = ['chest', 'upper-back', 'belt', 'seat', 'knees', 'shoulders'].some((n) => existsSync(`${me}/close/${n}.png`));
  if (near) heavy = ['kilobytes=12000', 'graphics=130'];
  if (brief.triangles !== undefined && brief.triangles !== null && String(brief.triangles) !== '') {
    heavy.push(`triangles=${brief.triangles}`, `kilobytes=${near ? 13000 : 11000}`);
  }

  const stepsList = args.length > 0 ? args : ['spin', 'close', 'light', 'stand', 'arms', 'move', 'wear', 'fit'];
  for (const step of stepsList) {
    const from = nowSec();
    await stepsAt(name, step, ctx);
    if (step === 'look' || step === 'spin') {
      for (const n of ['body', 'head', 'hand', 'foot', 'hand-right', 'foot-right']) {
        const f = `${me}/source/${n}.png`;
        removeFile(`${o}/${n}.png`);
        removeFile(`${o}/${n}-paint.png`);
        removeFile(`${o}/${n}-normal.png`);
        if (!existsSync(f)) continue;
        if (quick && n !== 'body' && n !== 'head') continue;
        if (n.startsWith('foot') && feet !== 'own') continue;
        if (n.startsWith('hand') && arms.includes('skin=')) continue;
        cpFile(f, `${o}/${n}.png`);
        cpFile(f, `${o}/${n}-paint.png`);
        if (existsSync(`${me}/source/${n}-normal.png`)) cpFile(`${me}/source/${n}-normal.png`, `${o}/${n}-normal.png`);
      }
      if (existsSync(`${me}/source/eyes.json`)) cpFile(`${me}/source/eyes.json`, `${o}/eyes.json`);
      if (step === 'look') {
        const r = await runCmd(absTool('spin'), [o, '--look', ...options], { logFile: logOpt(ctx) });
        if (r.code !== 0) good = 2;
        return good;
      }
      let r = await runTurn([absTool('spin'), o, '--tall', tall, ...options], { stdout: `${o}/spin.log`, stderr: 'stdout' });
      if (r.code !== 0) {
        emitTail(`${o}/spin.log`, 5, ctx, true);
        if (!quick || !existsSync(`${o}/head.png`)) return quickFallback(1);
        outEmit('once more without the drawing of the head', ctx);
        for (const f of readdirSync(o)) if (f.startsWith('head') && f.endsWith('.png')) removeFile(join(o, f));
        r = await runTurn([absTool('spin'), o, '--tall', tall, ...options], { stdout: `${o}/spin.log`, stderr: 'stdout' });
        if (r.code !== 0) {
          emitTail(`${o}/spin.log`, 5, ctx, true);
          return quickFallback(1);
        }
      }
      removeFile(`${o}/body-drawn.glb`);
      if (brief.even) {
        await ensureBuilt('out/close', 'studio/bloodlathe/close', [
          'studio/bloodlathe/close', 'studio/bloodlathe/spin', 'studio/bloodlathe/shapes', 'engine/model',
        ], { logFile: logOpt(ctx) });
        const ev = await runCmd(absTool('close'), ['even', `${o}/body.glb`, `${o}/body-even.glb`, ...splitWords(brief.even)], { logFile: logOpt(ctx) });
        if (ev.code !== 0) return quickFallback(1);
        mvFile(`${o}/body-even.glb`, `${o}/body.glb`);
      }
      if (checkSpinSideFit(`${o}/report.txt`, ctx)) good = 2;
      const repLines = readTextSafe(`${o}/report.txt`).split(/\r?\n/);
      for (const l of repLines) if (l.includes('a hand is')) outEmit(l, ctx);
      emitTail(`${o}/report.txt`, 3, ctx);
    } else if (step === 'close') {
      if (side !== 4096) {
        outEmit(`not drawn again in fine detail yet: .\\bloodlathe.cmd sharpen ${name}`, ctx);
        continue;
      }
      const c = await runSharp(name, 'lay', '', ctx);
      if (c === 2) good = 2;
      else if (c !== 0) return quickFallback(1);
    } else if (step === 'light') {
      if (quick && !reportHasEyes(`${o}/report.txt`)) {
        eyesFull = [];
        eyesGame = [];
        eyesOn = [];
      }
      if (gear) {
        const lr = await runCmd(absTool('loose'), ['on', gear, `${o}/body.glb`, `${o}/heavy.glb`], { logFile: logOpt(ctx) });
        if (lr.code !== 0) return quickFallback(1);
      } else {
        removeFile(`${o}/heavy.glb`);
        cpFile(`${o}/body.glb`, `${o}/heavy.glb`);
      }
      let shape = `${o}/body.glb`;
      if (existsSync(`${o}/body-drawn.glb`)) shape = `${o}/body-drawn.glb`;
      if (existsSync(`${o}/body-shape.glb`)) shape = `${o}/body-shape.glb`;

      let found = true;
      const fr = await runCmd(absTool('weigh'), ['find', shape, `eyes=${o}/body.glb`], { stdout: `${o}/joints.txt`, stderr: 'inherit' });
      if (fr.code !== 0) {
        if (!quick) return quickFallback(1);
        found = false;
      }
      if (brief.kind && found) {
        const sr = await runCmd(absTool('weigh'), ['shares', shape, brief.kind, 'studio/bloodlathe/parts/shares.json', `eyes=${o}/body.glb`], { logFile: logOpt(ctx) });
        if (sr.code !== 0) return quickFallback(1);
      }

      const j = parseJoints(readTextSafe(`${o}/joints.txt`));
      const [hx, hy, hz] = j.get('Head') ?? [0, 0, 0];
      const [, cy] = j.get('crown') ?? [0, 0, 0];
      const handSize = 0.08 * Number(tall);
      const avg = (a, b) => {
        const pa = j.get(a);
        const pb = j.get(b);
        return [
          ((pa?.[0] ?? 0) + (pb?.[0] ?? 0)) / 2,
          ((pa?.[1] ?? 0) + (pb?.[1] ?? 0)) / 2,
          ((pa?.[2] ?? 0) + (pb?.[2] ?? 0)) / 2,
        ];
      };
      const [lx, ly, lz] = avg('hand_l', 'middle_02_l');
      const [rx, ry, rz] = avg('hand_r', 'middle_02_r');
      const share = !existsSync(`${o}/body-shape.glb`) && side !== 4096 ? 8 : 3;
      const handWeight = arms === 'own' ? '4' : '0.2';
      const careArgs = [
        `care=${hx.toFixed(3)},${((hy + cy) / 2).toFixed(3)},${(hz + 0.03).toFixed(3)},${((cy - hy) * 0.7).toFixed(3)},8,${share}`,
        `care=${lx.toFixed(3)},${ly.toFixed(3)},${lz.toFixed(3)},${handSize.toFixed(3)},${handWeight}`,
        `care=${rx.toFixed(3)},${ry.toFixed(3)},${rz.toFixed(3)},${handSize.toFixed(3)},${handWeight}`,
        ...parseEyesCare(readTextSafe(`${o}/report.txt`), (size, x, y, z) => `care=${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)},${(size * 0.0014).toFixed(4)},24`),
      ];
      if (near) {
        const pelvis = j.get('pelvis') ?? [0, 0, 0];
        const neck = j.get('neck_01') ?? [0, 0, 0];
        const midY = (pelvis[1] + neck[1]) / 2;
        const midZ = (pelvis[2] + neck[2]) / 2;
        careArgs.push(`care=0,${midY.toFixed(3)},${midZ.toFixed(3)},${(Number(tall) * 0.25).toFixed(3)},2`);
        for (const k of ['calf_l', 'calf_r']) {
          if (j.has(k)) {
            const [kx, ky, kz] = j.get(k);
            careArgs.push(`care=${kx.toFixed(3)},${ky.toFixed(3)},${kz.toFixed(3)},${(Number(tall) * 0.1).toFixed(3)},2`);
          }
        }
      }

      const slim = brief.triangles !== undefined && brief.triangles !== null && String(brief.triangles) !== ''
        ? String(brief.triangles)
        : (arms === 'own' ? '30000' : '26000');
      let fGear = [];
      let gGear = [];
      if (gear) {
        const [gr, fr2] = await Promise.all([
          runCmd(absTool('loose'), ['words', gear, 'game'], { captureStdout: true, stderr: 'inherit' }),
          runCmd(absTool('loose'), ['words', gear, 'full'], { captureStdout: true, stderr: 'inherit' }),
        ]);
        if (gr.code !== 0 || fr2.code !== 0) return quickFallback(1);
        gGear = splitWords(gr.stdout);
        fGear = splitWords(fr2.stdout);
      }
      const large = quick ? '60000:512' : '120000:4096';
      if (existsSync(`${o}/body-shape.glb`)) {
        careArgs.push(`shape=${o}/body-shape.glb`);
        if (side !== 4096) side = 3072;
      }
      if (existsSync(`${o}/body-drawn.glb`)) {
        careArgs.push(`shape=${o}/body-drawn.glb`);
      }

      const runFull = () => runCmd(absTool('light'), [`${o}/heavy.glb`, `${o}/full.glb`, ...careArgs, `body:cloth=body:${large}`, ...eyesFull, ...fGear], { logFile: logOpt(ctx) });
      const runGame = () => runCmd(absTool('light'), [`${o}/heavy.glb`, `${o}/game.glb`, ...careArgs, `body:cloth=body:${slim}:${side}`, ...eyesGame, ...gGear], { logFile: logOpt(ctx) });
      if (side === 4096) {
        const r1 = await runFull();
        if (r1.code !== 0) return quickFallback(1);
        const r2 = await runGame();
        if (r2.code !== 0) return quickFallback(1);
      } else {
        const [r1, r2] = await Promise.all([runFull(), runGame()]);
        if (r1.code !== 0 || r2.code !== 0) return quickFallback(1);
      }
    } else if (step === 'stand') {
      const moveNames = new Set(movesJson.map((m) => m.name));
      const walk = moveNames.has('Walk_Fwd_Loop') ? 'Walk_Fwd_Loop' : 'Walk_Loop';
      let moves = ['Idle_Loop', 'Idle_Talking_Loop', walk];
      if (existsSync(`${me}/moves.txt`)) {
        const wanted = [];
        for (const m of readTextSafe(`${me}/moves.txt`).split(/\s+/).filter(Boolean)) {
          if (moveNames.has(m)) wanted.push(m);
          else outEmit(`note: no move ${m} in ${rig}/moves.json, left out`, ctx);
        }
        if (wanted.length > 0) {
          moves = wanted.some((m) => m.includes('Walk')) ? wanted : [...wanted, walk];
        }
      }
      const plates = brief.machine ? ['plates=yes'] : [];
      for (const n of ['full', 'game']) {
        const jointsArgs = n === 'full'
          ? [`used=${o}/stood.json`, ...(existsSync(`${me}/joints.json`) ? [`joints=${me}/joints.json`] : [])]
          : [`joints=${o}/stood.json`];
        let sGear = [];
        if (gear) {
          const sr = await runCmd(absTool('loose'), ['words', gear, 'stand'], { captureStdout: true, stderr: 'inherit' });
          if (sr.code !== 0) return quickFallback(1);
          sGear = splitWords(sr.stdout);
        }
        const st = await runCmd(absTool('weigh'), ['stand', `${o}/${n}.glb`, `${rig}/mannequin-m.glb`, `${o}/${n}-stood.glb`, ...jointsArgs, ...plates, ...sGear, ...eyesOn, `${rig}/humanoid.moves`, ...moves], {
          logFile: logOpt(ctx),
        });
        if (st.code !== 0) return quickFallback(1);
        if (gear) {
          const tr = await runCmd(absTool('loose'), ['tie', gear, `${o}/${n}.glb`, `${o}/${n}-stood.glb`, `${o}/heavy.glb.lines.json`, `${o}/${n}-strung.glb`], { logFile: logOpt(ctx) });
          if (tr.code !== 0) return quickFallback(1);
        } else {
          cpFile(`${o}/${n}-stood.glb`, `${o}/${n}-strung.glb`);
        }
      }
    } else if (step === 'arms') {
      for (const f of [`${name}-bare.glb`, `${name}-full-bare.glb`, `${name}-unfit.glb`, `${name}-full-unfit.glb`]) removeFile(`${o}/${f}`);
      for (const n of both) {
        const to = n === 'full' ? `${o}/${name}-full.glb` : `${o}/${name}.glb`;
        if (arms === 'own') {
          cpFile(`${o}/${n}-strung.glb`, `${o}/${n}-armed.glb`);
        } else {
          const [whose, ...restArms] = splitWords(arms);
          const armArgs = ['give', `${o}/${n}-strung.glb`, `studio/bloodlathe/parts/arms/${whose}.glb`, `${o}/${n}-armed.glb`];
          if (hand) armArgs.push(`hand=${hand}`);
          if (hands) armArgs.push(`shape=${hands}`);
          armArgs.push(...restArms);
          const ar = await runCmd(absTool('arms'), armArgs, { stdout: 'inherit', stderr: `${o}/arms.txt`, logFile: logOpt(ctx) });
          if (ar.code !== 0) {
            const errTxt = readTextSafe(`${o}/arms.txt`);
            if (errTxt) outEmit(errTxt, ctx, true);
            if (!errTxt.includes('no room for a forearm')) return quickFallback(1);
            outEmit('its arms are too short for ready-made hands, so it keeps the drawn ones, and their fingers stay stiff   NOT GOOD', ctx);
            cpFile(`${o}/${n}-strung.glb`, `${o}/${n}-armed.glb`);
          }
        }
        if (feet !== 'own') {
          const [whose, ...restFeet] = splitWords(feet);
          const fr = await runCmd(absTool('arms'), ['feet', `${o}/${n}-armed.glb`, `studio/bloodlathe/parts/feet/${whose}.glb`, `${o}/${n}-footed.glb`, ...restFeet], { logFile: logOpt(ctx) });
          if (fr.code !== 0) return quickFallback(1);
          mvFile(`${o}/${n}-footed.glb`, `${o}/${n}-armed.glb`);
        }
        const act = await runCmd(absTool('weigh'), ['act', `${o}/${n}-armed.glb`, `${o}/${n}-acted.glb`], { logFile: logOpt(ctx) });
        if (act.code !== 0) return quickFallback(1);
        const lean = await runCmd(absTool('arms'), ['lean', `${o}/${n}-acted.glb`, to, ...press], { logFile: logOpt(ctx) });
        if (lean.code !== 0) return quickFallback(1);
        const chk = await runCmd(absTool('spin'), [to, '--check-skin'], { logFile: logOpt(ctx) });
        if (chk.code !== 0) return quickFallback(1);
      }
      const wHeavy = heavy.length > 0 ? heavy : (existsSync(`${o}/body-shape.glb`) ? ['kilobytes=8000', 'graphics=90'] : []);
      const wr = await runCmd(absTool('arms'), ['weigh', `${o}/${name}.glb`, ...wHeavy], { logFile: logOpt(ctx) });
      if (wr.code !== 0) return quickFallback(1);
    } else if (step === 'move') {
      const sheet = `${me}/character.json`;
      for (const n of [name, `${name}-full`]) {
        if (existsSync(`${o}/${n}-bare.glb`)) mvFile(`${o}/${n}-bare.glb`, `${o}/${n}.glb`);
        else if (existsSync(`${o}/${n}-unfit.glb`)) mvFile(`${o}/${n}-unfit.glb`, `${o}/${n}.glb`);
        removeFile(`${o}/${n}-unfit.glb`);
      }
      if (!existsSync(sheet)) {
        const kilos = brief.kilos !== undefined && brief.kilos !== null
          ? String(brief.kilos)
          : String(Math.floor(80 * Math.pow(Number(tall) / 1.8, 3) + 0.5));
        const walks = typeof brief.walks === 'string' && brief.walks.trim() ? brief.walks.trim() : 'at ease';
        const sh = await runCmd(absTool('perform-tool'), ['sheet', name, kilos, `${o}/${name}.glb`, walks], { stdout: `${sheet}.new`, stderr: 'inherit' });
        if (sh.code !== 0) return quickFallback(1);
        mvFile(`${sheet}.new`, sheet);
        outEmit(`wrote ${sheet}, somebody of ${kilos} kg who walks ${walks}`, ctx);
      }
      writeText(`${o}/seen.txt`, '');
      for (const to of [`${o}/${name}.glb`, `${o}/${name}-full.glb`]) {
        if (!existsSync(to)) continue;
        const showArg = to === `${o}/${name}.glb` ? [`${o}/show.glb`] : [];
        appendText(`${o}/seen.txt`, `${basename(to)}\n`);
        await runCmd(absTool('loose'), ['soles', to, to], { stdout: 'ignore', stderr: 'ignore' });
        const pf = await runCmd(absTool('perform-tool'), [sheet, to, `${o}/moved.glb`, ...showArg], { stdout: `${o}/seen.txt`, appendStdout: true, stderr: 'inherit' });
        if (pf.code === 2) good = 2;
        else if (pf.code !== 0) return quickFallback(1);
        const bn = await runCmd(absTool('weigh'), ['bends', `${o}/moved.glb`, to], { stdout: `${o}/seen.txt`, appendStdout: true, stderr: 'stdout' });
        if (bn.code !== 0) good = 2;
        const sl = await runCmd(absTool('weigh'), ['soles', to, to], { stdout: `${o}/seen.txt`, appendStdout: true, stderr: 'stdout' });
        if (sl.code !== 0) good = 2;
        const st = await runCmd(absTool('loose'), ['steps', to, `${rig}/humanoid.moves`, to, ...fights], { stdout: `${o}/seen.txt`, appendStdout: true, stderr: 'stdout' });
        if (st.code !== 0) {
          good = 2;
          appendText(`${o}/seen.txt`, 'its feet drag in its attacks, as they were recorded\n');
        }
        const hv = await runCmd(absTool('loose'), ['heavy', to, `${rig}/moves.json`, to, '0', ...strikes], { stdout: 'inherit', stderr: 'ignore' });
        if (hv.code !== 0) good = 2;
      }
      if (!quick) {
        const sr = await runCmd(absTool('perform-tool'), ['sure', sheet, `${o}/${name}.glb`], { stdout: `${o}/seen.txt`, appendStdout: true, stderr: 'inherit' });
        if (sr.code !== 0) good = 2;
        const fl = await runCmd(absTool('weigh'), ['falls', `${o}/${name}.glb`], { stdout: `${o}/seen.txt`, appendStdout: true, stderr: 'stdout' });
        if (fl.code !== 0) good = 2;
      }
      emitFile(`${o}/seen.txt`, ctx);
    } else if (step === 'wear') {
      if (!existsSync(`${me}/source/wear.json`)) continue;
      for (const n of [name, `${name}-full`]) {
        if (!existsSync(`${o}/${n}.glb`) && !existsSync(`${o}/${n}-bare.glb`)) continue;
        if (!existsSync(`${o}/${n}-bare.glb`)) cpFile(`${o}/${n}.glb`, `${o}/${n}-bare.glb`);
        removeFile(`${o}/${n}-unfit.glb`);
        const wr = await runCmd(absTool('wear'), ['on', `${me}/source/wear.json`, `${o}/${n}-bare.glb`, `${o}/${n}.glb`], { logFile: logOpt(ctx) });
        if (wr.code === 2) good = 2;
        else if (wr.code !== 0) return quickFallback(1);
      }
      if (!quick) {
        const tr = await runCmd(absTool('wear'), ['try', `${o}/${name}.glb`, '2'], { stdout: `${o}/worn.txt`, stderr: 'inherit' });
        if (tr.code !== 0) {
          good = 2;
          for (const l of readTextSafe(`${o}/worn.txt`).split(/\r?\n/)) if (l.includes('NOT GOOD')) outEmit(l, ctx);
        }
      }
      const wHeavy = heavy.length > 0 ? heavy : (existsSync(`${o}/body-shape.glb`) ? ['kilobytes=8000', 'graphics=90'] : []);
      const wt = await runCmd(absTool('arms'), ['weigh', `${o}/${name}.glb`, ...wHeavy], { logFile: logOpt(ctx) });
      if (wt.code !== 0) return quickFallback(1);
    } else if (step === 'fit') {
      if (!existsSync(`${me}/source/fit.json`)) continue;
      const th = await runCmd(absTool('loose'), ['things', `${me}/source/fit.json`], { stdout: `${o}/things.txt`, stderr: 'inherit' });
      if (th.code !== 0) return quickFallback(1);
      const lines = readTextSafe(`${o}/things.txt`).split(/\r?\n/).filter(Boolean);
      await Promise.all(lines.map(async (line) => {
        const [n, high, made, tris, dots] = line.trim().split(/\s+/);
        if (!n) return;
        const thingGlb = `${o}/${n}.glb`;
        if (isNewer(thingGlb, `${me}/source/${n}.png`) && isNewer(thingGlb, `${me}/source/fit.json`)) return;
        ensureDir(`${o}/${n}`);
        cpFile(`${me}/source/${n}.png`, `${o}/${n}/body.png`);
        cpFile(`${me}/source/${n}.png`, `${o}/${n}/body-paint.png`);
        if (existsSync(`${me}/source/${n}-normal.png`)) cpFile(`${me}/source/${n}-normal.png`, `${o}/${n}/body-normal.png`);
        const sp = await runCmd(absTool('spin'), [`${o}/${n}`, '--tall', high, '--no-eyes', '--straight', '--unturned'], { stdout: `${o}/${n}/spin.log`, stderr: 'stdout' });
        if (sp.code === 0) {
          const lt = await runCmd(absTool('light'), [`${o}/${n}/body.glb`, thingGlb, `${n}:${made}=body:${tris}:${dots}`], { stdout: `${o}/${n}/spin.log`, appendStdout: true, stderr: 'stdout' });
          if (lt.code === 0) return;
        }
        emitTail(`${o}/${n}/spin.log`, 3, ctx, true);
        removeFile(thingGlb);
      }));
      for (const n of [name, `${name}-full`]) {
        if (!existsSync(`${o}/${n}.glb`) && !existsSync(`${o}/${n}-unfit.glb`)) continue;
        if (!existsSync(`${o}/${n}-unfit.glb`)) cpFile(`${o}/${n}.glb`, `${o}/${n}-unfit.glb`);
        const fr = await runCmd(absTool('loose'), ['fit', `${me}/source/fit.json`, `${o}/${n}-unfit.glb`, `${o}/${n}.glb`, o], { logFile: logOpt(ctx) });
        if (fr.code === 2) good = 2;
        else if (fr.code !== 0) return quickFallback(1);
        const hv = await runCmd(absTool('loose'), ['heavy', `${o}/${n}.glb`, `${rig}/moves.json`, `${o}/${n}.glb`, swings, ...strikes], { logFile: logOpt(ctx) });
        if (hv.code !== 0) good = 2;
      }
      let wArgs = ['triangles=36000', 'kilobytes=7000', 'graphics=55'];
      if (side !== 4096 && existsSync(`${o}/body-shape.glb`)) wArgs = ['triangles=36000', 'kilobytes=10000', 'graphics=110'];
      else if (side === 4096) wArgs = ['triangles=36000', 'kilobytes=12500', 'graphics=140'];
      const wt = await runCmd(absTool('arms'), ['weigh', `${o}/${name}.glb`, ...wArgs], { logFile: logOpt(ctx) });
      if (wt.code !== 0) good = 2;
    } else {
      outEmit(`look, spin, light, stand, arms, move, wear or fit, not ${step}`, ctx, true);
      return 1;
    }
    recordTime(o, step, from, ctx);
    await stepsBuilt(name, step, from, o, ctx);
  }

  if (existsSync(`${o}/${name}.glb`) && !brief.fast) {
    const from = nowSec();
    await stepsAt(name, 'shape', ctx);
    await runCmd(process.execPath, [SHAPE_MJS, 'model', me, `${o}/${name}.glb`, `${o}/shape-beside.png`], { stdout: `${o}/shape.txt`, stderr: 'stdout' });
    emitFile(`${o}/shape.txt`, ctx);
    if (readTextSafe(`${o}/shape.txt`).includes('NOT GOOD')) good = 2;
    await stepsBuilt(name, 'shape', from, o, ctx);
  }
  if (existsSync(`${o}/${name}.glb`) && (gear || existsSync(`${me}/source/fit.json`))) {
    const sn = await runCmd(absTool('loose'), ['seen', `${o}/${name}.glb`, `${o}/gear-seen.png`], { logFile: logOpt(ctx) });
    if (sn.code !== 0) good = 2;
  }
  if (existsSync(`${o}/${name}.glb`) && typeof brief.wings === 'string' && brief.wings) {
    const w = await runWings(name, [], ctx);
    if (w === 2) good = 2;
    else if (w !== 0) return quickFallback(1);
  }
  if (existsSync(`${o}/${name}.glb`) && typeof brief.four_arms === 'string' && brief.four_arms) {
    const fa = await runFourarms(name, [], ctx);
    if (fa === 2) good = 2;
    else if (fa !== 0) return quickFallback(1);
  }
  for (const f of [`${o}/${name}.glb`, `${o}/${name}-full.glb`]) {
    if (existsSync(f)) outEmit(`${f} (${statSync(f).size} bytes)`, ctx);
  }
  return good;
}

// ---------------------------------------------------------------------------
// animal.sh (animals + fish)
// ---------------------------------------------------------------------------
export async function runAnimal(name, rawArgs = [], ctx = {}) {
  const args = [...rawArgs];
  let quick = '';
  if (args[0] === 'quick') { quick = '--quick'; args.shift(); }
  const me = `studio/creatures/${name}`;
  const o = `out/beast/${name}`;
  ensureDir(`${o}/body`);

  const brief = readJson(`${me}/brief.json`, {}) || {};
  const tall = String(brief.tall ?? brief.long ?? '');
  const like = String(brief.animal ?? '');
  const kilos = brief.kilos !== undefined && brief.kilos !== null ? String(brief.kilos) : '';
  let rig = `library/parts/animals/${like}/${like}.glb`;
  if (!existsSync(rig)) rig = `library/parts/fish/${like}/${like}.glb`;
  if (!tall || !existsSync(rig)) {
    const listDirs = (d) => existsSync(d) ? readdirSync(d).filter((x) => !x.includes('.')) : [];
    const avail = [...listDirs('library/parts/animals'), ...listDirs('library/parts/fish')].join(' ');
    outEmit(`brief.json has to say "tall", or "long" for a fish, and "animal": one of ${avail}`, ctx, true);
    return 1;
  }

  const tools = [['spin', 'spin'], ['light', 'light'], ['arms', 'arms'], ['weigh', 'weight']];
  if (brief.jaws === true) tools.push(['kit', 'kit']);
  for (const [outName, pkg] of tools) {
    await ensureBuilt(`out/${outName}`, `studio/bloodlathe/${pkg}`, [
      `studio/bloodlathe/${pkg}`, 'studio/bloodlathe/shapes', 'engine/play/moves', 'engine/model',
    ], { logFile: logOpt(ctx) });
  }

  const options = splitWords(brief.spin || '--straight --unturned --level --beast');
  if (brief.on_two === true) options.push('--arms');
  if (existsSync(`${me}/source/master.png`)) options.push('--like', `${me}/source/master.png`);

  let good = 0;
  if (args[0] !== 'look') {
    removeFile(`${o}/${name}-wingless.glb`);
    removeFile(`${o}/wings.txt`);
  }
  let side = 2048;
  let press = [];
  let heavy = ['kilobytes=8000', 'graphics=75'];
  if (hasCloseDrawings(me)) {
    side = 4096;
    press = ['tight'];
    heavy = ['kilobytes=14000', 'graphics=170'];
  }

  const stepsList = args.length > 0 ? args : ['spin', 'close', 'light', 'stand'];
  for (const step of stepsList) {
    const from = nowSec();
    await stepsAt(name, step, ctx);
    if (step === 'look' || step === 'spin') {
      for (const n of ['body', 'head']) {
        removeFile(`${o}/body/${n}.png`);
        removeFile(`${o}/body/${n}-paint.png`);
        removeFile(`${o}/body/${n}-normal.png`);
        if (!existsSync(`${me}/source/${n}.png`)) continue;
        cpFile(`${me}/source/${n}.png`, `${o}/body/${n}.png`);
        cpFile(`${me}/source/${n}.png`, `${o}/body/${n}-paint.png`);
        if (existsSync(`${me}/source/${n}-normal.png`)) cpFile(`${me}/source/${n}-normal.png`, `${o}/body/${n}-normal.png`);
      }
      if (existsSync(`${me}/source/eyes.json`)) cpFile(`${me}/source/eyes.json`, `${o}/body/eyes.json`);
      if (step === 'look') {
        const r = await runCmd(absTool('spin'), [`${o}/body`, '--look', ...options], { logFile: logOpt(ctx) });
        if (r.code !== 0) good = 2;
        continue;
      }
      removeFile(`${o}/body/body-drawn.glb`);
      const qArg = quick ? [quick] : [];
      let r = await runCmd(absTool('spin'), [`${o}/body`, '--tall', '2', ...qArg, ...options], { stdout: `${o}/body/log`, stderr: 'stdout' });
      if (r.code !== 0) {
        emitTail(`${o}/body/log`, 5, ctx, true);
        if (!quick || !existsSync(`${o}/body/head.png`)) return 1;
        outEmit('once more without the drawing of the head', ctx);
        for (const f of readdirSync(`${o}/body`)) if (f.startsWith('head') && f.endsWith('.png')) removeFile(join(`${o}/body`, f));
        r = await runCmd(absTool('spin'), [`${o}/body`, '--tall', '2', ...qArg, ...options], { stdout: `${o}/body/log`, stderr: 'stdout' });
        if (r.code !== 0) { emitTail(`${o}/body/log`, 5, ctx, true); return 1; }
      }
      emitTail(`${o}/body/log`, 3, ctx);
    } else if (step === 'close') {
      if (side !== 4096) {
        outEmit(`not drawn again in fine detail yet: .\\bloodlathe.cmd sharpen ${name}`, ctx);
        continue;
      }
      const c = await runSharp(name, 'lay', '', ctx);
      if (c === 2) good = 2;
      else if (c !== 0) return 1;
    } else if (step === 'light') {
      const eyes = reportHasEyes(`${o}/body/report.txt`)
        ? ['eye-left:eye=eye-left:400:256', 'eye-right:eye=eye-right:400:256']
        : [];
      const careArgs = [];
      for (const line of parseEyesCare(readTextSafe(`${o}/body/report.txt`), (size, x, y, z) => [
        `care=${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)},${(size * 0.0014).toFixed(4)},16`,
        `care=${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)},0.22,3`,
      ])) {
        careArgs.push(...line);
      }
      if (existsSync(`${o}/body/body-shape.glb`)) {
        careArgs.push(`shape=${o}/body/body-shape.glb`);
        if (side !== 4096) side = 3072;
      }
      if (existsSync(`${o}/body/body-drawn.glb`)) careArgs.push(`shape=${o}/body/body-drawn.glb`);
      const r = await runCmd(absTool('light'), [`${o}/body/body.glb`, `${o}/light.glb`, ...careArgs, `body:skin=body:28000:${side}`, ...eyes], {
        stdout: `${o}/light.log`, stderr: 'stdout',
      });
      if (r.code !== 0) { emitTail(`${o}/light.log`, 5, ctx, true); return 1; }
    } else if (step === 'stand') {
      const stArgs = ['beast', `${o}/light.glb`, rig, `${o}/stood.glb`, tall];
      if (kilos) stArgs.push(`kilos=${kilos}`);
      const st = await runCmd(absTool('weigh'), stArgs, { stdout: `${o}/seen.txt`, stderr: 'stdout' });
      if (st.code === 0) {
        if (brief.jaws === true) {
          const jr = await runCmd(absTool('kit'), ['jaws', `${o}/stood.glb`, `${o}/jawed.glb`], { stdout: `${o}/jaws.txt`, stderr: 'stdout' });
          if (jr.code === 0) mvFile(`${o}/jawed.glb`, `${o}/stood.glb`);
          else good = 2;
          emitFile(`${o}/jaws.txt`, ctx);
        }
        const wHeavy = (side !== 4096 && existsSync(`${o}/body/body-shape.glb`)) ? ['kilobytes=10000', 'graphics=100'] : heavy;
        const lr = await runCmd(absTool('arms'), ['lean', `${o}/stood.glb`, `${o}/${name}.glb`, ...press], { logFile: logOpt(ctx) });
        if (lr.code !== 0) return 1;
        const wr = await runCmd(absTool('arms'), ['weigh', `${o}/${name}.glb`, 'triangles=33000', ...wHeavy], { logFile: logOpt(ctx) });
        if (wr.code !== 0) good = 2;
        if (readTextSafe(`${o}/seen.txt`).includes('NOT GOOD')) good = 2;
        emitFile(`${o}/seen.txt`, ctx);
      } else {
        emitFile(`${o}/seen.txt`, ctx, true);
        cpFile(`${o}/light.glb`, `${o}/${name}.glb`);
        outEmit('It stands there painted, but its bones did not come: the line above says why', ctx);
        good = 2;
      }
    } else {
      outEmit(`there is no step ${step}`, ctx, true);
      return 1;
    }
    recordTime(o, step, from, ctx);
    await stepsBuilt(name, step, from, o, ctx);
  }
  if (args[0] !== 'look' && existsSync(`${o}/${name}.glb`) && typeof brief.wings === 'string' && brief.wings) {
    const w = await runWings(name, [], ctx);
    if (w === 2) good = 2;
    else if (w !== 0) return 1;
  }
  return good;
}

// ---------------------------------------------------------------------------
// beast.sh
// ---------------------------------------------------------------------------
export async function runBeast(name, rawArgs = [], ctx = {}) {
  const args = [...rawArgs];
  let quick = '';
  if (args[0] === 'quick') { quick = '--quick'; args.shift(); }
  const me = `studio/creatures/${name}`;
  const o = `out/beast/${name}`;
  ensureDir(`${o}/trunk`);
  ensureDir(`${o}/head`);

  const brief = readJson(`${me}/brief.json`, {}) || {};
  const tall = brief.tall !== undefined && brief.tall !== null ? String(brief.tall) : '';
  const necks = brief.necks !== undefined && brief.necks !== null ? String(brief.necks) : '';
  if (!tall || !necks) {
    outEmit('brief.json has to say "tall" and "necks"', ctx, true);
    return 1;
  }
  const sizes = [];
  for (const [flag, key] of [['neck', 'neck_long'], ['thick', 'neck_thick'], ['head', 'head_long']]) {
    if (brief[key] !== undefined && brief[key] !== null) sizes.push(`${flag}=${brief[key]}`);
  }

  for (const t of ['spin', 'light', 'kit', 'arms']) {
    await ensureBuilt(`out/${t}`, `studio/bloodlathe/${t}`, [
      `studio/bloodlathe/${t}`, 'studio/bloodlathe/spin', 'studio/bloodlathe/shapes', 'engine/play/moves', 'engine/model',
    ], { logFile: logOpt(ctx) });
  }
  await ensureBuilt('out/fight', 'testing/limbs/heads/try', [
    'testing/limbs', 'engine/play/moves', 'engine/model',
  ], { logFile: logOpt(ctx) });

  let good = 0;
  if (args[0] !== 'look' && existsSync(`${o}/${name}-wingless.glb`)) {
    mvFile(`${o}/${name}-wingless.glb`, `${o}/${name}.glb`);
  }
  let side = 2048;
  let press = [];
  let heavy = ['kilobytes=8000', 'graphics=75'];
  if (hasCloseDrawings(me)) {
    side = 4096;
    press = ['tight'];
    heavy = ['kilobytes=14000', 'graphics=170'];
  }

  const stepsList = args.length > 0 ? args : ['spin', 'close', 'dress', 'light', 'join', 'check'];
  for (const step of stepsList) {
    const from = nowSec();
    await stepsAt(name, step, ctx);
    if (step === 'look' || step === 'spin') {
      for (const n of ['trunk', 'head']) {
        cpFile(`${me}/source/${n}.png`, `${o}/${n}/body.png`);
        cpFile(`${me}/source/${n}.png`, `${o}/${n}/body-paint.png`);
        removeFile(`${o}/${n}/body-normal.png`);
        if (existsSync(`${me}/source/${n}-normal.png`)) cpFile(`${me}/source/${n}-normal.png`, `${o}/${n}/body-normal.png`);
      }
      if (existsSync(`${me}/source/eyes.json`)) cpFile(`${me}/source/eyes.json`, `${o}/head/eyes.json`);
      if (step === 'look') {
        for (const n of ['trunk', 'head']) {
          outEmit(`${n}:`, ctx);
          const e = n === 'trunk' ? ['--no-eyes'] : [];
          const r = await runCmd(absTool('spin'), [`${o}/${n}`, '--look', ...e, '--straight', '--unturned', '--level'], { logFile: logOpt(ctx) });
          if (r.code !== 0) good = 2;
        }
        continue;
      }
      removeFile(`${o}/trunk/body-drawn.glb`);
      const qArg = quick ? [quick] : [];
      const [ra, rb] = await Promise.all([
        runCmd(absTool('spin'), [`${o}/trunk`, '--tall', tall, ...qArg, '--no-eyes', '--straight', '--unturned', '--level'], { stdout: `${o}/trunk/log`, stderr: 'stdout' }),
        runCmd(absTool('spin'), [`${o}/head`, '--tall', '1', ...qArg, '--straight', '--unturned', '--level'], { stdout: `${o}/head/log`, stderr: 'stdout' }),
      ]);
      if (ra.code !== 0) { emitTail(`${o}/trunk/log`, 5, ctx, true); return 1; }
      if (rb.code !== 0) { emitTail(`${o}/head/log`, 5, ctx, true); return 1; }
      emitTail(`${o}/trunk/log`, 2, ctx);
      emitTail(`${o}/head/log`, 3, ctx);
    } else if (step === 'close') {
      if (side !== 4096) {
        outEmit(`not drawn again in fine detail yet: .\\bloodlathe.cmd sharpen ${name}`, ctx);
        continue;
      }
      const c = await runSharp(name, 'lay', '', ctx);
      if (c === 2) good = 2;
      else if (c !== 0) return 1;
    } else if (step === 'dress') {
      for (const n of ['neck', 'neck-normal', 'tail', 'tail-normal', 'fin', 'head']) {
        removeFile(`${o}/${n}.png`);
        if (existsSync(`${me}/source/${n}.png`)) cpFile(`${me}/source/${n}.png`, `${o}/${n}.png`);
      }
      const r = await runCmd(absTool('kit'), ['dress', o, necks, ...sizes], { stdout: `${o}/care.txt`, stderr: 'inherit' });
      if (r.code !== 0) return 1;
    } else if (step === 'light') {
      const headBuf = existsSync(`${o}/head-heavy.glb`) ? readFileSync(`${o}/head-heavy.glb`) : Buffer.alloc(0);
      const eyes = [];
      for (const e of ['eye-left', 'eye-right']) {
        if (headBuf.includes(`"${e}"`)) eyes.push(`${e}:eye=${e}:60:128`);
      }
      const careWords = splitWords(readTextSafe(`${o}/care.txt`));
      const [ra, rb] = await Promise.all([
        runCmd(absTool('light'), [`${o}/trunk-heavy.glb`, `${o}/trunk.glb`, `body:skin=body:8000:${side}`], { stdout: `${o}/light-trunk.log`, stderr: 'stdout' }),
        runCmd(absTool('light'), [`${o}/head-heavy.glb`, `${o}/head.glb`, ...careWords, 'body:skin=body:2200:2048', ...eyes], { stdout: `${o}/light-head.log`, stderr: 'stdout' }),
      ]);
      if (ra.code !== 0) { emitTail(`${o}/light-trunk.log`, 5, ctx, true); return 1; }
      if (rb.code !== 0) { emitTail(`${o}/light-head.log`, 5, ctx, true); return 1; }
    } else if (step === 'join') {
      const j = await runCmd(absTool('kit'), ['join', o, necks, `${o}/full.glb`, `${me}/brief.json`, ...sizes], { logFile: logOpt(ctx) });
      if (j.code !== 0) return 1;
      const lr = await runCmd(absTool('arms'), ['lean', `${o}/full.glb`, `${o}/${name}.glb`, ...press], { logFile: logOpt(ctx) });
      if (lr.code !== 0) return 1;
      const wr = await runCmd(absTool('arms'), ['weigh', `${o}/${name}.glb`, 'triangles=33000', ...heavy], { logFile: logOpt(ctx) });
      if (wr.code !== 0) good = 2;
    } else if (step === 'check') {
      const ck = await runCmd(absTool('kit'), ['check', `${o}/${name}.glb`], { stdout: `${o}/seen.txt`, stderr: 'inherit' });
      if (ck.code !== 0) good = 2;
      const ft = await runCmd(absTool('fight'), [`${o}/${name}.glb`], { stdout: `${o}/seen.txt`, appendStdout: true, stderr: 'inherit' });
      if (ft.code !== 0) good = 2;
      emitFile(`${o}/seen.txt`, ctx);
    } else {
      outEmit(`there is no step ${step}`, ctx, true);
      return 1;
    }
    recordTime(o, step, from, ctx);
    await stepsBuilt(name, step, from, o, ctx);
  }
  if (args[0] !== 'look' && existsSync(`${o}/${name}.glb`) && typeof brief.wings === 'string' && brief.wings) {
    const w = await runWings(name, [], ctx);
    if (w === 2) good = 2;
    else if (w !== 0) return 1;
  }
  return good;
}

// ---------------------------------------------------------------------------
// snake.sh
// ---------------------------------------------------------------------------
export async function runSnake(name, rawArgs = [], ctx = {}) {
  const args = [...rawArgs];
  let quick = '';
  if (args[0] === 'quick') { quick = '--quick'; args.shift(); }
  const me = `studio/creatures/${name}`;
  const o = `out/beast/${name}`;
  ensureDir(`${o}/head`);

  const brief = readJson(`${me}/brief.json`, {}) || {};
  const snake = typeof brief.snake === 'string' ? brief.snake : '';
  if (!snake) {
    outEmit('brief.json has to say "snake": "long=4 slim=26"', ctx, true);
    return 1;
  }

  for (const t of ['spin', 'light', 'kit', 'arms']) {
    await ensureBuilt(`out/${t}`, `studio/bloodlathe/${t}`, [
      `studio/bloodlathe/${t}`, 'studio/bloodlathe/spin', 'studio/bloodlathe/shapes', 'engine/play/moves', 'engine/model',
      'testing/limbs/slither', 'testing/limbs/snake.blood',
    ], { logFile: logOpt(ctx) });
  }

  let good = 0;
  const stepsList = args.length > 0 ? args : ['spin', 'dress', 'light', 'join', 'check'];
  for (const step of stepsList) {
    const from = nowSec();
    await stepsAt(name, step, ctx);
    if (step === 'look' || step === 'spin') {
      cpFile(`${me}/source/head.png`, `${o}/head/body.png`);
      cpFile(`${me}/source/head.png`, `${o}/head/body-paint.png`);
      removeFile(`${o}/head/body-normal.png`);
      if (existsSync(`${me}/source/head-normal.png`)) cpFile(`${me}/source/head-normal.png`, `${o}/head/body-normal.png`);
      if (existsSync(`${me}/source/eyes.json`)) cpFile(`${me}/source/eyes.json`, `${o}/head/eyes.json`);
      if (step === 'look') {
        const r = await runCmd(absTool('spin'), [`${o}/head`, '--look', '--straight', '--unturned', '--level'], { logFile: logOpt(ctx) });
        if (r.code !== 0) good = 2;
        continue;
      }
      const qArg = quick ? [quick] : [];
      const r = await runCmd(absTool('spin'), [`${o}/head`, '--tall', '1', ...qArg, '--straight', '--unturned', '--level'], { stdout: `${o}/head/log`, stderr: 'stdout' });
      if (r.code !== 0) { emitTail(`${o}/head/log`, 5, ctx, true); return 1; }
      emitTail(`${o}/head/log`, 3, ctx);
    } else if (step === 'dress') {
      for (const n of ['middle', 'middle-normal', 'tail', 'tail-normal', 'head']) {
        removeFile(`${o}/${n}.png`);
        if (existsSync(`${me}/source/${n}.png`)) cpFile(`${me}/source/${n}.png`, `${o}/${n}.png`);
      }
      const r = await runCmd(absTool('kit'), ['coil-dress', o], { stdout: `${o}/care.txt`, stderr: 'inherit' });
      if (r.code !== 0) return 1;
    } else if (step === 'light') {
      const headBuf = existsSync(`${o}/head-heavy.glb`) ? readFileSync(`${o}/head-heavy.glb`) : Buffer.alloc(0);
      const eyes = [];
      for (const e of ['eye-left', 'eye-right']) {
        if (headBuf.includes(`"${e}"`)) eyes.push(`${e}:eye=${e}:300:256`);
      }
      const careWords = splitWords(readTextSafe(`${o}/care.txt`));
      const r = await runCmd(absTool('light'), [`${o}/head-heavy.glb`, `${o}/head.glb`, ...careWords, 'body:skin=body:9000:2048', ...eyes], { stdout: `${o}/light-head.log`, stderr: 'stdout' });
      if (r.code !== 0) { emitTail(`${o}/light-head.log`, 5, ctx, true); return 1; }
    } else if (step === 'join') {
      const j = await runCmd(absTool('kit'), ['coil', o, `${o}/full.glb`, ...splitWords(snake), `brief=${me}/brief.json`], { logFile: logOpt(ctx) });
      if (j.code !== 0) return 1;
      const lr = await runCmd(absTool('arms'), ['lean', `${o}/full.glb`, `${o}/${name}.glb`], { logFile: logOpt(ctx) });
      if (lr.code !== 0) return 1;
      const wr = await runCmd(absTool('arms'), ['weigh', `${o}/${name}.glb`, 'triangles=20000', 'kilobytes=8000', 'graphics=75'], { logFile: logOpt(ctx) });
      if (wr.code !== 0) good = 2;
    } else if (step === 'check') {
      const ck = await runCmd(absTool('kit'), ['check', `${o}/${name}.glb`], { stdout: `${o}/seen.txt`, stderr: 'inherit' });
      if (ck.code !== 0) good = 2;
      emitFile(`${o}/seen.txt`, ctx);
    } else {
      outEmit(`there is no step ${step}`, ctx, true);
      return 1;
    }
    recordTime(o, step, from, ctx);
    await stepsBuilt(name, step, from, o, ctx);
  }
  return good;
}

// ---------------------------------------------------------------------------
// pieces.sh (chain + crawler)
// ---------------------------------------------------------------------------
export async function runPieces(name, rawArgs = [], ctx = {}) {
  const args = [...rawArgs];
  let quick = '';
  if (args[0] === 'quick') { quick = '--quick'; args.shift(); }
  const me = `studio/creatures/${name}`;
  const o = `out/beast/${name}`;
  ensureDir(o);

  const brief = readJson(`${me}/brief.json`, {}) || {};
  const chain = typeof brief.chain === 'string' ? brief.chain : '';

  for (const t of ['spin', 'light', 'kit', 'arms']) {
    await ensureBuilt(`out/${t}`, `studio/bloodlathe/${t}`, [
      `studio/bloodlathe/${t}`, 'studio/bloodlathe/spin', 'studio/bloodlathe/shapes', 'engine/play/moves', 'engine/model',
    ], { logFile: logOpt(ctx) });
  }
  await ensureBuilt('out/walk', 'testing/limbs/walker/try', [
    'testing/limbs', 'engine/model',
  ], { logFile: logOpt(ctx) });

  const isRound = chain.includes('round=');
  const want = (p) => {
    if (p === 'segment') return isRound ? '12000:2048' : '1500:2048';
    if (p === 'skull') return '6000:1536';
    if (p === 'claw') return '1600:1024';
    if (p === 'leg') return isRound ? '1200:1024' : '560:1024';
    if (p === 'tail') return '2600:512';
    return '700:512';
  };
  const ways = (p) => (p === 'tank' || p === 'pod') ? ['--unturned', '--plain'] : ['--straight', '--unturned', '--level'];
  const all = ['segment', 'skull', 'claw', 'leg', 'tail', 'tank', 'pod'].filter((n) => existsSync(`${me}/source/${n}.png`));
  const onlyList = process.env.ONLY ? splitWords(process.env.ONLY) : all;

  let good = 0;
  const stepsList = args.length > 0 ? args : ['spin', 'light', 'join', 'check'];
  for (const step of stepsList) {
    const from = nowSec();
    await stepsAt(name, step, ctx);
    if (step === 'look' || step === 'spin') {
      if (step === 'look') {
        for (const n of onlyList) {
          ensureDir(`${o}/${n}`);
          cpFile(`${me}/source/${n}.png`, `${o}/${n}/body.png`);
          cpFile(`${me}/source/${n}.png`, `${o}/${n}/body-paint.png`);
          removeFile(`${o}/${n}/body-normal.png`);
          if (existsSync(`${me}/source/${n}-normal.png`)) cpFile(`${me}/source/${n}-normal.png`, `${o}/${n}/body-normal.png`);
          outEmit(`${n}:`, ctx);
          const r = await runCmd(absTool('spin'), [`${o}/${n}`, '--look', '--no-eyes', ...ways(n)], { logFile: logOpt(ctx) });
          if (r.code !== 0) good = 2;
        }
        continue;
      }
      const qArg = quick ? [quick] : [];
      const results = await Promise.all(onlyList.map(async (n) => {
        ensureDir(`${o}/${n}`);
        cpFile(`${me}/source/${n}.png`, `${o}/${n}/body.png`);
        cpFile(`${me}/source/${n}.png`, `${o}/${n}/body-paint.png`);
        removeFile(`${o}/${n}/body-normal.png`);
        if (existsSync(`${me}/source/${n}-normal.png`)) cpFile(`${me}/source/${n}-normal.png`, `${o}/${n}/body-normal.png`);
        const r = await runCmd(absTool('spin'), [`${o}/${n}`, '--tall', '1', ...qArg, '--no-eyes', ...ways(n)], { stdout: `${o}/${n}/log`, stderr: 'stdout' });
        return { n, code: r.code };
      }));
      for (const { n, code } of results) {
        if (code !== 0) {
          outEmit(`${n}:`, ctx);
          emitTail(`${o}/${n}/log`, 5, ctx);
          good = 1;
        }
      }
      if (good !== 0) return 1;
    } else if (step === 'light') {
      for (const n of all) {
        const r = await runCmd(absTool('light'), [`${o}/${n}/body.glb`, `${o}/${n}.glb`, `${n}:metal=body:${want(n)}`], { stdout: `${o}/${n}/light.log`, stderr: 'stdout' });
        if (r.code !== 0) {
          outEmit(`${n}:`, ctx);
          emitTail(`${o}/${n}/light.log`, 5, ctx);
          return 1;
        }
      }
    } else if (step === 'join') {
      const j = await runCmd(absTool('kit'), ['chain', o, `${o}/full.glb`, ...splitWords(chain)], { logFile: logOpt(ctx) });
      if (j.code !== 0) return 1;
      const lr = await runCmd(absTool('arms'), ['lean', `${o}/full.glb`, `${o}/${name}.glb`], { logFile: logOpt(ctx) });
      if (lr.code !== 0) return 1;
      const wr = await runCmd(absTool('arms'), ['weigh', `${o}/${name}.glb`, 'triangles=60000', 'kilobytes=12000', 'graphics=110'], { logFile: logOpt(ctx) });
      if (wr.code !== 0) good = 2;
    } else if (step === 'check') {
      const ck = await runCmd(absTool('kit'), ['check', `${o}/${name}.glb`], { stdout: `${o}/seen.txt`, stderr: 'inherit' });
      if (ck.code !== 0) good = 2;
      const wk = await runCmd(absTool('walk'), [`${o}/${name}.glb`], { stdout: `${o}/seen.txt`, appendStdout: true, stderr: 'inherit' });
      if (wk.code !== 0) good = 2;
      emitFile(`${o}/seen.txt`, ctx);
    } else {
      outEmit(`there is no step ${step}`, ctx, true);
      return 1;
    }
    recordTime(o, step, from, ctx);
    await stepsBuilt(name, step, from, o, ctx);
  }
  return good;
}

// ---------------------------------------------------------------------------
// from.sh
// ---------------------------------------------------------------------------
export async function runFrom(name, picture, line, kindArg = '', ctx = {}) {
  if (!name || /[^a-z0-9-]/.test(name)) {
    outEmit('a name of small letters, digits and hyphens', ctx, true);
    return 1;
  }
  const me = `studio/creatures/${name}`;
  let kind = kindArg;
  if (existsSync(`${me}/brief.json`)) {
    const kr = await runCmd(process.execPath, [SKELETONS_MJS, 'kind', me], { captureStdout: true, stderr: 'inherit' });
    kind = kr.stdout.trim();
  } else {
    if (!kind) {
      const cr = await runCmd(process.execPath, [SKELETONS_MJS, 'choose', picture, line], { captureStdout: true, stderr: 'inherit' });
      if (cr.code !== 0) return cr.code;
      kind = cr.stdout.trim();
    }
    const br = kind === 'person'
      ? await runCmd(process.execPath, [BRIEF_MJS, me, picture, line], { logFile: logOpt(ctx) })
      : await runCmd(process.execPath, [BODIES_MJS, kind, me, picture, line], { logFile: logOpt(ctx) });
    if (br.code !== 0) return br.code;
    await stepsSay(name, `The picture is read. What was seen in it stands in ${me}/brief.json`);
  }
  if (kind === 'prop') {
    outEmit('It is a thing without bones: studio/bloodlathe/prop.sh', ctx, true);
    return 1;
  }
  const quick = Boolean(process.env.QUICK);
  const sr = await runCmd(process.execPath, [SHEETS_MJS, me, quick ? 'quick' : 'all'], { logFile: logOpt(ctx) });
  if (sr.code !== 0 && !quick) return sr.code;
  const qArgs = quick ? ['quick'] : [];
  if (kind === 'beast') return runBeast(name, qArgs, ctx);
  if (kind === 'animal' || kind === 'fish') return runAnimal(name, qArgs, ctx);
  if (kind === 'snake') return runSnake(name, qArgs, ctx);
  if (kind === 'chain' || kind === 'crawler') return runPieces(name, qArgs, ctx);
  return runFigure(name, qArgs, ctx);
}
