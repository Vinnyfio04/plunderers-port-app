import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

// All operations use real buttons/HTTP and a disposable native SQLite app.
export async function indicatorDeletionChecks({evaluate,fill,clickButton,waitFor,waitText,pageCdp,
  runPython,database,evidenceRoot,log}) {
  const api=expression=>evaluate(`(async()=>{${expression}})()`)
  const windows=Array.from({length:20},(_,i)=>(i+1)*10)
  const button=n=>`document.querySelector('[data-testid="sma-toggle-${n}"]')`
  const pressed=n=>evaluate(`${button(n)}.getAttribute('aria-pressed')==='true'`)
  const idle=()=>waitFor(()=>evaluate(`[...document.querySelectorAll('.sma-toggle')].every(b=>!b.disabled)`),'SMA writes complete',60000)
  const chartIds=()=>evaluate(`JSON.parse(document.querySelector('[data-testid="market-chart"]').dataset.indicatorIds||'[]')`)
  const instances=()=>api(`return fetch('/api/indicators?symbol=AAPL&timeframe=1m').then(r=>r.json()).then(r=>r.instances);`)
  const stored=()=>runPython(['-c',`import sqlite3,json,sys;c=sqlite3.connect(sys.argv[1]);print(json.dumps([dict(id=r[0],timeframe=r[1],window=json.loads(r[2])['window']) for r in c.execute("SELECT indicator_id,timeframe,settings_json FROM indicator_instances WHERE indicator_type='sma' ORDER BY indicator_id")]));c.close()`,database]).then(JSON.parse)
  const toggle=async(n,on)=>{await clickButton(String(n));await waitText('.indicator-notice',`SMA ${n} ${on?'on':'off'}.`);await idle();assert.equal(await pressed(n),on)}
  const reload=async()=>{await evaluate('window.__smaOldDocument=true');await pageCdp.send('Page.reload',{ignoreCache:true});
    await waitFor(()=>evaluate(`!window.__smaOldDocument && ${button(10)} && !${button(10)}.disabled`),'new chart document',60000);await clickButton('Indicator setup')}
  const directory=path.join(evidenceRoot,`sma-grid-${Date.now()}`)
  await fs.mkdir(directory,{recursive:true})
  await idle()
  await clickButton('Indicator setup')
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.sma-toggle')].map(b=>Number(b.textContent))`),windows)
  assert.equal(await evaluate(`document.querySelectorAll('.indicator-panel form,.indicator-panel input,.indicator-panel select,.indicator-list,.indicator-card').length`),0,'grid replaces custom creation/edit controls')
  const layout=()=>evaluate(`(()=>{const rows=[...document.querySelectorAll('.sma-toggle')].map(b=>{const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}});
    return {rows:[...new Set(rows.map(r=>r.y))].map(y=>rows.filter(r=>r.y===y).length),minWidth:Math.min(...rows.map(r=>r.w)),minHeight:Math.min(...rows.map(r=>r.h)),overflow:document.documentElement.scrollWidth>innerWidth+1}})()`)
  assert.deepEqual((await layout()).rows,[5,5,5,5])
  // A failed create never checks the button or pretends an overlay was drawn.
  await evaluate(`window.__smaFetch=window.fetch;window.fetch=(u,o)=>o?.method==='POST'&&String(u)==='/api/indicators'
    ?Promise.resolve(new Response(JSON.stringify({detail:'TEST DATA add failed'}),{status:503,headers:{'Content-Type':'application/json'}})):window.__smaFetch(u,o)`)
  await clickButton('10');await waitText('[data-testid="indicator-error"]','TEST DATA add failed');await idle()
  assert.equal(await pressed(10),false);assert.equal((await stored()).length,0)
  await evaluate('window.fetch=window.__smaFetch')
  // Native Enter activation.
  await evaluate(`${button(10)}.focus()`)
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'})
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})
  await waitText('.indicator-notice','SMA 10 on.');await idle()
  // Hold a real successful response and queue every other choice behind it.
  await evaluate(`delete window.__smaRelease;window.__smaFetch=window.fetch;window.fetch=async(u,o)=>{const r=await window.__smaFetch(u,o);
    if(o?.method==='POST'&&String(u)==='/api/indicators'&&JSON.parse(o.body).settings.window===20)await new Promise(resolve=>window.__smaRelease=resolve);return r}`)
  for(const n of windows.slice(1))await clickButton(String(n))
  assert.equal(await evaluate(`${button(200)}.getAttribute('aria-busy')`),'true','all rapid choices were queued')
  await waitFor(()=>evaluate(`typeof window.__smaRelease==='function'`),'held real create response')
  await evaluate('window.fetch=window.__smaFetch;window.__smaRelease()');await idle()
  assert.equal(await evaluate(`document.querySelectorAll('.sma-toggle[aria-pressed="true"]').length`),20,'all twenty averages can be selected')
  log('SMA grid: all twenty queued selections and chart lines confirmed')
  const rows=await instances(), saved=await stored()
  assert.deepEqual(saved.map(r=>r.window),windows)
  assert.deepEqual(await chartIds(),rows.map(r=>r.indicator_id))
  const history=await api(`return fetch('/api/history?symbol=AAPL&timeframe=1m&limit=500&recent=true').then(r=>r.json());`)
  const last=history.candles.at(-1).timestamp
  for(const n of windows) {
    const actual=rows.find(r=>r.settings.window===n).values.find(p=>p.timestamp===last).value
    const expected=history.candles.slice(-n).reduce((sum,c)=>sum+c.close,0)/n
    assert.equal(actual,expected,`SMA ${n} matches mean of completed closes`)
  }
  await fill('[aria-label="Inspect candle by UTC timestamp"]',last)
  await waitText(`[data-testid="indicator-value-${rows[0].indicator_id}"]`,`${rows[0].values.find(p=>p.timestamp===last).value} price`)
  await clickButton('Indicator setup')
  await fs.writeFile(path.join(directory,'desktop.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await reload();assert.equal(await evaluate(`document.querySelectorAll('.sma-toggle[aria-pressed="true"]').length`),20)
  // Use an applied preset pair, freeze its evidence, then remove it through the grid.
  const fast=rows[0],slow=rows[1]
  await fill('[aria-label="Fast SMA"]',String(fast.indicator_id));await fill('[aria-label="Slow SMA"]',String(slow.indicator_id))
  await clickButton('Apply strategy preview');await waitText('[data-testid="strategy-pair"]','SMA 10 (10) / SMA 20 (20)')
  const snapshot=await api(`const r=await fetch('/api/decision-snapshots',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({symbol:'AAPL',timeframe:'1m',cutoff:${JSON.stringify(last)},candles:${JSON.stringify(history.candles.slice(-200))},fast_id:${fast.indicator_id},slow_id:${slow.indicator_id}})});if(!r.ok)throw new Error(await r.text());return r.json();`)
  const frozen=()=>runPython(['-c',`import sqlite3,sys;c=sqlite3.connect(sys.argv[1]);print(c.execute('SELECT snapshot_json FROM decision_snapshots WHERE snapshot_id=?',(sys.argv[2],)).fetchone()[0]);c.close()`,database,snapshot.snapshot_id])
  const frozenBefore=await frozen()
  // A preexisting duplicate is represented by the same button and removed as well.
  await api(`const r=await fetch('/api/indicators',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({symbol:'AAPL',timeframe:'1m',type:'sma',name:'Legacy ten',settings:{window:10}})});if(!r.ok)throw new Error(await r.text());`)
  await clickButton('Indicator setup')
  await evaluate(`window.__smaFetch=window.fetch;window.fetch=(u,o)=>o?.method==='DELETE'?Promise.resolve(new Response(JSON.stringify({detail:'TEST DATA delete failed'}),{status:503,headers:{'Content-Type':'application/json'}})):window.__smaFetch(u,o)`)
  await clickButton('10');await waitText('[data-testid="indicator-error"]','TEST DATA delete failed');await idle()
  assert.equal(await pressed(10),true);assert.ok((await chartIds()).includes(fast.indicator_id))
  assert.equal((await stored()).filter(r=>r.window===10).length,2)
  await evaluate('window.fetch=window.__smaFetch');await toggle(10,false)
  assert.equal((await stored()).filter(r=>r.window===10).length,0)
  assert.ok(!(await chartIds()).includes(fast.indicator_id));assert.ok((await chartIds()).includes(slow.indicator_id))
  await waitText('[data-testid="strategy-error"]','A selected SMA was deleted')
  assert.equal(await evaluate(`document.querySelector('[aria-label="Fast SMA"]').value`),'')
  await waitText('[data-testid="strategy-markers"]','markers: 0')
  assert.equal(await api(`return fetch('/api/indicators/${fast.indicator_id}',{method:'DELETE'}).then(r=>r.status);`),404)
  assert.equal(await frozen(),frozenBefore,'historical assessment evidence stays immutable')
  log('SMA grid: duplicate removal, failed delete, strategy invalidation and frozen history passed')
  await reload();assert.equal(await pressed(10),false);assert.equal(await pressed(20),true)
  await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
  const mobile=await layout();assert.deepEqual(mobile.rows,[5,5,5,5]);assert.equal(mobile.overflow,false);assert.ok(mobile.minHeight>=44)
  await fs.writeFile(path.join(directory,'mobile.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await pageCdp.send('Emulation.clearDeviceMetricsOverride')
  // A completed write for 5m must not select an unrelated 1m button.
  await fill('[aria-label="Select chart timeframe"]','5m');await idle()
  assert.equal(await evaluate(`document.querySelectorAll('.sma-toggle[aria-pressed="true"]').length`),0)
  await evaluate(`delete window.__smaRelease;window.__smaFetch=window.fetch;window.fetch=async(u,o)=>{const r=await window.__smaFetch(u,o);if(o?.method==='POST'&&String(u)==='/api/indicators')await new Promise(resolve=>window.__smaRelease=resolve);return r}`)
  await clickButton('10');await waitFor(()=>evaluate(`typeof window.__smaRelease==='function'`),'5m response held')
  await fill('[aria-label="Select chart timeframe"]','1m')
  await evaluate('window.fetch=window.__smaFetch;window.__smaRelease()');await idle()
  assert.equal(await pressed(10),false,'late 5m response cannot relabel 1m')
  assert.equal((await stored()).filter(r=>r.timeframe==='5m'&&r.window===10).length,1)
  await fill('[aria-label="Select chart timeframe"]','5m');await idle();assert.equal(await pressed(10),true);await toggle(10,false)
  await fill('[aria-label="Select chart timeframe"]','1m');await idle()
  log('SMA grid: mobile layout and delayed timeframe response isolation passed')
  await fill('[aria-label="Select dashboard mode"]','replay')
  await waitFor(()=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent==='Start Replay'&&!b.disabled)`),'Replay ready')
  await clickButton('Start Replay');await waitText('[data-testid="replay-progress"]','Complete',30000)
  await clickButton('Indicator setup');await idle();await toggle(20,false)
  assert.ok(!(await chartIds()).includes(slow.indicator_id),'Replay removes the selected line')
  await toggle(20,true)
  const replayValues=await evaluate(`[...document.querySelectorAll('.indicator-values dd')].map(el=>el.textContent)`)
  assert.ok(replayValues.every(v=>v==='Warm-up gap'),'one observed Replay minute cannot reuse completed live-history SMA values')
  await fill('[aria-label="Select dashboard mode"]','live');await idle()
  assert.equal(await pressed(20),true)
  await clickButton('Indicator setup')
  for(const n of windows.slice(1))await clickButton(String(n))
  await idle();assert.equal((await stored()).length,0);assert.deepEqual(await chartIds(),[])
  assert.equal(await frozen(),frozenBefore)
  const counts=JSON.parse(await runPython(['-c',`import sqlite3,json,sys;c=sqlite3.connect(sys.argv[1]);print(json.dumps({t:c.execute('SELECT COUNT(*) FROM '+t).fetchone()[0] for t in ('paper_orders','paper_fills','decision_records')}));c.close()`,database]))
  assert.deepEqual(counts,{paper_orders:0,paper_fills:0,decision_records:0})
  await fs.writeFile(path.join(directory,'observed.json'),JSON.stringify({provenance:'Constructed native SQLite fixture, real Chrome button/keyboard operations; no Yahoo/model calls.',windows,columns:5,rows:4,all_twenty_selected:true,sqlite_and_chart_match:true,completed_mean_values_match:true,mobile,rapid_selections_queued:true,failed_add_and_delete_preserve_state:true,duplicate_window_removed:true,reload_persists:true,timeframe_race_isolated:true,replay_toggle_and_warmup:true,strategy_pair_cleared:true,historical_snapshot_unchanged:true,counts},null,2))
  log(`PASS SMA grid: all 20 presets, 4x5 desktop/mobile, queued clicks, accurate chart/API/SQLite values, reload, errors, duplicates, strategy reset, timeframe race, Replay and zero trades. Evidence: ${directory}`)
}
