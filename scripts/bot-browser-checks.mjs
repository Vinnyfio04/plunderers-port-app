import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

// Real controls, native SQLite and constructed source/model inputs. Never production.
export async function botChecks({evaluate,fill,clickButton,waitFor,waitText,value,pageCdp,runPython,database,evidenceRoot,restartBackend,harness,log}) {
  const api = source => evaluate(`(async()=>{${source}})()`)
  const status = () => api(`return fetch('/api/strategy-bot').then(r=>r.json());`)
  const deliver = (minute,price) => api(`const r=await fetch('/api/market-fixture',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    source_time:'2026-11-09T18:${minute}:50Z',receipt_time:'2026-11-09T18:${String(Number(minute)+1).padStart(2,'0')}:01Z',price:${price},volume:2000+${Number(minute)}})});if(!r.ok)throw Error(await r.text());return r.json();`)
  await waitFor(()=>evaluate(`document.querySelectorAll('[aria-label="Inspect candle by UTC timestamp"] option').length>=220`),'native bot chart')
  // Mark the preseeded source live without changing the completed baseline.
  await api(`const r=await fetch('/api/market-fixture',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source_time:'2026-11-09T18:10:05Z',receipt_time:'2026-11-09T18:10:06Z',price:100,volume:1000})});if(!r.ok)throw Error(await r.text());`)
  for (const n of [10,20]) {
    await clickButton(String(n))
    await waitText('.indicator-notice',`SMA ${n} on.`)
    await waitFor(()=>evaluate(`!document.querySelector('[data-testid="sma-toggle-${n}"]').disabled`),'saved SMA')
  }
  const ids=await api(`return Object.fromEntries((await fetch('/api/indicators?symbol=AAPL&timeframe=1m').then(r=>r.json())).instances.map(i=>[i.settings.window,String(i.indicator_id)]));`)
  await fill('[aria-label="Fast SMA"]',ids[10])
  await fill('[aria-label="Slow SMA"]',ids[20])
  await fill('[aria-label="Strategy order size"]','4')
  await clickButton('Apply strategy preview')
  await waitFor(()=>evaluate('!document.querySelector("[data-testid=bot-start]").disabled'),'ready bot start')
  await clickButton('Start paper bot')
  await waitText('[data-testid=bot-status]','Running in this tab')
  assert.equal(harness.requests.length,0,'Start does not make a model request or trade old candles')
  assert.equal((await status()).cycles.length,0)
  await deliver('10',120)
  await waitFor(async()=> (await status()).cycles[0]?.result?.status==='filled','automatic checked buy',45000)
  await waitText('[data-testid=bot-cycle]','4 shares')
  const buy=(await status()).cycles[0].result
  assert.equal(buy.action,'buy')
  assert.equal(buy.account_after.cash,99520)
  assert.equal(buy.account_after.shares,4)
  assert.equal(buy.fill.price,120)
  assert.equal(buy.account_after.average_cost,120)
  assert.equal(buy.data_kind,'test')
  assert.equal(harness.requests.length,2)
  await clickButton('Manual trading')
  await waitText('[data-testid=paper-cash]','$100000.00')
  assert.equal((await status()).running,true,'manual category preserves active bot session')
  assert.equal(await evaluate(`document.querySelector('.paper-panel').getClientRects().length>0 && !document.querySelector('[data-testid=paper-bot]').getClientRects().length`),true)
  await clickButton('Paper trading bot')
  await waitText('[data-testid=bot-status]','Running in this tab')
  assert.equal(harness.requests.length,2,'switching paper categories makes no assessment')
  await clickButton('Backtesting')
  await waitFor(()=>evaluate(`document.querySelector('[aria-label="Backtest Ticker"]')?.getClientRects().length>0`),'Backtesting opens under Market details during bot session')
  assert.equal((await status()).running,true,'moving between bot and Backtesting preserves the running session')
  assert.equal(harness.requests.length,2,'navigation alone makes no new assessment')
  await clickButton('Paper trading bot')
  await deliver('10',120)
  assert.equal((await status()).cycles.length,1,'duplicate receipt creates no extra cycle')
  await deliver('11',60)
  await waitFor(async()=> (await status()).cycles[0]?.result?.action==='close','automatic downward close',45000)
  const close=(await status()).cycles[0].result
  assert.equal(close.status,'filled')
  assert.equal(close.account_after.cash,99760)
  assert.equal(close.account_after.shares,0)
  assert.equal(close.valuation.realized_cents,-24000)
  await deliver('12',100)
  await waitFor(async()=> (await status()).cycles[0]?.result?.status==='no_order','automatic wait',45000)
  harness.state.failNextAnalyst=true
  await deliver('13',200)
  await waitFor(async()=> (await status()).cycles[0]?.result?.assessment_status==='unavailable','provider failure saved as skipped',45000)
  const skipped=(await status()).cycles[0].result
  assert.equal(skipped.status,'skipped')
  assert.equal(skipped.account_after.cash,99760)
  await waitText('[data-testid=bot-cycle]','skipped')
  await clickButton('Stop paper bot')
  await waitText('[data-testid=bot-status]','Stopped')
  const calls=harness.requests.length
  await deliver('14',220)
  assert.equal((await status()).cycles.length,4)
  assert.equal(harness.requests.length,calls)
  // Largest user-facing SMA retains previous/current values with a 200-bar PNG budget.
  await clickButton('200')
  await waitText('.indicator-notice','SMA 200 on.')
  const slow=await api(`return (await fetch('/api/indicators?symbol=AAPL&timeframe=1m').then(r=>r.json())).instances.find(i=>i.settings.window===200).indicator_id;`)
  await fill('[aria-label="Slow SMA"]',String(slow))
  await clickButton('Apply strategy preview')
  await waitFor(()=>evaluate('!document.querySelector("[data-testid=bot-start]").disabled'),'200-window setup ready')
  // Reproduce a status request made by the app before Start but delivered after it.
  await evaluate(`window.__botOriginalFetch=window.fetch;window.__botStatusHeld=false;
    window.fetch=async(...args)=>{const response=await window.__botOriginalFetch(...args);
      if(String(args[0])==='/api/strategy-bot' && !window.__botStatusHeld){
        const status=await response.clone().json();if(!status.running){window.__botStatusHeld=true;
          await new Promise(resolve=>window.__releaseBotStatus=resolve);}}
      return response;};`)
  await waitFor(()=>evaluate('window.__botStatusHeld'),'held pre-Start status response')
  await clickButton('Start paper bot')
  await waitText('[data-testid=bot-status]','Running in this tab')
  await evaluate(`window.__releaseBotStatus();window.fetch=window.__botOriginalFetch;
    new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
  assert.ok((await value('[data-testid=bot-status]')).includes('Running in this tab'),'late stopped response cannot clear the new owner token')
  await api(`const r=await fetch('/api/market-fixture',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source_time:'2026-11-09T18:15:50Z',receipt_time:'2026-11-09T18:17:01Z',price:230,volume:3000})});if(!r.ok)throw Error(await r.text());`)
  await waitFor(async()=> (await status()).cycles.length===5 && (await status()).cycles[0]?.result?.analyst_status==='not_run','stale source skipped without paid calls',45000)
  assert.equal((await status()).cycles[0].result.status,'skipped')
  assert.equal(harness.requests.length,calls)
  await clickButton('Stop paper bot')
  const folder=path.join(evidenceRoot,`paper-bot-${Date.now()}`)
  await fs.mkdir(folder,{recursive:true})
  await evaluate(`document.querySelector('[data-testid=bot-cycle]').scrollIntoView({block:'center'})`)
  await fs.writeFile(path.join(folder,'outcomes.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  const stored=JSON.parse(await runPython(['-c',`import sqlite3,json,sys; c=sqlite3.connect(sys.argv[1]); print(json.dumps(dict(cycles=c.execute('SELECT COUNT(*) FROM strategy_bot_cycles').fetchone()[0],decisions=c.execute('SELECT COUNT(*) FROM decision_records').fetchone()[0],legacy_fills=c.execute('SELECT COUNT(*) FROM paper_fills').fetchone()[0],cash=c.execute('SELECT cash_cents FROM strategy_accounts').fetchone()[0])))`,database]))
  assert.deepEqual(stored,{cycles:5,decisions:4,legacy_fills:0,cash:9976000})
  await restartBackend()
  await evaluate('window.__botOldDocument=true;location.reload()')
  await waitFor(()=>evaluate('!window.__botOldDocument && Boolean(document.querySelector("[data-testid=bot-status]"))'),'new bot document')
  await waitText('[data-testid=bot-status]','Stopped')
  await waitFor(()=>evaluate('document.querySelectorAll("[data-testid=bot-cycle]").length===5'),'saved bot outcomes after restart')
  await clickButton('Paper trading bot')
  assert.equal((await status()).running,false)
  assert.equal((await api(`return fetch('/api/strategy-account').then(r=>r.json());`)).cash,99760)
  assert.equal(harness.requests.length,calls,'restart never repeats paid calls or fills')
  await clickButton('Manual trading')
  await waitText('[data-testid=paper-cash]','$100000.00')
  await fs.writeFile(path.join(folder,'observed.json'),JSON.stringify({provenance:'Constructed native SQLite source receipts and stubbed models; no real Yahoo/model claim',buy,close,skipped,stored,provider_calls:calls,restart_stopped:true,late_status_guard:true,manual_cash:100000},null,2))
  log(`PASS automatic paper bot: visible Start/Stop, SMA10/20 buy/close/wait/provider skip, SMA200 warmup, SQLite balances/audit, duplicate and restart isolation. Evidence ${folder}`)
}
