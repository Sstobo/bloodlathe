import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'

const script=resolve('studio/bloodlathe/skill/scripts/picture.mjs')
const run=(cwd,...args)=>spawnSync(process.execPath,[script,...args],{cwd,encoding:'utf8',env:{PATH:''}})

test('a new design needs no provider, attachments or studio installation',t=>{
  mkdirSync('out',{recursive:true})
  const folder=mkdtempSync('out/prompt-')
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const request=(...args)=>run(folder,'brief.json',...args)
  writeFileSync(join(folder,'brief.json'),JSON.stringify({identity:'A shaggy ram in red wraps'}))
  const order=request('lineup','--prompt')
  assert.equal(order.status,0,order.stderr)
  assert.match(order.stdout,/A shaggy ram in red wraps/)
  assert.match(order.stdout,/3:2/)
  assert.doesNotMatch(order.stdout,/brief.json|source\/|--send/)
  assert.match(order.stderr,/No attachments/)
  assert.match(order.stderr,/Save as  source\/lineup.png/)
  const missing=request('lineup','--send')
  assert.notEqual(missing.status,0)
  assert.equal(missing.stdout,order.stdout)
  assert.equal(existsSync(join(folder,'source/lineup.png')),false)
  assert.notEqual(request('turn','--prompt').status,0)
  assert.notEqual(request('lineup','--prompt','--send').status,0)
  mkdirSync(join(folder,'source'))
  writeFileSync(join(folder,'source/lineup.png'),'previous revision')
  assert.notEqual(request('lineup','--prompt').status,0)
})

test('manual prompts preserve the approved references, aspect and correction in order',()=>{
  for(const [file,stages] of [
    ['studio/creatures/crag-horn/brief.json',['turn','surface','face-paint','action','rig-eight']],
    ['library/references/monsters/white-serpent/brief.json',['straight','body','body-paint']]
  ])for(const stage of stages){
    const args=[stage,'--correction','Keep all tips visible.','--out','source/attempt-new.png']
    const dry=run('.',file,...args)
    assert.equal(dry.status,0,dry.stderr)
    const {prompt,aspect,out,refs}=JSON.parse(dry.stdout)
    const handoff=run('.',file,...args,'--prompt')
    assert.equal(handoff.status,0,handoff.stderr)
    assert.ok(handoff.stdout.includes(prompt)&&handoff.stdout.includes(aspect))
    assert.match(handoff.stdout,/Keep all tips visible\./)
    assert.deepEqual(handoff.stderr.trim().split('\n'),[...refs.map((f,i)=>`Attach ${i+1}  ${f}`),`Save as  ${out}`])
    assert.equal(existsSync(out),false)
  }
})
