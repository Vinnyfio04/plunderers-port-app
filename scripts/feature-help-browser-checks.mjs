import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

export async function featureHelpChecks({evaluate,pageCdp,clickButton,waitFor,waitText,state,evidenceRoot,log,harness}) {
  const before = await state()
  const calls = harness.requests.length
  await clickButton('Backtesting')
  await waitFor(()=>evaluate(`Boolean(document.querySelector('[aria-label="Backtest Ticker"]'))`),'backtest form initialized')
  const drafts = () => evaluate(`JSON.stringify(['Strategy order size','Paper share quantity','Chat message','Backtest Ticker'].map(label=>document.querySelector('[aria-label="'+label+'"]').value))`)
  const initialDrafts = await drafts()
  await evaluate('window.__helpCanvas=document.querySelector("[data-testid=market-chart] canvas")')
  const settle = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const show = async tab => {
    if (['Paper trading','Chat'].includes(tab) && await evaluate(`[...document.querySelectorAll('.workspace-menu-button')].some(b=>b.textContent.trim()===${JSON.stringify(tab)} && b.getAttribute('aria-expanded')==='true')`)) return
    await clickButton(tab)
  }
  const tap = async selector => {
    const point=await evaluate(`(async()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return null;
      el.scrollIntoView({block:'center'});await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      return r.width>0 && el.contains(document.elementFromPoint(x,y))?{x,y}:null;})()`)
    assert.ok(point,`${selector} is visible and receives pointer input`)
    await pageCdp.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1})
    await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1})
  }
  const cases = [
    ['Indicator setup','indicator-setup','Each button is an SMA length'],
    ['SMA strategy','sma-strategy','Apply strategy preview'],
    ['Decision analysis','decision-analysis','Ordinary assessments are advisory'],
    ['Decision analysis','paper-bot','Start paper bot authorizes'],
    ['Backtesting','backtesting','Use loaded chart range'],
    ['Paper trading','paper-trading','resets on refresh'],
    ['Inspect candle','inspect-candle','Unknown volume'],
    ['Feed status','feed-status','does not prove a fresh market observation'],
    ['Chat','chat','New chat starts separate'],
    ['Chat','saved-decision-voice','Start voice'],
  ]
  const observed=[]
  for (const [tab,id,text] of cases) {
    await show(tab)
    const selector=`[data-feature-help="${id}"] .feature-info-toggle`
    await waitFor(()=>evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)})?.getClientRects().length)`),`${id} info visible`)
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(selector)}).getAttribute('aria-expanded')`),'false')
    assert.equal(await evaluate(`Boolean(document.querySelector('#feature-help-${id}'))`),false,'descriptions start collapsed')
    await tap(selector)
    await waitText(`#feature-help-${id}`,text)
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(selector)}).getAttribute('aria-expanded')`),'true')
    const layout=await evaluate(`(()=>{const root=document.querySelector('[data-feature-help="${id}"]'),b=root.querySelector('button').getBoundingClientRect(),
      heading=root.querySelector('.feature-help-heading').getBoundingClientRect(),content=root.querySelector('.feature-help-content').getBoundingClientRect(),panel=document.querySelector('#workspace-panel').getBoundingClientRect();
      return {width:b.width,height:b.height,inFlow:content.top>=heading.bottom-1,contained:content.left>=panel.left && content.right<=panel.right};})()`)
    assert.ok(layout.width>=40 && layout.height>=40 && layout.inFlow && layout.contained,`${id} accessible, in-flow information`)
    // Escape closes the disclosure first, rather than the entire Workspace dock.
    await pageCdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
    await waitFor(()=>evaluate(`!document.querySelector('#feature-help-${id}')`),`${id} Escape dismissal`)
    assert.equal(await evaluate('document.querySelector("#workspace-panel").hidden'),false)
    assert.equal(await evaluate(`document.activeElement===document.querySelector(${JSON.stringify(selector)})`),true)
    // A real Enter activation also works, and a click elsewhere dismisses it.
    await pageCdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'})
    await pageCdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})
    await waitText(`#feature-help-${id}`,text)
    await tap('#workspace-panel-title')
    await waitFor(()=>evaluate(`!document.querySelector('#feature-help-${id}')`),`${id} outside dismissal`)
    observed.push({id,...layout,keyboard:true,outside_close:true})
  }
  await clickButton('SMA strategy')
  const controls=await evaluate(`(()=>{const r=s=>{const b=document.querySelector(s).getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,right:b.right};};
    return {fast:r('[aria-label="Fast SMA"]'),slow:r('[aria-label="Slow SMA"]'),size:r('[aria-label="Strategy order size"]'),apply:r('.strategy-form button')};})()`)
  assert.ok(Math.abs(controls.fast.y-controls.slow.y)<1 && controls.fast.right<=controls.slow.x,'fast/slow selections share one ordered row')
  assert.ok(controls.size.y>controls.fast.y && controls.apply.y>controls.size.y,'entry size precedes full-width action')
  const directory=path.join(evidenceRoot,`workspace-help-${Date.now()}`)
  await fs.mkdir(directory,{recursive:true})
  await clickButton('Decision analysis')
  await evaluate('document.querySelector("#workspace-panel").scrollTop=0;window.scrollTo(0,0)')
  await settle()
  await fs.writeFile(path.join(directory,'desktop-clean.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await tap('[data-feature-help="decision-analysis"] .feature-info-toggle')
  await settle()
  await fs.writeFile(path.join(directory,'desktop-info.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await tap('#workspace-panel-title')
  await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
  for(const tab of ['Indicator setup','SMA strategy','Decision analysis','Backtesting','Paper trading','Inspect candle','Feed status','Chat']) {
    await show(tab)
    await settle()
    assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true,`${tab} mobile has no horizontal overflow`)
  }
  await clickButton('Paper trading')
  await tap('[data-feature-help="paper-trading"] .feature-info-toggle')
  await waitText('#feature-help-paper-trading','resets on refresh')
  assert.ok(await evaluate('document.querySelector("[data-feature-help=paper-trading] button").getBoundingClientRect().height>=44'))
  assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true)
  await fs.writeFile(path.join(directory,'mobile-info.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await tap('[data-feature-help="paper-trading"] .feature-info-toggle')
  assert.equal(await drafts(),initialDrafts,'information controls preserve drafts')
  assert.equal(await evaluate('window.__helpCanvas===document.querySelector("[data-testid=market-chart] canvas")'),true)
  assert.equal((await state()).orders,before.orders)
  assert.equal(harness.requests.length,calls,'information never calls a model')
  await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:1400,height:1000,deviceScaleFactor:1,mobile:false})
  await clickButton('Indicators')
  await clickButton('Indicator setup')
  await fs.writeFile(path.join(directory,'observed.json'),JSON.stringify({provenance:'Constructed offline UI fixture; no provider or trading action',features:observed,controls,mobile_no_overflow:true,drafts_preserved:true,chart_preserved:true,model_calls:0},null,2))
  log(`PASS feature information: ten disclosures, keyboard/Escape/outside click, readable controls, preserved drafts/chart, desktop/mobile and zero model/trade actions. Evidence ${directory}`)
}
