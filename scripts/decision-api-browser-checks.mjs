import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

// Constructed feed/model evidence only. Runs after the existing manual-account privacy checks.
export async function decisionApiChecks({evaluate,fill,clickButton,waitText,waitFor,pageCdp,restartBackend,evidenceRoot,log}) {
  const api = (url) => evaluate(`fetch(${JSON.stringify(url)}).then(r=>r.json())`)
  const before = await api('/api/strategy-account')
  assert.ok(before?.account_id.startsWith('strategy_'))
  await clickButton('Ask about chart')
  await waitFor(async()=>evaluate(`!document.querySelector('[data-testid="ask-about-chart"]').disabled`),'finished assessment',30000)
  await waitText('[data-testid="decision-explanation"]','supported')
  await waitText('[data-testid="decision-execution"]','not_submitted')
  await waitText('[data-testid="strategy-account"]','Strategy paper account')
  const result = await evaluate(`(()=>{const d=[...document.querySelectorAll('.decision-response details pre')][0];return JSON.parse(d.textContent)})()`)
  const status = await api('/api/decision-requests/'+result.request_id)
  assert.equal(status.state,'complete')
  assert.equal(status.response.eligible_for_automation,false)
  assert.equal(status.response.assessment_passed,true)
  assert.equal(status.response.final_check.estimated_effect.applied,false)
  assert.equal(status.response.snapshot.strategy_account.account_id,before.account_id)
  assert.ok(status.response.explanation.evidence.some(line=>line.includes('Fast SMA')))
  const directory=path.join(evidenceRoot,`decision-api-${Date.now()}`)
  await fs.mkdir(directory,{recursive:true})
  const shot=await pageCdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})
  await fs.writeFile(path.join(directory,'account-and-chart.png'),Buffer.from(shot.data,'base64'))
  await evaluate(`document.querySelector('[data-testid="decision-explanation"]').scrollIntoView({block:'center'})`)
  const explanationShot=await pageCdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})
  await fs.writeFile(path.join(directory,'decision-explanation.png'),Buffer.from(explanationShot.data,'base64'))
  // A visible explicit reset changes only the Strategy account and invalidates the saved assessment.
  await evaluate(`window.__decisionConfirm=window.confirm;window.confirm=()=>true`)
  await evaluate(`document.querySelector('[data-testid="reset-strategy-account"]').scrollIntoView({block:'center'})`)
  await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
  const resetPoint=await evaluate(`(()=>{const el=document.querySelector('[data-testid="reset-strategy-account"]');const r=el.getBoundingClientRect();
    const x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,hit:document.elementFromPoint(x,y)===el}})()`)
  assert.equal(resetPoint.hit,true,'reset is actually visible and receives the pointer after scrolling')
  await pageCdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x:resetPoint.x,y:resetPoint.y,button:'left',clickCount:1})
  await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:resetPoint.x,y:resetPoint.y,button:'left',clickCount:1})
  await waitText('[data-testid="strategy-account"]',`v${before.version+1}`)
  await evaluate(`window.confirm=window.__decisionConfirm;delete window.__decisionConfirm`)
  await waitText('[data-testid="assessment-status"]','strategy_account_changed')
  await restartBackend()
  const after=await api('/api/strategy-account')
  const restored=await api('/api/decision-requests/'+result.request_id)
  assert.equal(after.account_id,before.account_id)
  assert.equal(after.version,before.version+1)
  assert.equal(restored.response.decision_id,status.response.decision_id)
  assert.equal(restored.response.current_validity.valid,false)
  assert.ok(restored.response.current_validity.reasons.includes('strategy_account_changed'))
  await fs.writeFile(path.join(directory,'observed.json'),JSON.stringify({
    provenance:'Constructed market/model fixtures, isolated SQLite; no live Yahoo or real model claim.',
    decision_id:status.response.decision_id,request_id:result.request_id,
    explanation:status.response.explanation,execution:status.response.execution,
    reset_and_restart:{account_preserved:true,version_incremented:true,assessment_recovered:true,old_context_invalid:true},
  },null,2))
  log(`PASS Decision API: actual isolated Strategy account, exact explanation, no execution, reset invalidation and saved request/restart recovery. Evidence: ${directory}`)
}
