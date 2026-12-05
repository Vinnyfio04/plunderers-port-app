import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

export async function paperSessionChecks({ evaluate, fill, clickButton, waitFor, waitText, value,
  pageCdp, state, appendCandle, evidenceRoot, database, runPython, log }) {
  const evidence = path.join(evidenceRoot, `paper-session-${Date.now()}`)
  await fs.mkdir(evidence, { recursive: true })
  const before = await state()
  const storage = () => evaluate(`(async()=>({local:Object.entries(localStorage),session:Object.entries(sessionStorage),
    cookies:document.cookie,databases:await indexedDB.databases()}))()`)
  const beforeStorage = await storage()
  const entry = () => evaluate(`document.querySelector('[data-testid="market-chart"]').dataset.positionEntry`)
  const cash = () => value('[data-testid="paper-cash"]')
  await waitText('[data-testid="paper-cash"]', '$100000.00')
  await waitFor(async()=>evaluate(`document.querySelector('.paper-trade-row button') && !document.querySelector('.paper-trade-row button').disabled`),'tradable cached price')
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.paper-trade-row button')].map(b=>b.textContent)`), ['Buy','Sell'])
  assert.equal(await evaluate(`document.querySelectorAll('.paper-panel .feature-info-toggle[aria-label="About Paper trading"]').length`),1)
  assert.equal(await evaluate(`document.querySelectorAll('.paper-panel input').length`),1)
  await fill('[aria-label="Inspect candle by UTC timestamp"]','2026-11-09T14:30:00Z')
  await fill('[aria-label="Paper share quantity"]','0')
  await clickButton('Buy')
  await waitText('[data-testid="paper-error"]','positive whole')
  assert.equal(await cash(),'$100000.00')
  await fill('[aria-label="Paper share quantity"]','1.5')
  await clickButton('Buy')
  await waitText('[data-testid="paper-error"]','positive whole')
  await fill('[aria-label="Paper share quantity"]','1000000')
  await clickButton('Buy')
  await waitText('[data-testid="paper-error"]','Insufficient cash')
  await fill('[aria-label="Paper share quantity"]','1')
  await clickButton('Sell')
  await waitText('[data-testid="paper-error"]','Insufficient shares')

  // Real request held at the browser: two clicks must produce one calculation/fill.
  await evaluate(`window.__paperFetch=window.fetch;window.__paperRequests=0;window.__entryLabels=[];
    const draw=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
      if(String(text).includes('Avg entry'))window.__entryLabels.push(String(text));return draw.call(this,text,...args)};
    window.fetch=async(...args)=>{if(String(args[0])==='/api/paper-session/trade'){
      window.__paperRequests++;await new Promise(resolve=>{window.__releasePaper=resolve})}return window.__paperFetch(...args)}`)
  await fill('[aria-label="Paper share quantity"]','4')
  await clickButton('Buy')
  await waitFor(async()=>evaluate(`typeof window.__releasePaper==='function'`),'held trade')
  await evaluate(`document.querySelector('.paper-trade-row button').click();window.__releasePaper()`)
  await waitText('[data-testid="paper-cash"]','$99964.00')
  await waitText('[data-testid="paper-shares"]','4')
  assert.equal(await evaluate('window.__paperRequests'),1)
  await evaluate('window.fetch=window.__paperFetch')
  assert.equal(Number(await entry()),9,'latest close used, not inspected $10')
  await waitFor(async()=>evaluate(`window.__entryLabels.length>0`),'painted entry-axis label')
  await waitText('[data-testid="paper-transactions"]','Buy 4 AAPL · $9.00')

  await appendCandle(33,13)
  await fill('[aria-label="Select chart timeframe"]','5m')
  await fill('[aria-label="Select chart timeframe"]','1m')
  await waitFor(async()=>evaluate(`Boolean(document.querySelector('[aria-label="Inspect candle by UTC timestamp"] option[value="2026-11-09T14:33:00Z"]'))`),'later chart')
  await waitText('[data-testid="paper-quote"]','$13.00')
  await fill('[aria-label="Paper share quantity"]','2')
  await clickButton('Buy')
  await waitText('[data-testid="paper-cash"]','$99938.00')
  assert.ok(Math.abs(Number(await entry())-62/6)<1e-10,'weighted average line')
  await fill('[aria-label="Paper share quantity"]','1')
  await clickButton('Sell')
  await waitText('[data-testid="paper-cash"]','$99951.00')
  assert.equal(Number(await entry()),10.334,'partial sell preserves proportional cent-based basis')
  await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:1009,height:871,deviceScaleFactor:1,mobile:false})
  await evaluate(`document.querySelector('.paper-panel').scrollIntoView()`)
  await fs.writeFile(path.join(evidence,'open-position.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))

  // Failure cannot debit cash; subsequent successful trades remain possible.
  await evaluate(`window.fetch=async(...args)=>{if(String(args[0])==='/api/paper-session/trade')throw new Error('TEST DATA network failure');return window.__paperFetch(...args)}`)
  await clickButton('Buy')
  await waitText('[data-testid="paper-error"]','TEST DATA network failure')
  assert.equal(await cash(),'$99951.00')
  await evaluate('window.fetch=window.__paperFetch')

  // A saved image/snapshot must not include the private account or its price line.
  await evaluate(`window.__captureEntries=[]; const png=HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL=function(...args){window.__captureEntries.push(document.querySelector('[data-testid="market-chart"]').dataset.positionEntry);return png.apply(this,args)}`)
  await fill('[aria-label="Inspect candle by UTC timestamp"]','2026-11-09T14:33:00Z')
  await clickButton('Ask about chart')
  await waitText('[data-testid="decision-answer-action"]','buy',30000)
  assert.ok((await evaluate('window.__captureEntries')).every(v=>v===''),'entry line absent during PNG encoding')
  assert.equal(Number(await entry()),10.334,'entry line restored after capture')
  const snapshot = JSON.parse(await runPython(['-c',`import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); print(c.execute('SELECT snapshot_json FROM decision_snapshots ORDER BY rowid DESC LIMIT 1').fetchone()[0])`,database]))
  assert.deepEqual([snapshot.paper_position.cash,snapshot.paper_position.shares],[100000,0])
  assert.ok(snapshot.account_context.includes('Strategy paper account'))
  assert.ok(snapshot.strategy_account.account_id.startsWith('strategy_'))
  assert.deepEqual([snapshot.strategy_account.cash,snapshot.strategy_account.shares],[100000,0], 'separate Strategy account, not private manual account')
  assert.equal(await cash(),'$99951.00','assessment never trades')

  await fill('[aria-label="Select dashboard mode"]','replay')
  await waitFor(async()=>evaluate(`Boolean(document.querySelector('[aria-label="Select saved symbol"] option[value="OTHER"]'))`),'second fixture ticker')
  await waitFor(async()=>evaluate(`!document.querySelector('[aria-label="Select saved symbol"]').disabled`),'Replay selection ready')
  await fill('[aria-label="Select saved symbol"]','OTHER')
  await waitText('[data-testid="paper-shares"]','0')
  await waitFor(async()=>evaluate(`document.querySelector('.paper-trade-row button').disabled`),'Replay read only')
  assert.equal(await entry(),'','no manual line on historical Replay')
  await fill('[aria-label="Select dashboard mode"]','live')
  await waitFor(async()=>Number(await entry())===10.334,'live entry restored')
  await waitFor(async()=>evaluate(`!document.querySelector('.paper-trade-row button').disabled`),'live quote and context ready')
  await waitText('[data-testid="paper-shares"]','5')
  await evaluate(`window.fetch=async(...args)=>String(args[0]).startsWith('/api/paper-session/quote')
    ?new Response(JSON.stringify({quote:null}),{headers:{'Content-Type':'application/json'}}):window.__paperFetch(...args)`)
  await waitText('[data-testid="paper-quote"]','No available price')
  assert.ok(await evaluate(`document.querySelector('.paper-trade-row button').disabled`),'missing quote disables trading')
  await evaluate('window.fetch=window.__paperFetch')
  await waitFor(async()=>evaluate(`!document.querySelector('.paper-trade-row button').disabled`),'quote recovery')
  await fill('[aria-label="Paper share quantity"]','5')
  await clickButton('Sell')
  await waitText('[data-testid="paper-cash"]','$100016.00')
  await waitText('[data-testid="paper-shares"]','0')
  await waitFor(async()=>await entry()==='','entry removed after close')
  assert.equal(await evaluate(`document.querySelectorAll('.paper-transaction').length`),4)
  assert.deepEqual(await storage(),beforeStorage,'no browser persistence')
  await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
  await evaluate(`document.querySelector('.paper-panel').scrollIntoView()`)
  assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth+1`),'mobile fits')
  await fs.writeFile(path.join(evidence,'mobile-transactions.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await pageCdp.send('Page.reload',{ignoreCache:true})
  await waitText('[data-testid="paper-cash"]','$100000.00')
  await waitText('[data-testid="paper-transactions"]','No transactions this session.')
  await waitFor(async()=>await entry()==='','reloaded chart has no entry line')
  const after = await state()
  for (const field of ['accounts','cash','shares','fills','orders','automation']) assert.deepEqual(after[field],before[field],`archived ${field} unchanged`)
  assert.equal(after.accounts,0,'manual trading creates no stored account')
  const observed={provenance:'Constructed CSV/model fixtures, isolated SQLite; not live Yahoo evidence.',
    sequence:['Buy 4 @9: 99964 cash','Buy 2 @13: 99938 cash, average 10.3333333333',
      'Sell 1 @13: 99951 cash, average 10.334 after cent basis rounding','Sell 5 @13: 100016 cash, flat'],
    storage:'Browser storage and archived ledger unchanged; reload reset to 100000/flat/empty.',
    checked:['invalid quantities','overspending','overselling','double click','network failure','latest price vs inspected candle',
      'painted entry label','average/partial/full close','capture privacy','advisory isolation','Replay read only','ticker switch','missing quote/recovery','mobile','reload'],
    mismatches:[]}
  await fs.writeFile(path.join(evidence,'observed.json'),JSON.stringify(observed,null,2))
  await pageCdp.send('Emulation.clearDeviceMetricsOverride')
  log(`PASS page-only paper account: cash/transactions/entry agree; guards, capture privacy, failures and reload reset. Evidence: ${evidence}`)
}
