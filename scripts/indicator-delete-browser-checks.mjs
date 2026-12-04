import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

export async function indicatorDeletionChecks({ evaluate, fill, clickButton, waitFor, waitText, pageCdp,
  state, runPython, database, evidenceRoot, log }) {
  const directory = path.join(evidenceRoot, `indicator-delete-${Date.now()}`)
  await fs.mkdir(directory,{recursive:true})
  const baseline = (await state()).indicators
  const instances = () => evaluate(`fetch('/api/indicators?symbol=AAPL&timeframe=1m').then(r=>r.json()).then(v=>v.instances)`)
  const chartIds = () => evaluate(`JSON.parse(document.querySelector('[data-testid="market-chart"]').dataset.indicatorIds || '[]')`)
  const screenshot = async (name) => {
    await fill('[aria-label="Indicator type"]','sma')
    await evaluate(`document.querySelector('.indicator-dock').scrollIntoView({block:'nearest'});window.scrollTo(0,0)`)
    await fs.writeFile(path.join(directory,name),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  }
  for (const [name,window] of [['Delete fast',1],['Delete slow',2]]) {
    await waitFor(async()=>evaluate(`!document.querySelector('.indicator-form button').disabled`),'ready indicator form')
    await fill('[aria-label="Indicator type"]','sma')
    await fill('[aria-label="Indicator name"]',name)
    await fill('[aria-label="Indicator window"]',String(window))
    await clickButton('Add indicator')
    await waitText('.indicator-notice',`${name} saved`)
  }
  const rows = await instances()
  const fast = rows.find(v=>v.name==='Delete fast'), slow = rows.find(v=>v.name==='Delete slow')
  await fill('[aria-label="Fast SMA"]',String(fast.indicator_id))
  await fill('[aria-label="Slow SMA"]',String(slow.indicator_id))
  await clickButton('Apply strategy preview')
  await waitText('[data-testid="strategy-markers"]','markers: 1')
  assert.ok((await chartIds()).includes(fast.indicator_id))
  const snapshot = await evaluate(`(async()=>{
    const history=await fetch('/api/history?symbol=AAPL&timeframe=1m').then(r=>r.json());
    const response=await fetch('/api/decision-snapshots',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({symbol:'AAPL',timeframe:'1m',cutoff:history.candles.at(-1).timestamp,candles:history.candles,
      fast_id:${fast.indicator_id},slow_id:${slow.indicator_id}})});
    if(!response.ok)throw new Error(await response.text());return response.json()})()`)
  const frozen = () => runPython(['-c',`import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); print(c.execute('SELECT snapshot_json FROM decision_snapshots WHERE snapshot_id=?',(sys.argv[2],)).fetchone()[0])`,database,snapshot.snapshot_id])
  const frozenBefore = await frozen()
  await screenshot('before_delete.png')
  await evaluate(`window.__deleteFetch=window.fetch;window.fetch=(...args)=>args[1]?.method==='DELETE'
    ?Promise.resolve(new Response(JSON.stringify({detail:'TEST DATA deletion failure'}),{status:503,headers:{'Content-Type':'application/json'}})):window.__deleteFetch(...args)`)
  await clickButton('Delete Delete fast')
  await waitText('[data-testid="indicator-error"]','TEST DATA deletion failure')
  assert.ok((await instances()).some(v=>v.indicator_id===fast.indicator_id),'failure preserves saved row')
  assert.ok((await chartIds()).includes(fast.indicator_id),'failure preserves plotted indicator')
  await evaluate('window.fetch=window.__deleteFetch')
  await clickButton('Delete Delete fast')
  await waitText('.indicator-notice','Delete fast deleted.')
  assert.ok(!(await instances()).some(v=>v.indicator_id===fast.indicator_id))
  assert.ok(!(await chartIds()).includes(fast.indicator_id),'deleted series removed from actual adapter')
  assert.ok((await chartIds()).includes(slow.indicator_id),'other series retained')
  assert.ok(!await evaluate(`[...document.querySelectorAll('.indicator-card strong')].some(v=>v.textContent==='Delete fast')`))
  await waitText('[data-testid="strategy-error"]','A selected SMA was deleted')
  assert.equal(await evaluate(`document.querySelector('[aria-label="Fast SMA"]').value`),'')
  await waitFor(async()=>evaluate(`document.querySelector('[data-testid="strategy-markers"]').textContent.includes('markers: 0')`),'deleted strategy markers cleared')
  const missing = await evaluate(`fetch('/api/indicators/${fast.indicator_id}',{method:'DELETE'}).then(r=>r.status)`)
  assert.equal(missing,404)
  assert.equal(await frozen(),frozenBefore,'historical assessment snapshot retained byte-for-byte')
  await screenshot('after_delete.png')
  await evaluate(`window.__indicatorDeleteOldDocument=true`)
  await pageCdp.send('Page.reload',{ignoreCache:true})
  await waitFor(async()=>evaluate(`!window.__indicatorDeleteOldDocument && Boolean(document.querySelector('[aria-label="Select dashboard mode"]'))`),'new document after indicator deletion reload')
  await waitText('.indicator-list','Delete slow')
  assert.ok(!await evaluate(`[...document.querySelectorAll('.indicator-card strong')].some(v=>v.textContent==='Delete fast')`),'deletion survives page reload')
  await fill('[aria-label="Select dashboard mode"]','replay')
  await waitFor(async()=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent==='Start Replay'&&!b.disabled)`),'Replay ready')
  await clickButton('Start Replay')
  await waitText('[data-testid="replay-progress"]','Complete',30000)
  await waitText('.indicator-list','Delete slow')
  await clickButton('Delete Delete slow')
  await waitText('.indicator-notice','Delete slow deleted.')
  assert.ok(!(await chartIds()).includes(slow.indicator_id),'Replay series removed')
  await fill('[aria-label="Select dashboard mode"]','live')
  await waitFor(async()=>evaluate(`!document.querySelector('.indicator-form button').disabled`),'live indicator controls')
  const final = await state()
  assert.deepEqual(final.indicators,baseline,'only the selected fixtures were deleted')
  assert.equal(final.orders,0)
  assert.equal(await frozen(),frozenBefore)
  const remaining = await instances()
  assert.ok(remaining.every(v=>v.indicator_id!==fast.indicator_id&&v.indicator_id!==slow.indicator_id))
  await fs.writeFile(path.join(directory,'observed.json'),JSON.stringify({provenance:'Constructed CSV/SQLite browser fixtures; no Yahoo/model request.',
    deleted_ids:[fast.indicator_id,slow.indicator_id],checks:['failed delete retains row/line','Live removal','chart series removal',
    'strategy pair and markers cleared','404 for missing indicator','reload persistence','Replay removal','unrelated indicators preserved',
    'historical snapshot unchanged','zero orders'],mismatches:[]},null,2))
  log(`PASS indicator deletion: Live/Replay, SQLite/reload, chart overlays, strategy reset, failure and historical preservation. Evidence: ${directory}`)
}
