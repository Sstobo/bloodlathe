// node --test studio/bloodlathe/skill/scripts/bodies.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawnSync } from 'node:child_process'; import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'
import { FORMS, written } from './bodies.mjs'

const beast = { shape: 'beast', who: 'the hydra', identity: 'A hydra.', alone: 'Not the knight', backdrop: 'blue', tall: 1.9, kilos: 9000, necks: 5, does: 'bite and spit', wings: 'none', trunk: 'Squat', head: 'Long', neck: 'About eight times as long as it is thick', tail: 'Scaly', fin: '', eyes: { iris: '#ff8000', white: '#804010', pupil: 'slit' } }
const chain = { shape: 'chain', who: 'the centipede', identity: 'A centipede.', alone: '', backdrop: 'orange', many: 12, thin: .42, segment: 'A barrel', skull: 'Domed', leg: 'A pole', leg_long: 2.25, knee: .36, ankle: .62, claw: 'A blade', tail: '', tank: 'A tank', tanks: [1, 3, 99], pod: '', pods: [] }
const prop = { shape: 'prop', who: 'the car', identity: 'A car.', alone: '', backdrop: 'blue', front: 'the bumper', long: 4.8, parts: 'Four wheels', materials: ['orange lacquer', 'black rubber', 'brushed steel', 'ivory enamel'], gilded: false }
const of = a => written(a, { sha: 'x', line: 'it' })

test('the forms ask for all they use', () => { for (const [a, f] of [[beast, FORMS.beast], [chain, FORMS.chain], [prop, FORMS.prop]]) assert.deepEqual(Object.keys(a).sort(), [...f.required].sort()) })
test('a beast has its parts, and no fin where there is none', () => { const w = of(beast); assert.deepEqual(Object.keys(w.brief.sheets.beast), ['trunk', 'head', 'neck', 'tail']); assert.equal(w.brief.necks, 5); assert.equal(w.eyes.slit, true); assert.match(w.brief.sheets.beast.trunk, /Not the knight\.$/) })
test('wings are taken off for the painter and stand in the brief', () => { const w = of({ ...beast, wings: 'bat' }); assert.equal(w.brief.wings, 'bat'); assert.match(w.brief.sheets.beast.trunk, /WINGS ARE TAKEN OFF/); assert.equal(of(beast).brief.wings, undefined) })
test('a chain says what rides where, and only on segments it has', () => { const w = of(chain); assert.equal(w.brief.chain, 'many=12 thin=0.42 leg=2.25 knee=0.36 ankle=0.62 tanks=1,3'); assert.deepEqual(Object.keys(w.brief.sheets.pieces), ['segment', 'skull', 'leg', 'claw', 'tank']); assert.equal(w.brief.sheets.magenta, false); assert.match(w.brief.sheets.backdrop, /orange/) })
test('what the heads do goes into the brief, and nothing where they only bite', () => { assert.deepEqual(of(beast).brief.attack, { parts: [{ does: ['bite', 'spit'] }] }); assert.equal(of({ ...beast, does: 'bite' }).brief.attack, undefined) })
test('nonsense is refused', () => { assert.throws(() => of({ ...prop, materials: ['wood'] })); assert.throws(() => of({ ...chain, knee: .9 })); assert.throws(() => of({ ...beast, necks: 0 })) })
test('the orders come from it: a twin for all but fin, tank and pod', () => {
  const here = mkdtempSync(join(tmpdir(), 'body-')), png = join(here, 'p.png'); writeFileSync(png, Buffer.from('89504e470d0a1a0a', 'hex'))
  const run = (...a) => spawnSync('node', a, { encoding: 'utf8' }), names = (d, which = 'all') => [...run('studio/bloodlathe/skill/scripts/sheets.mjs', d, which, '--dry').stdout.matchAll(/^== (\S+)/gm)].map(m => m[1])
  try { for (const [a, want] of [[{ ...beast, fin: 'A sail' }, ['trunk', 'head', 'neck', 'tail', 'fin', 'trunk-normal', 'head-normal', 'neck-normal', 'tail-normal']], [chain, ['segment', 'skull', 'leg', 'claw', 'tank', 'segment-normal', 'skull-normal', 'leg-normal', 'claw-normal']], [prop, ['prop', 'surface']]]) {
    const d = join(here, a.shape), f = join(here, a.shape + '.json'); writeFileSync(f, JSON.stringify(a)); assert.equal(run('studio/bloodlathe/skill/scripts/bodies.mjs', a.shape, d, png, 'it', '--answers', f).status, 0); assert.deepEqual(names(d), want)
    // the quick first model: twins for a beast's trunk and head alone, none for a chain
    assert.deepEqual(names(d, 'quick'), want.filter(n => !n.endsWith('-normal') || a.shape == 'beast' && /^(trunk|head)-/.test(n))) } } finally { rmSync(here, { recursive: true }) }
})
