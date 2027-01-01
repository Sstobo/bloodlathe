#!/usr/bin/env node
// Native cross-platform Node.js CLI entrypoint for Bloodlathe (mirrors `./bloodlathe`).
// On Windows, invoked via `.\bloodlathe.cmd` or `.\bloodlathe.ps1`.
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  IS_WIN,
  REPO_ROOT,
  ensureDir,
  filesEqual,
  findBloodBin,
  fileHasSkins,
  readJson,
  removeFile,
  runCmd,
  writeText,
} from './tools/win/env.mjs';
import { runTurn } from './tools/turn.mjs';
import {
  runAnimal,
  runBeast,
  runExplode,
  runFar,
  runFigure,
  runFourarms,
  runFrom,
  runMaterials,
  runPieces,
  runProp,
  runSharp,
  runSnake,
  runWings,
} from './tools/win/pipeline.mjs';

const cdFrom = process.cwd();
process.chdir(REPO_ROOT);

const SCRIPTS = 'studio/bloodlathe/skill/scripts';
const CLI = IS_WIN ? '.\\bloodlathe.cmd' : './bloodlathe';

function stop(msg, code = 1) {
  process.stderr.write(`${msg}\n`);
  process.exit(code);
}

function absPath(p) {
  return resolve(cdFrom, p);
}

function named(n) {
  if (!n || /[^a-z0-9-]/.test(n)) {
    stop('Give the character a name of small letters, digits and hyphens');
  }
}

function bodyOf(n) {
  const b = readJson(`studio/creatures/${n}/brief.json`, {}) || {};
  if (typeof b.snake === 'string') return 'snake';
  if (b.beast && typeof b.beast === 'object') return 'beast';
  if (b.swims === true) return 'fish';
  if (typeof b.animal === 'string') return 'animal';
  if (b.rigid === true) return 'prop';
  if (typeof b.chain === 'string') return 'chain';
  return 'figure';
}

function placeOf(n) {
  const b = bodyOf(n);
  if (b === 'figure') return `out/figure/${n}`;
  if (b === 'prop') return `out/prop/${n}`;
  return `out/beast/${n}`;
}

function known(n) {
  named(n);
  if (!existsSync(`studio/creatures/${n}/brief.json`)) {
    stop(`There is no character "${n}" yet. Begin with: ${CLI} start ${n} PICTURE.png "who it is" ANSWERS.json`);
  }
}

function ready() {
  if (!findBloodBin()) {
    stop(`Run ${CLI} setup first`);
  }
}

async function missingSheets(n, which = 'quick') {
  const r = await runCmd(process.execPath, [`${SCRIPTS}/sheets.mjs`, `studio/creatures/${n}`, which, '--dry'], {
    captureStdout: true, stderr: 'ignore',
  });
  return r.stdout.split(/\r?\n/)
    .map((l) => /^== ([^ ]+) /.exec(l)?.[1])
    .filter(Boolean);
}

async function fineSheets(n) {
  const r = await runCmd(process.execPath, [`${SCRIPTS}/close.mjs`, `studio/creatures/${n}`, '--dry'], {
    captureStdout: true, stderr: 'ignore',
  });
  return r.stdout.split(/\r?\n/)
    .map((l) => /^== ([^ ]+) /.exec(l)?.[1])
    .filter(Boolean);
}

async function hasPainter() {
  const { findCodex } = await import('./tools/art/chatgpt.mjs');
  return Boolean(findCodex());
}

async function runBodyPipeline(name, args, ctx) {
  const b = bodyOf(name);
  if (b === 'beast') return runBeast(name, args, ctx);
  if (b === 'snake') return runSnake(name, args, ctx);
  if (b === 'animal' || b === 'fish') return runAnimal(name, args, ctx);
  if (b === 'chain') return runPieces(name, args, ctx);
  if (b === 'prop') return runProp(name, args, ctx);
  return runFigure(name, args, ctx);
}

async function begun(name) {
  ensureDir('out/steps');
  writeText(`out/steps/${name}.log`, '');
  await runCmd(process.execPath, [`${SCRIPTS}/result.mjs`, 'begin', placeOf(name)], { stdout: 'inherit', stderr: 'inherit' });
}

let beatTimer = null;
let toldWho = null;
let toldEnded = false;

function startBeats(who) {
  if (beatTimer || process.env.BEAT) return;
  ensureDir('out/steps');
  const aliveFile = `out/steps/${who}.alive`;
  writeText(aliveFile, '');
  let n = 0;
  beatTimer = setInterval(() => {
    try { writeFileSync(aliveFile, ''); } catch { /* ignore */ }
    n++;
    if (n % 12 === 0) {
      let last = '';
      try {
        const lines = readFileSync(`out/steps/${who}.log`, 'utf8').split(/\r?\n/).filter((l) => /^[a-z]+ \.\.\. /.test(l));
        last = lines.at(-1) || '';
      } catch { /* ignore */ }
      process.stderr.write(`  still at work after ${n / 12} min: ${last}\n`);
    }
  }, 5000);
  beatTimer.unref?.();
}

function stopBeats(who) {
  if (beatTimer) {
    clearInterval(beatTimer);
    beatTimer = null;
  }
  if (who) removeFile(`out/steps/${who}.alive`);
}

async function told(who) {
  toldWho = who;
  toldEnded = false;
  startBeats(who);
  await runCmd(process.execPath, [`${SCRIPTS}/steps.mjs`, 'begin', who, String(process.pid)], { stdout: 'inherit', stderr: 'inherit' });
  const onExit = () => {
    if (toldWho && !toldEnded) {
      stopBeats(toldWho);
    }
  };
  process.once('exit', onExit);
  process.once('SIGINT', () => {
    stopBeats(toldWho);
    process.exit(130);
  });
  process.once('SIGTERM', () => {
    stopBeats(toldWho);
    process.exit(143);
  });
  console.log(`To see each step as it comes, and show it to the user, run beside this: ${CLI} watch ${who}`);
}

async function endTold(who, code, model = '', msg = '') {
  toldEnded = true;
  stopBeats(who);
  const args = [`${SCRIPTS}/steps.mjs`, 'end', who, String(code), model];
  if (msg) args.push(msg);
  await runCmd(process.execPath, args, { stdout: 'inherit', stderr: 'inherit' }).catch(() => {});
}

async function keep(name) {
  ensureDir('out');
  writeText('out/began', '');
  const f = `${placeOf(name)}/${name}.glb`;
  if (!existsSync(f)) return;
  ensureDir('out/kept');
  let n = 1;
  while (existsSync(`out/kept/${name}-${n}.glb`) && !filesEqual(f, `out/kept/${name}-${n}.glb`)) n++;
  if (!existsSync(`out/kept/${name}-${n}.glb`)) {
    copyFileSync(f, `out/kept/${name}-${n}.glb`);
    const pf = f.replace(/\.glb$/, '-pieces.glb');
    if (existsSync(pf)) copyFileSync(pf, `out/kept/${name}-${n}-pieces.glb`);
  }
  if (bodyOf(name) !== 'prop') {
    await runMaterials(name, 'off', {});
  }
}

async function surface(name) {
  if (bodyOf(name) === 'prop') return;
  const since = Math.floor(Date.now() / 1000);
  const c = await runMaterials(name, '', {});
  if (c === 0) {
    // ok
  } else if (c === 2) {
    console.log(`Something it is made of was found nowhere, above. Look at ${placeOf(name)}/materials-seen.png, mend its colour or its places in studio/creatures/${name}/materials.json, then: ${CLI} materials ${name}`);
  } else {
    console.log('Its surface stays as it was built: the lines above say why');
    return;
  }
  if (existsSync(`studio/creatures/${name}/materials.json`)) {
    await runCmd(process.execPath, [`${SCRIPTS}/steps.mjs`, 'built', name, 'materials', String(since), placeOf(name)], {
      stdout: 'inherit', stderr: 'inherit',
    }).catch(() => {});
  } else {
    console.log(`Nobody said what it is made of, so metal, cloth and leather shine alike. Look at it and say so, no drawing needed: ${CLI} materials ${name}`);
  }
}

async function pieces(name, ctx) {
  if (bodyOf(name) === 'prop') {
    console.log("A thing without bones doesn't come apart into pieces");
    return { cut: 0, unfinished: '' };
  }
  const since = Math.floor(Date.now() / 1000);
  const cut = await runExplode(name, [], ctx);
  if (cut !== 0) {
    const unfinished = `NOT FINISHED: its pieces aren't right, so it can't be blown up as it should. The lines above say why. Mend that, then: ${CLI} explode ${name}. The model itself is there: show it to the user, and tell them`;
    console.log(unfinished);
    return { cut, unfinished };
  }
  await runCmd(process.execPath, [`${SCRIPTS}/steps.mjs`, 'built', name, 'explode', String(since), placeOf(name)], {
    stdout: 'inherit', stderr: 'inherit',
  }).catch(() => {});
  return { cut: 0, unfinished: '' };
}

async function cameNote(name, code, cmdName, cutCode) {
  const r = await runCmd(process.execPath, [
    `${SCRIPTS}/result.mjs`, 'note', name, placeOf(name), String(code), `out/steps/${name}.log`, cmdName, String(cutCode),
  ], { captureStdout: true, stderr: 'ignore' });
  return r.stdout.trim();
}

async function failed(name, code, cmdName) {
  const came = await cameNote(name, code, cmdName, 0);
  if (came) process.stderr.write(`${came}\n`);
  await endTold(name, code, '', came);
  process.exit(code);
}

async function shown(name, code, modelPath, cmdName) {
  const beganMtime = existsSync('out/began') ? statSync('out/began').mtimeMs : 0;
  const freshModel = existsSync(modelPath) && statSync(modelPath).mtimeMs > beganMtime;
  if (code !== 0 && !(code === 2 && freshModel)) {
    if (existsSync(modelPath)) await surface(name).catch(() => {});
    await failed(name, code, cmdName);
  }
  if (!existsSync(modelPath)) {
    await failed(name, code, cmdName);
  }
  console.log(`Built: ${modelPath}`);
  if (code !== 0) console.log('The checks made remarks, above. Show the user the model all the same');
  let bones = '';
  if (bodyOf(name) !== 'prop' && !fileHasSkins(modelPath)) {
    bones = "It came out WITHOUT BONES, so it can't move: the lines above say why. Tell the user";
    console.log(bones);
  }
  await surface(name);
  const { cut, unfinished } = await pieces(name, { logFile: `out/steps/${name}.log` });
  const came = await cameNote(name, code, cmdName, cut);
  const showRes = await runCmd(process.execPath, ['stage/show.mjs', name], { captureStdout: true, stderr: 'inherit' });
  const see = showRes.stdout.trim();
  if (see) console.log(see);
  if (came) console.log(came);
  const end = unfinished ? 3 : 0;
  const summary = [see, came, bones, unfinished].filter(Boolean).join('\n');
  await endTold(name, end, modelPath, summary);
  process.exit(end);
}

function findNewerFile(dir, thanMs) {
  if (!existsSync(dir)) return false;
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    let entries = [];
    try { entries = readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const full = join(cur, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.name !== 'character.json' && e.name !== 'materials.json') {
        try {
          if (statSync(full).mtimeMs > thanMs) return true;
        } catch { /* ignore */ }
      }
    }
  }
  return false;
}

function printHelp() {
  try {
    const lines = readFileSync(resolve(REPO_ROOT, 'bloodlathe'), 'utf8').split(/\r?\n/);
    const out = [];
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].startsWith('set ')) break;
      if (lines[i].startsWith('#')) out.push(lines[i].replace(/^# ?/, ''));
    }
    const text = out.join('\n');
    console.log(IS_WIN ? text.replaceAll('./bloodlathe', '.\\bloodlathe.cmd') : text);
  } catch {
    console.log(`${CLI} setup|make|fast|skeletons|questions|start|orders|shape|check|build|better|sharpen|closer|materials|wings|fourarms|explode|far|result|show|watch|legs|next`);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0] || 'help';
  const rest = argv.slice(1);

  switch (cmd) {
    case 'setup': {
      if (IS_WIN) {
        const needs1 = await runCmd('pwsh', ['-NoProfile', '-File', 'tools/blood/needs.ps1']);
        if (needs1.code !== 0) process.exit(1);
        const setup = await runCmd('pwsh', ['-NoProfile', '-File', 'tools/blood/setup.ps1']);
        if (setup.code !== 0) process.exit(setup.code);
        const needs2 = await runCmd('pwsh', ['-NoProfile', '-File', 'tools/blood/needs.ps1', '-After']);
        if (needs2.code !== 0) process.exit(1);
      } else {
        const n1 = await runCmd('sh', ['tools/blood/needs.sh']);
        if (n1.code !== 0) process.exit(1);
        await runCmd('sh', ['tools/blood/setup.sh']);
        const n2 = await runCmd('sh', ['tools/blood/needs.sh', 'after']);
        if (n2.code !== 0) process.exit(1);
      }
      const blood = findBloodBin() || (IS_WIN ? 'blood.exe' : 'blood');
      const pf = await runCmd(blood, ['pkg', 'fetch'], { gitLf: true });
      if (pf.code !== 0) process.exit(pf.code);
      const outBin = IS_WIN ? 'out/spin.exe' : 'out/spin';
      const b = await runTurn([blood, 'build', 'studio/bloodlathe/spin', '-o', outBin], { cwd: REPO_ROOT });
      if (b.code !== 0) process.exit(b.code);
      console.log('Ready. Now it needs a picture of a character: ask the user for one');
      break;
    }

    case 'make': {
      ready();
      if (rest.length !== 3 && rest.length !== 4) {
        stop(`${CLI} make NAME PICTURE.png "who it is" [person|animal|fish|beast|snake|crawler|chain|prop]`);
      }
      const [name, pic, desc] = rest;
      named(name);
      await told(name);
      let kind = rest[3];
      if (!kind) {
        if (existsSync(`studio/creatures/${name}/brief.json`)) {
          const kr = await runCmd(process.execPath, [`${SCRIPTS}/skeletons.mjs`, 'kind', `studio/creatures/${name}`], { captureStdout: true, stderr: 'inherit' });
          kind = kr.stdout.trim();
        } else {
          const cr = await runCmd(process.execPath, [`${SCRIPTS}/skeletons.mjs`, 'choose', absPath(pic), desc], { captureStdout: true, stderr: 'inherit' });
          if (cr.code !== 0) process.exit(cr.code);
          kind = cr.stdout.trim();
        }
      }
      if (!['person', 'animal', 'fish', 'beast', 'snake', 'crawler', 'chain', 'prop'].includes(kind)) {
        stop(`BODY is person, animal, fish, beast, snake, crawler, chain or prop. Which one? ${CLI} skeletons`);
      }
      if (kind === 'prop') {
        const me = `studio/creatures/${name}`;
        if (!existsSync(`${me}/brief.json`)) {
          await runCmd(process.execPath, [`${SCRIPTS}/bodies.mjs`, 'prop', me, absPath(pic), desc]);
        }
        await runCmd(process.execPath, [`${SCRIPTS}/sheets.mjs`, me, 'all']);
        if (!existsSync(`${me}/prop.json`)) {
          process.argv = [process.argv[0], process.argv[1], 'next', name];
          await main();
          return;
        }
        await keep(name);
        await begun(name);
        const code = await runProp(name, [], { logFile: `out/steps/${name}.log` });
        await shown(name, code, `${placeOf(name)}/${name}.glb`, 'build');
        return;
      }
      await keep(name);
      await begun(name);
      process.env.QUICK = '1';
      const code = await runFrom(name, absPath(pic), desc, kind, { logFile: `out/steps/${name}.log` });
      await shown(name, code, `${placeOf(name)}/${name}.glb`, 'make');
      break;
    }

    case 'fast': {
      ready();
      if (rest.length < 2) {
        stop(`${CLI} fast NAME "who it is, with build, clothes and colours" [PICTURE.png] [tall=1.8] [kilos=80] [arms=man|woman] [moves=sword] [walks=weary] [face]`);
      }
      const [name, line, ...rawWords] = rest;
      named(name);
      const me = `studio/creatures/${name}`;
      const words = rawWords.map((w) => (!w.includes('=') && /\.png$/i.test(w) ? absPath(w) : w));
      const fr = await runCmd(process.execPath, [`${SCRIPTS}/fast.mjs`, me, line, ...words]);
      if (fr.code !== 0) process.exit(fr.code);
      const miss = await missingSheets(name, 'quick');
      if (miss.length > 0 && !(await hasPainter())) {
        process.argv = [process.argv[0], process.argv[1], 'next', name];
        await main();
        return;
      }
      await told(name);
      const sh = await runCmd(process.execPath, [`${SCRIPTS}/sheets.mjs`, me, 'quick']);
      if (sh.code !== 0) stop('The drawing did not come. Run the same command again');
      await keep(name);
      await begun(name);
      const code = await runBodyPipeline(name, bodyOf(name) === 'prop' ? [] : ['quick'], { logFile: `out/steps/${name}.log` });
      await shown(name, code, `${placeOf(name)}/${name}.glb`, 'build');
      break;
    }

    case 'skeletons': {
      const r = await runCmd(process.execPath, [`${SCRIPTS}/skeletons.mjs`]);
      process.exit(r.code);
      break;
    }

    case 'questions': {
      const kind = rest[0] || '';
      if (!kind || kind === 'person') {
        const r = await runCmd(process.execPath, [`${SCRIPTS}/brief.mjs`, '--ask']);
        process.exit(r.code);
      } else if (['animal', 'fish', 'beast', 'snake', 'crawler', 'chain', 'prop'].includes(kind)) {
        const r = await runCmd(process.execPath, [`${SCRIPTS}/bodies.mjs`, kind, '--ask']);
        process.exit(r.code);
      } else {
        stop(`${CLI} questions, or questions animal, fish, beast, snake, crawler, chain or prop`);
      }
      break;
    }

    case 'start': {
      if (rest.length !== 4) {
        stop(`${CLI} start NAME PICTURE.png "who it is" ANSWERS.json`);
      }
      const [name, pic, desc, answersFile] = rest;
      named(name);
      const shape = (readJson(absPath(answersFile), {}) || {}).shape ?? '';
      const scriptArgs = ['animal', 'fish', 'beast', 'snake', 'crawler', 'chain', 'prop'].includes(shape)
        ? [`${SCRIPTS}/bodies.mjs`, shape, `studio/creatures/${name}`, absPath(pic), desc, '--answers', absPath(answersFile)]
        : [`${SCRIPTS}/brief.mjs`, `studio/creatures/${name}`, absPath(pic), desc, '--answers', absPath(answersFile)];
      const r = await runCmd(process.execPath, scriptArgs);
      if (r.code !== 0) process.exit(r.code);
      process.argv = [process.argv[0], process.argv[1], 'next', name];
      await main();
      break;
    }

    case 'orders': {
      const name = rest[0] || '';
      known(name);
      const sheets = rest.length > 1 ? rest.slice(1) : ['quick'];
      const r = await runCmd(process.execPath, [`${SCRIPTS}/sheets.mjs`, `studio/creatures/${name}`, ...sheets, '--dry']);
      process.exit(r.code);
      break;
    }

    case 'shape': {
      const name = rest[0] || '';
      known(name);
      if (!['figure', 'animal', 'fish'].includes(bodyOf(name))) {
        stop('Only of a person, an animal or a fish is the whole body drawn first. The parts of this one are drawn by themselves');
      }
      const me = `studio/creatures/${name}`;
      let sArgs;
      if (!rest[1]) sArgs = ['look', me];
      else if (rest[1] === 'good') sArgs = ['good', me];
      else sArgs = ['again', me, rest[1], ...(rest[2] ? ['--anyway'] : [])];
      const r = await runCmd(process.execPath, [`${SCRIPTS}/shape.mjs`, ...sArgs]);
      process.exit(r.code);
      break;
    }

    case 'check': {
      ready();
      const name = rest[0] || '';
      known(name);
      const code = await runBodyPipeline(name, ['look'], {});
      process.exit(code);
      break;
    }

    case 'build': {
      ready();
      const name = rest[0] || '';
      known(name);
      if (bodyOf(name) === 'prop' && !existsSync(`studio/creatures/${name}/prop.json`)) {
        stop(`Measure it first: studio/creatures/${name}/prop.json, see docs/props.md`);
      }
      await told(name);
      await keep(name);
      await begun(name);
      const steps = rest.length > 1 ? rest.slice(1) : (bodyOf(name) === 'prop' ? [] : ['quick']);
      const code = await runBodyPipeline(name, steps, { logFile: `out/steps/${name}.log` });
      await shown(name, code, `${placeOf(name)}/${name}.glb`, 'build');
      break;
    }

    case 'better': {
      ready();
      const name = rest[0] || '';
      known(name);
      if (bodyOf(name) === 'prop') stop('A prop has no second pass: change prop.json and build it again');
      const brief = readJson(`studio/creatures/${name}/brief.json`, {}) || {};
      if (brief.fast === true) {
        stop(`${name} is a fast one, only to test with. For a fine one begin anew, from a picture: ${CLI} make NAME PICTURE.png "who it is"`);
      }
      await told(name);
      let left = await missingSheets(name, 'all');
      if (left.length > 0 && (await hasPainter())) {
        await runCmd(process.execPath, [`${SCRIPTS}/sheets.mjs`, `studio/creatures/${name}`, 'all']);
        left = await missingSheets(name, 'all');
      }
      if (left.length > 0) {
        await runCmd(process.execPath, [`${SCRIPTS}/sheets.mjs`, `studio/creatures/${name}`, 'all', '--dry']);
        console.log(`Draw these and save each as studio/creatures/${name}/source/SHEET.png: ${left.join(' ')}`);
        console.log(`Then run the same command again: ${CLI} better ${name}`);
        await endTold(name, 0);
        process.exit(0);
      }
      await keep(name);
      await begun(name);
      const code = await runBodyPipeline(name, [], { logFile: `out/steps/${name}.log` });
      await shown(name, code, `${placeOf(name)}/${name}.glb`, 'better');
      break;
    }

    case 'sharpen':
    case 'closer': {
      ready();
      const name = rest[0] || '';
      known(name);
      if (!existsSync(`${placeOf(name)}/${name}.glb`)) stop(`Build it first: ${CLI} build ${name}`);
      if (bodyOf(name) === 'fish') stop('Not for a fish yet');
      if ((await missingSheets(name, 'all')).length > 0) stop(`It is still the quick one. First: ${CLI} better ${name}`);
      const me = `studio/creatures/${name}`;
      const b = bodyOf(name);
      if (b === 'chain' || b === 'snake' || b === 'prop') {
        stop('Each piece of such a body has a sheet of its own already. Nothing to do');
      }
      const steps = b === 'beast'
        ? ['close', 'dress', 'light', 'join', 'check']
        : b === 'animal'
          ? ['close', 'light', 'stand']
          : ['close', 'light', 'stand', 'arms', 'move', 'wear', 'fit'];
      await told(name);
      let go = '';
      if (cmd === 'closer') {
        const kr = await runCmd(process.execPath, [`${SCRIPTS}/close.mjs`, me, '--kind'], { captureStdout: true, stderr: 'ignore' });
        if (b !== 'figure' || kr.stdout.trim() !== 'person') {
          stop(`Only a person with a drawing of the head has close-ups. For this one ${CLI} sharpen ${name} is the finest there is`);
        }
        for (const n of ['front', 'back', 'left', 'right', 'arm-left', 'arm-right']) {
          if (existsSync(`${me}/close/${n}-photo.png`) && !existsSync(`${me}/close/${n}.png`)) {
            stop(`The drawings from further away come first: ${CLI} sharpen ${name}`);
          }
        }
        if (!existsSync(`${me}/close/front.png`)) stop(`First: ${CLI} sharpen ${name}`);
        go = rest[1] || '';
        if (go && go !== 'anyway') stop(`${CLI} closer NAME, or closer NAME anyway`);
        const drawn = ['chest', 'upper-back', 'belt', 'seat', 'knees', 'shoulders'].every((n) => existsSync(`${me}/close/${n}.png`));
        if (drawn) go = 'anyway';
        const sc = await runSharp(name, 'closer', go, {});
        if (sc === 2) {
          const txt = existsSync(`${placeOf(name)}/closer.txt`) ? readFileSync(`${placeOf(name)}/closer.txt`, 'utf8') : '';
          const badSet = new Set();
          for (const l of txt.split(/\r?\n/)) {
            const m = /^([a-z-]+): .*NOT GOOD/.exec(l);
            if (m) badSet.add(m[1]);
          }
          const bad = [...badSet].sort();
          console.log(`No close-ups yet, and nothing was ordered. These drawings don't fit and were left out, so those places stay blurred: ${bad.join(' ')}`);
          console.log(`Have them drawn again first: delete${bad.map((x) => ` ${me}/close/${x}.png`).join('')}, then ${CLI} sharpen ${name}`);
          console.log(`Or go on without them: ${CLI} closer ${name} anyway`);
          await endTold(name, 0);
          process.exit(0);
        }
        if (sc !== 0) {
          await endTold(name, sc);
          process.exit(sc);
        }
      } else {
        const sc = await runSharp(name, 'photo', '', {});
        if (sc !== 0) {
          await endTold(name, sc);
          process.exit(sc);
        }
      }
      let left = await fineSheets(name);
      if (left.length > 0 && (await hasPainter())) {
        await runCmd(process.execPath, [`${SCRIPTS}/close.mjs`, me]);
        left = await fineSheets(name);
      }
      if (left.length > 0) {
        await runCmd(process.execPath, [`${SCRIPTS}/close.mjs`, me, '--dry']);
        console.log(`Draw these, in this order, and save each as ${me}/close/VIEW.png: ${left.join(' ')}`);
        console.log(`Then run the same command again: ${CLI} ${cmd} ${name}${go ? ` ${go}` : ''}`);
        await endTold(name, 0);
        process.exit(0);
      }
      await keep(name);
      await begun(name);
      const code = await runBodyPipeline(name, steps, { logFile: `out/steps/${name}.log` });
      await shown(name, code, `${placeOf(name)}/${name}.glb`, cmd);
      break;
    }

    case 'materials': {
      ready();
      const name = rest[0] || '';
      known(name);
      if (bodyOf(name) === 'prop') stop('A prop says in prop.json what each piece is made of: docs/props.md');
      const me = `studio/creatures/${name}`;
      const file = rest[1] || '';
      if (file) {
        const r = await runCmd(process.execPath, [`${SCRIPTS}/materials.mjs`, me, absPath(file)]);
        if (r.code !== 0) process.exit(1);
      } else if (!existsSync(`${me}/materials.json`)) {
        const r = await runCmd(process.execPath, [`${SCRIPTS}/materials.mjs`, me]);
        if (r.code === 3) {
          await runCmd(process.execPath, [`${SCRIPTS}/materials.mjs`, '--ask']);
          console.log(`Look at its picture or its drawings and answer this, in a file of your own. Then: ${CLI} materials ${name} FILE.json`);
          process.exit(0);
        }
        if (r.code !== 0) process.exit(1);
      }
      if (!existsSync(`${placeOf(name)}/${name}.glb`)) {
        console.log(`The next build lays it on: ${CLI} next ${name}`);
        process.exit(0);
      }
      await told(name);
      await keep(name);
      await begun(name);
      await shown(name, 0, `${placeOf(name)}/${name}.glb`, 'materials');
      break;
    }

    case 'wings': {
      ready();
      const name = rest[0] || '';
      known(name);
      if (rest.length < 2) stop(`${CLI} wings NAME bat, or feathers, or none`);
      if (['chain', 'snake', 'fish', 'prop'].includes(bodyOf(name))) {
        stop("Only a person's body, an animal and a beast can have wings");
      }
      if (!existsSync(`${placeOf(name)}/${name}.glb`)) stop(`Build it first: ${CLI} build ${name}`);
      await told(name);
      await keep(name);
      await begun(name);
      const code = await runWings(name, rest.slice(1), { logFile: `out/steps/${name}.log` });
      await shown(name, code, `${placeOf(name)}/${name}.glb`, 'wings');
      break;
    }

    case 'fourarms': {
      ready();
      const name = rest[0] || '';
      known(name);
      if (rest.length < 2) stop(`${CLI} fourarms NAME on, or none`);
      if (bodyOf(name) !== 'figure') stop("Only a person's body can have four arms");
      if (!existsSync(`${placeOf(name)}/${name}.glb`)) stop(`Build it first: ${CLI} build ${name}`);
      await told(name);
      await keep(name);
      await begun(name);
      const code = await runFourarms(name, rest.slice(1), { logFile: `out/steps/${name}.log` });
      await shown(name, code, `${placeOf(name)}/${name}.glb`, 'fourarms');
      break;
    }

    case 'explode': {
      ready();
      const name = rest[0] || '';
      known(name);
      if (bodyOf(name) === 'prop') stop("A thing without bones doesn't come apart into pieces");
      if (!existsSync(`${placeOf(name)}/${name}.glb`)) stop(`Build it first: ${CLI} build ${name}`);
      await begun(name);
      const cut = await runExplode(name, rest.slice(1), { logFile: `out/steps/${name}.log` });
      const came = await cameNote(name, 0, 'explode', cut);
      if (came) console.log(came);
      if (cut !== 0) process.exit(cut);
      console.log(`Blow it up: ${CLI} show ${name}, and there Meteor`);
      break;
    }

    case 'far': {
      ready();
      const name = rest[0] || '';
      known(name);
      await runCmd(process.execPath, [`${SCRIPTS}/result.mjs`, 'warn', name, placeOf(name)]);
      const code = await runFar(name, rest.slice(1), {});
      process.exit(code);
      break;
    }

    case 'result': {
      const name = rest[0] || '';
      known(name);
      const r = await runCmd(process.execPath, [`${SCRIPTS}/result.mjs`, 'tell', name, placeOf(name), ...(rest[1] ? [rest[1]] : [])]);
      process.exit(r.code);
      break;
    }

    case 'show': {
      const r = await runCmd(process.execPath, ['stage/show.mjs', ...rest]);
      process.exit(r.code);
      break;
    }

    case 'watch': {
      const name = rest[0] || '';
      named(name);
      const r = await runCmd(process.execPath, [`${SCRIPTS}/steps.mjs`, 'watch', ...rest]);
      process.exit(r.code);
      break;
    }

    case 'legs': {
      const name = rest[0] || '';
      known(name);
      if (!['animal', 'beast', 'snake', 'chain'].includes(bodyOf(name))) {
        stop('So far only an animal, a beast, a snake, a chain or a crawler finds its own footing');
      }
      const r = await runCmd(process.execPath, ['stage/show.mjs', name, 'legs.html']);
      process.exit(r.code);
      break;
    }

    case 'next': {
      const name = rest[0] || '';
      known(name);
      const left = await missingSheets(name, 'quick');
      const o = placeOf(name);
      const me = `studio/creatures/${name}`;
      const brief = readJson(`${me}/brief.json`, {}) || {};
      const modelPath = `${o}/${name}.glb`;
      const piecesPath = `${o}/${name}-pieces.glb`;

      if (left.length > 0) {
        console.log(`Drawings still missing in ${me}/source/:`);
        for (const n of left) console.log(`  ${n}.png`);
        if (left.includes('body') && left.length > 1 && !brief.fast) {
          console.log(`The body first, alone: ${CLI} orders ${name} body. All the others are drawn from it. Then: ${CLI} shape ${name}`);
        } else if (existsSync(`${me}/source/body.png`) && !existsSync(`${me}/source/shape.json`) && !existsSync(`${me}/source/head.png`) && ['figure', 'animal', 'fish'].includes(bodyOf(name))) {
          console.log(`Before you draw them: has the body kept the shape of the picture? ${CLI} shape ${name}`);
        }
        console.log(`Their words: ${CLI} orders ${name}`);
      } else if (bodyOf(name) === 'prop' && !existsSync(`${me}/prop.json`)) {
        console.log(`The drawings are there. Where each view stands, to measure by: ${CLI} check ${name}`);
        console.log(`Then write ${me}/prop.json, piece by piece: docs/props.md`);
      } else {
        const resCheck = await runCmd(process.execPath, [`${SCRIPTS}/result.mjs`, 'next', name, o]);
        if (resCheck.code === 0) {
          const modelMtime = existsSync(modelPath) ? statSync(modelPath).mtimeMs : 0;
          if (!existsSync(modelPath) || findNewerFile(me, modelMtime)) {
            console.log('The drawings are there. Build it:');
            console.log(`  ${CLI} build ${name}`);
            if ((await missingSheets(name, 'all')).length === 0 && bodyOf(name) !== 'prop' && !brief.fast) {
              console.log(`  or, slower and finer: ${CLI} better ${name}`);
            }
          } else {
            console.log(`Built: ${modelPath}`);
            console.log('Look at these, in this order:');
            for (const f of [
              'shape-beside.png', 'fit.png', 'eyes-close.png', 'head-painted.png', 'gear-seen.png', 'materials-seen.png',
              'head/eyes-close.png', 'head/body-beside.png', 'trunk/body-beside.png', 'body/body-beside.png',
              'segment/body-beside.png', 'skull/body-beside.png', 'leg/body-beside.png', 'seen.txt', 'worn.txt',
            ]) {
              if (existsSync(`${o}/${f}`)) console.log(`  ${o}/${f}`);
            }
            if (brief.fast) {
              console.log(`This is a fast one, only to test with. For a fine one begin anew, from a picture: ${CLI} make NAME PICTURE.png "who it is"`);
            } else if ((await missingSheets(name, 'all')).length > 0) {
              console.log(`This is the quick first model. A finer one, if the user wants it: ${CLI} better ${name}`);
            } else {
              const b = bodyOf(name);
              if (!['chain', 'snake', 'fish', 'prop'].includes(b)) {
                const closeDir = `${me}/close`;
                const hasClose = existsSync(closeDir) && readdirSync(closeDir).some((f) => f.endsWith('.png') && !f.endsWith('-photo.png'));
                if (!hasClose) console.log(`Still blurred close up. Make it sharp: ${CLI} sharpen ${name}`);
              }
              if (existsSync(`${me}/close/front.png`) && !existsSync(`${me}/close/chest.png`) && b === 'figure') {
                const kr = await runCmd(process.execPath, [`${SCRIPTS}/close.mjs`, me, '--kind'], { captureStdout: true, stderr: 'ignore' });
                if (kr.stdout.trim() === 'person') console.log(`Sharper still, for one seen from close by: ${CLI} closer ${name}`);
              }
            }
            if (bodyOf(name) !== 'prop') {
              if (!existsSync(`${me}/materials.json`)) {
                console.log(`Nobody said yet what it is made of, metal, cloth, leather or skin. Some seconds, no drawings: ${CLI} materials ${name}`);
              } else if (statSync(`${me}/materials.json`).mtimeMs > statSync(modelPath).mtimeMs) {
                console.log(`What it is made of has changed since. Lay it on: ${CLI} materials ${name}`);
              }
              if (!existsSync(piecesPath) || statSync(modelPath).mtimeMs > statSync(piecesPath).mtimeMs) {
                console.log(`NOT FINISHED: it has no pieces to come apart into yet. Some seconds, no drawings: ${CLI} explode ${name}`);
              }
            }
            console.log(`See it move: ${CLI} show ${name}`);
            if (!existsSync(`${o}/far/far.json`) || statSync(modelPath).mtimeMs > statSync(`${o}/far/far.json`).mtimeMs) {
              console.log(`Get it ready for far away and for crowds: ${CLI} far ${name}`);
            }
            if (['animal', 'beast', 'snake', 'chain'].includes(bodyOf(name))) {
              console.log(`See it find its own way over rocks: ${CLI} legs ${name}`);
            }
          }
        }
      }
      break;
    }

    case 'help':
    case '-h':
    case '--help':
      printHelp();
      break;

    default:
      stop(`Unknown: ${cmd}. Try ${CLI} help`);
  }
}

const isMain = process.argv[1] && (IS_WIN
  ? resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()
  : resolve(process.argv[1]) === fileURLToPath(import.meta.url));

if (isMain) {
  main().catch((err) => {
    stop(err.message || String(err), err.exitCode || 1);
  });
}
