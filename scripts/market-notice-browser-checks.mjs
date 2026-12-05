import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

// Constructed session metadata over the existing isolated candle fixture.
export async function marketNoticeChecks({evaluate,pageCdp,clickButton,waitFor,waitText,evidenceRoot,log}) {
  const directory = path.join(evidenceRoot, `market-notices-${Date.now()}`)
  await fs.mkdir(directory, {recursive:true})
  await evaluate(`window.__noticeCanvas=document.querySelector('[data-testid="market-chart"] canvas');
    window.__noticeFetch=window.fetch;
    window.fetch=async(...args)=>{
      const response=await window.__noticeFetch(...args);
      if(!String(args[0]).includes('/api/history?')) return response;
      const body=await response.json();
      body.market=window.__noticeSession ? {status:window.__noticeSession,label:'Market '+window.__noticeSession,next_open:'2026-12-07T14:30:00Z'} : null;
      body.message='Loading Yahoo 1m history; saved candles remain available.';
      return new Response(JSON.stringify(body),{status:response.status,headers:response.headers});
    }`)
  const observed = []
  for (const session of ['closed','open',null]) {
    await evaluate(`window.__noticeSession=${JSON.stringify(session)}`)
    await clickButton('Latest · UTC')
    await waitText('[data-testid="history-message"]','Loading Yahoo 1m history')
    await waitFor(()=>evaluate(`document.querySelector('[data-testid="market-session-label"]')?.textContent===${JSON.stringify(session ? `Market ${session === 'open' ? 'Open' : 'Closed'}` : undefined)}`),'session title updated')
    const layout = await evaluate(`(()=>{
      const label=document.querySelector('[data-testid="market-session-label"]'),title=document.querySelector('.instrument-title h1');
      return {text:label?.textContent??null,color:label?getComputedStyle(label).color:null,
        beside_title:!label || (label.parentElement===title.parentElement && label.getBoundingClientRect().left>title.getBoundingClientRect().right),
        main_notices:document.querySelectorAll('.workspace-main [data-testid="history-freshness"],.workspace-main [data-testid="history-message"],.workspace-main [data-testid="market-session"]').length,
        details_notices:document.querySelectorAll('#workspace-view-details-feed [data-testid="history-freshness"],#workspace-view-details-feed [data-testid="history-message"]').length};})()`)
    assert.equal(layout.main_notices,0,'long notices removed from the chart column')
    assert.equal(layout.details_notices,2,'history and loading information retained in Feed status')
    assert.equal(layout.beside_title,true)
    assert.equal(layout.color,session === 'closed' ? 'rgb(160, 32, 32)' : session === 'open' ? 'rgb(23, 99, 52)' : null)
    observed.push({session,...layout})
    if (!session) continue
    await clickButton('Feed status')
    await waitText('[data-testid="market-session"]','Next open 2026-12-07T14:30:00Z')
    await evaluate(`document.querySelector('#workspace-panel').scrollTop=0;window.scrollTo(0,0)`)
    await fs.writeFile(path.join(directory,`${session}-desktop.png`),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
    await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
    assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true,'mobile layout fits')
    assert.equal(await evaluate(`document.querySelector('[data-testid="market-session-label"]').getBoundingClientRect().right<=innerWidth`),true,'mobile session label fits')
    await fs.writeFile(path.join(directory,`${session}-mobile.png`),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
    await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:1400,height:1000,deviceScaleFactor:1,mobile:false})
  }
  await evaluate('window.fetch=window.__noticeFetch')
  await clickButton('Latest · UTC')
  await waitFor(()=>evaluate(`!document.querySelector('[data-testid="history-message"]')`),'original fixture restored')
  assert.equal(await evaluate(`window.__noticeCanvas===document.querySelector('[data-testid="market-chart"] canvas')`),true,'same chart retained')
  await clickButton('Indicators')
  await clickButton('Indicator setup')
  await fs.writeFile(path.join(directory,'observed.json'),JSON.stringify({provenance:'Constructed offline session metadata; unchanged fixture candle data; no actual Yahoo/session observation.',observed,mobile_no_overflow:true,chart_preserved:true},null,2))
  log(`PASS chart market notices: details relocation, red closed/green open/unknown status, desktop/mobile and chart identity. Evidence ${directory}`)
}
