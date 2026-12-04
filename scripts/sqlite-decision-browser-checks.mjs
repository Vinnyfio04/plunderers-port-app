import { seedIndicatorFixtures } from './indicator-fixture-helpers.mjs'
import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

// Native SQLite history, real Vue controls and PNG capture. All writes target a disposable DB.
export async function sqliteDecisionChecks({evaluate,fill,clickButton,waitFor,waitText,value,pageCdp,
  runPython,database,evidenceRoot,log,liveModel,recordedSqlite,decodePixels,harness}) {
  const api = expression => evaluate(`(async()=>{${expression}})()`)
  const stored = async () => JSON.parse(await runPython(['-c',
    `import sqlite3,json,sys; c=sqlite3.connect(sys.argv[1]); c.row_factory=sqlite3.Row; print(json.dumps(dict(decisions=c.execute('SELECT COUNT(*) FROM decision_records').fetchone()[0],orders=c.execute('SELECT COUNT(*) FROM paper_orders').fetchone()[0],fills=c.execute('SELECT COUNT(*) FROM paper_fills').fetchone()[0])))`,database]))
  const before = await stored()
  const reload = async () => {
    await evaluate('window.__sqliteOldDocument=true;location.reload()')
    await waitFor(()=>evaluate('!window.__sqliteOldDocument && Boolean(document.querySelector("[data-testid=decision-readiness]"))'),'new document')
    await waitFor(()=>evaluate(`document.querySelectorAll('[aria-label="Inspect candle by UTC timestamp"] option').length>2`),'SQLite chart history')
    await waitFor(()=>evaluate('!document.querySelector("[data-testid=sma-toggle-10]").disabled'),'loaded indicators')
  }
  // Clear only the copied chart configuration so missing-setup behavior is reproducible.
  await api(`const list=await fetch('/api/indicators?symbol=AAPL&timeframe=1m').then(r=>r.json());
    for(const i of list.instances)await fetch('/api/indicators/'+i.indicator_id,{method:'DELETE'});`)
  await reload()
  await waitText('[data-testid="decision-readiness"]','Add two SMAs')
  assert.equal(await evaluate('document.querySelector("[data-testid=ask-about-chart]").disabled'),true)
  const setup = await api(`const h=await fetch('/api/history?symbol=AAPL&timeframe=1m&limit=500').then(r=>r.json());
    const completed=h.candles.filter((c,i)=>h.status[i]?.interval_ended && h.status[i]?.coverage_complete);
    const candles=completed.slice(-200);const r=await fetch('/api/decision-snapshots',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({symbol:'AAPL',timeframe:'1m',cutoff:candles.at(-1).timestamp,candles})});return {status:r.status,body:await r.json()};`)
  assert.equal(setup.status,422)
  assert.equal(setup.body.detail.code,'decision_setup_required')
  assert.equal(setup.body.detail.analyst_status,'not_run')
  assert.equal(setup.body.detail.reviewer_status,'not_run')
  await api(`return fetch('/api/indicators',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({symbol:'AAPL',timeframe:'1d',type:'sma',name:'SQLite other timeframe',settings:{window:2}})}).then(r=>r.json());`)
  await reload()
  await waitText('[data-testid="decision-readiness"]','Add two SMAs')
  const completedCutoff = await api(`const h=await fetch('/api/history?symbol=AAPL&timeframe=1m&limit=500').then(r=>r.json());
    return h.status.filter(s=>s.interval_ended && s.coverage_complete).at(-1)?.timestamp;`)
  assert.ok(completedCutoff,'stored SQLite history has a completed, fully covered candle')
  await fill('[aria-label="Inspect candle by UTC timestamp"]',completedCutoff)
  await clickButton('Open indicator setup')
  await seedIndicatorFixtures({evaluate,clickButton,waitFor,waitText},[['SQLite fast',1],['SQLite slow',10000]])
  await waitText('[data-testid="decision-readiness"]','enough completed history')
  assert.equal(await evaluate('document.querySelector("[data-testid=ask-about-chart]").disabled'),true)
  assert.deepEqual(await stored(),before,'setup checks create no decisions, orders or fills')
  assert.equal(harness.requests.length,0,'setup checks make zero model calls')
  await api(`const list=await fetch('/api/indicators?symbol=AAPL&timeframe=1m').then(r=>r.json());
    for(const i of list.instances)await fetch('/api/indicators/'+i.indicator_id,{method:'DELETE'});`)
  await reload()
  await clickButton('Indicator setup')
  for(const window of [10,20]) {
    await clickButton(String(window))
    await waitText('.indicator-notice',`SMA ${window} on.`)
    await waitFor(()=>evaluate(`!document.querySelector('[data-testid="sma-toggle-${window}"]').disabled`),'preset saved')
  }
  await waitText('[data-testid="decision-readiness"]','Ready · SMA 10 (10) / SMA 20 (20)')
  await waitFor(()=>evaluate('!document.querySelector("[data-testid=ask-about-chart]").disabled'),'ready SQLite assessment')
  await clickButton('Ask about chart')
  await waitFor(()=>value('[data-testid="decision-response"]'),'SQLite model response',liveModel ? 75000 : 30000)
  const request = await evaluate('JSON.parse(document.querySelector(".decision-response details pre").textContent).request_id')
  const status = await api(`return fetch('/api/decision-requests/'+${JSON.stringify(request)}).then(r=>r.json());`)
  assert.equal(status.state,'complete')
  const result = status.response
  assert.equal(result.analyst_error,null)
  assert.equal(result.reviewer_error,null)
  assert.equal(result.analyst_status,'completed')
  assert.equal(result.reviewer_status,'completed')
  assert.equal(result.current_validity.valid,true,JSON.stringify(result.current_validity))
  assert.notEqual(result.assessment_status,'outdated')
  if (!liveModel) assert.equal(result.assessment_passed,true,JSON.stringify(result.eligibility_reasons))
  assert.equal(result.snapshot.evidence_hash_version,2)
  assert.equal(result.eligible_for_automation,false)
  assert.equal(result.execution.status,'not_submitted')
  for (const answer of result.answers) {
    assert.ok(answer.choice)
    await waitText(`[data-testid="decision-answer-${answer.name}"]`,answer.choice)
  }
  assert.equal((await value('[data-testid="decision-response"]')).includes('Missing'),false)
  const row = JSON.parse(await runPython(['-c',
    `import sqlite3,json,sys; c=sqlite3.connect(sys.argv[1]); c.row_factory=sqlite3.Row; r=c.execute('SELECT d.answers_json,d.reviewer_answers_json,d.image_sha256,s.snapshot_json FROM decision_records d JOIN decision_snapshots s USING(snapshot_id) WHERE d.decision_id=?',(sys.argv[2],)).fetchone(); print(json.dumps(dict(r)))`,database,result.decision_id]))
  assert.deepEqual(JSON.parse(row.answers_json),result.answers)
  assert.deepEqual(JSON.parse(row.reviewer_answers_json),result.reviewer_answers)
  assert.equal(JSON.parse(row.snapshot_json).evidence_hash,result.snapshot.evidence_hash)
  assert.ok(result.snapshot.candles.some(c=>['open','high','low','close'].some(k=>Number.isInteger(c[k]))),'real browser JSON contains integral prices from SQLite REAL columns')
  assert.equal(decodePixels(await evaluate('document.querySelector("[data-testid=decision-preview]").src')).sha256,row.image_sha256)
  const after = await stored()
  assert.deepEqual(after,{...before,decisions:before.decisions+1},'one persisted assessment and zero new orders/fills')
  const accountAfter = await api(`return fetch('/api/strategy-account').then(r=>r.json());`)
  const stableAccount = account => Object.fromEntries(Object.entries(account).filter(([key])=>key!=='observed_at'))
  assert.deepEqual(stableAccount(accountAfter),stableAccount(result.snapshot.strategy_account),'assessment leaves the Strategy account unchanged')
  assert.equal(harness.state.error,undefined)
  if (!liveModel) assert.equal(harness.requests.length,2,'one analyst and one reviewer request')
  const directory=path.join(evidenceRoot,`decision-sqlite-${liveModel ? 'live' : 'offline'}-${Date.now()}`)
  await fs.mkdir(directory,{recursive:true})
  await evaluate(`document.querySelector('[data-testid="decision-explanation"]').scrollIntoView({block:'center'});
    new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
  await fs.writeFile(path.join(directory,'decision.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await fs.writeFile(path.join(directory,'observed.json'),JSON.stringify({
    provenance:recordedSqlite ? 'Recorded project history copied through SQLite backup; replay clock at last saved receipt; no fresh Yahoo streaming claim.' : 'Constructed prices stored as native SQLite REAL; CSV source disabled.',
    provider:liveModel ? 'Real model' : 'Offline model stub',production_unchanged:true,
    setup_checks:{no_pair:'422; analyst/reviewer not_run; button disabled',wrong_timeframe:'disabled',warmup:'disabled',model_calls:0},
    decision_id:result.decision_id,request_id:request,model:result.model,reviewer_model:result.reviewer_model,
    answers:result.answers,review:result.reviewer_answers,analyst_status:result.analyst_status,reviewer_status:result.reviewer_status,
    assessment_status:result.assessment_status,current_validity:result.current_validity,explanation:result.explanation,
    numeric_fingerprint_version:2,ui_sqlite_answers_match:true,decoded_png_hash_matches:true,
    strategy_account:{cash:accountAfter.cash,shares:accountAfter.shares,version:accountAfter.version,unchanged:true},
    orders_added:after.orders-before.orders,fills_added:after.fills-before.fills,
  },null,2))
  log(`PASS SQLite readiness, HTTP 422/zero model calls, native REAL/browser JSON, persisted ${result.decision_id}, valid evidence, matching UI/PNG and zero trades. Evidence: ${directory}`)
}
