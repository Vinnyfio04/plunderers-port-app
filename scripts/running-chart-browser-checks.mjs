import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

// Read-only navigation on the actual running workstation, never a seeded CSV/mock app.
export async function runningChartChecks({evaluate,pageCdp,fill,clickButton,waitFor,waitText,value,runPython,database,evidenceRoot,log,exceptions}) {
  const inventory=async()=>JSON.parse(await runPython(['-c',
    `import sqlite3,json,sys;from pathlib import Path;c=sqlite3.connect(Path(sys.argv[1]).resolve().as_uri()+'?mode=ro',uri=True);print(json.dumps({t:c.execute('SELECT COUNT(*) FROM '+t).fetchone()[0] for t in ('decision_records','decision_snapshots','paper_orders','paper_fills','strategy_accounts','indicator_instances')}));c.close()`,database]))
  const before=await inventory()
  const observed=[]
  const settle=()=>evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  for(const timeframe of ['1m','5m','1m']) {
    await fill('[aria-label="Select chart timeframe"]',timeframe)
    await waitFor(()=>evaluate(`document.querySelector('[data-testid="feed-interval"]')?.textContent===${JSON.stringify(timeframe)}
      && document.querySelectorAll('[aria-label="Inspect candle by UTC timestamp"] option').length>1
      && !document.querySelector('[data-testid="fit-chart"]').disabled
      && Boolean(document.querySelector('[data-testid="market-chart"]').dataset.chartVisibleLogicalRange)`),`${timeframe} history painted`,60000)
    await clickButton('Fit chart')
    await settle()
    const current=await evaluate(`fetch('/api/history?symbol=AAPL&timeframe=${timeframe}&limit=500&recent=true').then(r=>r.json())`)
    const latest=current.candles.at(-1).timestamp
    await waitFor(()=>evaluate(`document.querySelector('[aria-label="Inspect candle by UTC timestamp"]')?.options[document.querySelector('[aria-label="Inspect candle by UTC timestamp"]').options.length-1]?.value===${JSON.stringify(latest)}`),`${timeframe} replacement history matches API`,60000)
    await fill('[aria-label="Inspect candle by UTC timestamp"]',latest)
    await settle()
    const selected=await evaluate(`(()=>{const el=document.querySelector('[aria-label="Inspect candle by UTC timestamp"]');return {timestamp:el.value,count:el.options.length,close:Number(document.querySelector('[data-testid="detail-close"]').textContent),auto:document.querySelector('[data-testid="market-chart"]').dataset.chartAutoPrice}})()`)
    const candle=current.candles.find(c=>c.timestamp===selected.timestamp)
    assert.ok(candle,'selected visible candle exists in the real API history')
    assert.equal(selected.close,candle.close)
    assert.equal(selected.auto,'true')
    const painted=await evaluate(`(()=>{let count=0;for(const canvas of document.querySelectorAll('[data-testid="market-chart"] canvas')){
      const ctx=canvas.getContext('2d');if(!ctx)continue;const p=ctx.getImageData(0,0,canvas.width,canvas.height).data;
      for(let i=0;i<p.length;i+=4)if((p[i]<20&&p[i+1]>190&&p[i+2]>70&&p[i+2]<160)||(p[i]>200&&p[i+1]>30&&p[i+1]<100&&p[i+2]>40&&p[i+2]<100))count++;
    }return count})()`)
    assert.ok(painted>20,`candlestick/volume pixels painted for ${timeframe}, not just an empty canvas`)
    if(timeframe==='1m') {
      const stored=JSON.parse(await runPython(['-c',
        `import sqlite3,json,sys;from pathlib import Path;from datetime import datetime;c=sqlite3.connect(Path(sys.argv[1]).resolve().as_uri()+'?mode=ro',uri=True);t=int(datetime.fromisoformat(sys.argv[2].replace('Z','+00:00')).timestamp());r=c.execute("SELECT open,high,low,close,volume FROM candles_1m WHERE instrument_id=(SELECT instrument_id FROM instruments WHERE symbol='AAPL') AND minute_start=?",(t,)).fetchone();print(json.dumps(dict(zip(('open','high','low','close','volume'),r))));c.close()`,database,selected.timestamp]))
      for(const key of ['open','high','low','close','volume'])assert.equal(candle[key],stored[key],`actual SQLite ${key} matches API/UI`)
    }
    observed.push({timeframe,...selected,painted_pixels:painted,source:current.source})
  }
  await evaluate('window.__runningChartReload=true')
  await pageCdp.send('Page.reload',{ignoreCache:true})
  await waitFor(()=>evaluate(`!window.__runningChartReload && document.querySelectorAll('[aria-label="Inspect candle by UTC timestamp"] option').length>1
    && Boolean(document.querySelector('[data-testid="market-chart"]')?.dataset.chartVisibleLogicalRange)`),'real app reload restores chart',60000)
  await clickButton('Fit chart')
  const directory=path.join(evidenceRoot,`running-chart-${Date.now()}`)
  await fs.mkdir(directory,{recursive:true})
  await evaluate(`document.querySelector('[data-testid="market-chart"]').scrollIntoView({block:'center'})`)
  await settle()
  await fs.writeFile(path.join(directory,'actual-sqlite-chart.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await clickButton('Indicator setup')
  const configured=await evaluate(`fetch('/api/indicators?symbol=AAPL&timeframe=1m').then(r=>r.json()).then(r=>r.instances)`)
  const savedWindows=configured.filter(i=>i.type==='sma').map(i=>i.settings.window)
  await waitFor(()=>evaluate(`document.querySelectorAll('.sma-toggle').length===20 && [...document.querySelectorAll('.sma-toggle')].every(b=>(b.getAttribute('aria-pressed')==='true')===${JSON.stringify(savedWindows)}.includes(Number(b.textContent)))`),'saved SMA selections loaded after reload',20000)
  const presets=await evaluate(`[...document.querySelectorAll('.sma-toggle')].map(b=>({window:Number(b.textContent),selected:b.getAttribute('aria-pressed')==='true'}))`)
  assert.deepEqual(presets.map(p=>p.window),Array.from({length:20},(_,i)=>(i+1)*10))
  for(const preset of presets)assert.equal(preset.selected,configured.some(i=>i.type==='sma'&&i.settings.window===preset.window))
  assert.equal(await evaluate(`document.querySelectorAll('.indicator-panel form,.indicator-panel input,.indicator-panel select').length`),0)
  await evaluate(`document.querySelector('.workspace-panel').scrollTop=0;window.scrollTo(0,0)`)
  await fs.writeFile(path.join(directory,'actual-sma-grid.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await clickButton('Decision analysis')
  await evaluate(`document.querySelector('.workspace-panel').scrollTop=0;window.scrollTo(0,0)`)
  await settle()
  await fs.writeFile(path.join(directory,'actual-decision-clean.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  assert.equal(await evaluate(`document.querySelector('[data-feature-help=decision-analysis] button').getAttribute('aria-expanded')`),'false')
  await evaluate(`const button=document.querySelector('[data-feature-help=decision-analysis] button');button.scrollIntoView({block:'center'});button.focus({preventScroll:true})`)
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'})
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})
  await waitText('#feature-help-decision-analysis','Ordinary assessments are advisory')
  await fs.writeFile(path.join(directory,'actual-decision-info.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
  await waitFor(()=>evaluate(`!document.querySelector('#feature-help-decision-analysis') && !document.querySelector('#workspace-panel').hidden`),'information closes before Workspace')
  await clickButton('Market details')
  await clickButton('Feed status')
  await waitText('[data-testid="socket-status"]','connected',30000)
  const market = await evaluate(`fetch('/api/history?symbol=AAPL&timeframe=1m&limit=1').then(r=>r.json()).then(r=>r.market)`)
  if (['open','closed'].includes(market?.status)) {
    await waitText('[data-testid="market-session-label"]',market.status === 'open' ? 'Market Open' : 'Market Closed')
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-testid="market-session-label"]')).color`),market.status === 'open' ? 'rgb(23, 99, 52)' : 'rgb(160, 32, 32)')
  }
  assert.equal(await evaluate(`document.querySelector('[data-testid="history-freshness"]').closest('[role="tabpanel"]').id`),'workspace-view-details-feed')
  assert.equal(await evaluate(`document.querySelectorAll('.workspace-main .sample-notice,.workspace-main .market-session-notice').length`),0,'loaded chart keeps notices in Market details')
  const status={upstream:await value('[data-testid="feed-status"]'),local_socket:await value('[data-testid="socket-status"]'),source:await value('[data-testid="feed-source"]')}
  await evaluate(`document.querySelector('.workspace-panel').scrollTop=0;window.scrollTo(0,0)`)
  await fs.writeFile(path.join(directory,'actual-feed-status.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await clickButton('Chat')
  await evaluate(`document.querySelector('.workspace-panel').scrollTop=0;window.scrollTo(0,0)`)
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid="chat-assistant-message"]').length`),0,'descriptive greeting is in Chat information')
  assert.equal(await evaluate(`Boolean(document.querySelector('[data-testid="voice-decision-summary"]'))`),false,'saved decision audit starts hidden')
  assert.equal(await evaluate(`document.querySelector('[aria-label="Voice answer"]').getClientRects().length`),0,'empty audio player starts hidden')
  await settle()
  await fs.writeFile(path.join(directory,'actual-chat-clean.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  assert.equal(await evaluate(`document.querySelector('.voice-panel').hidden`),true,'voice controls start behind microphone')
  await evaluate(`document.querySelector('[data-testid="chat-voice-toggle"]').click()`)
  await evaluate(`const info=document.querySelector('[data-feature-help="saved-decision-voice"] button');info.scrollIntoView({block:'center'});info.focus()`)
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'})
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})
  await waitText('#feature-help-saved-decision-voice','Paper outcome:')
  assert.equal(await evaluate(`Boolean(document.querySelector('#feature-help-saved-decision-voice [data-testid="voice-decision-summary"]'))`),true,'actual saved audit remains readable in information')
  await fs.writeFile(path.join(directory,'actual-chat-info.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
  await waitFor(()=>evaluate(`!document.querySelector('#feature-help-saved-decision-voice')`),'saved voice information closes')
  assert.deepEqual(exceptions,[],'actual app has no uncaught browser exception')
  assert.deepEqual(await inventory(),before,'view verification creates no account, decision, snapshot, order or fill')
  await fs.writeFile(path.join(directory,'observed.json'),JSON.stringify({provenance:'Actual existing app at 127.0.0.1:5173 and production SQLite cached history; read-only navigation; no market/model fixtures or trade/model request.',
    observed,status,sma_presets:presets,information_disclosure_verified:true,reload_passed:true,sqlite_api_ui_match:true,uncaught_errors:exceptions,no_account_or_decision_writes:true},null,2))
  log(`PASS running workstation: actual SQLite/API/UI candles and pixels, 1m/5m switch, reload, connected local socket, no browser errors or account/decision/order writes. Evidence: ${directory}`)
}
