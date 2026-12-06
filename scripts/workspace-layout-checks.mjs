import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

export async function workspaceLayoutChecks({ evaluate, pageCdp, fill, clickButton, waitFor, waitText, value, state, evidenceRoot, log, exerciseIndicators }) {
  const menus = ['Watchlist','Indicators','Paper trading','Market details','Chat']
  const visible = selector => evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)})?.getClientRects().length)`)
  const settle = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))')
  const panelOpen = () => evaluate(`!document.querySelector('[data-testid="workspace-panel"]').hidden`)
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.workspace-menu-button')].map(b=>b.textContent.trim())`),menus)
  assert.equal(await panelOpen(),false,'all menus start closed')
  await evaluate(`window.__layoutCanvas=document.querySelector('[data-testid="market-chart"] canvas');window.__workspaceAudio=document.querySelector('audio')`)
  const fullWidth = await evaluate(`document.querySelector('.workspace-main').getBoundingClientRect().width`)
  for (const menu of menus) {
    await clickButton(menu)
    await waitFor(()=>panelOpen(),`${menu} opens`)
    assert.equal(await value('#workspace-panel-title'),menu)
    assert.equal(await evaluate(`document.querySelectorAll('.workspace-menu-button[aria-expanded="true"]').length`),1)
  }
  await clickButton('Indicators')
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('[aria-label="Indicator tools"] [role="tab"]')].map(b=>b.textContent.trim())`),['Indicator setup','Decision analysis','Paper trading bot'])
  for (const [tab,selector] of [['Indicator setup','.sma-grid'],['Decision analysis','.decision-panel'],['Paper trading bot','.paper-bot-panel']]) {
    await clickButton(tab)
    await waitFor(()=>visible(selector),`${tab} visible`)
    assert.equal(await evaluate(`document.querySelectorAll('[data-workspace-menu="indicators"][role="tabpanel"]:not([hidden])').length`),1)
  }
  await clickButton('Indicator setup')
  assert.equal(await visible('.strategy-form'),true,'strategy functions share Indicator setup')
  assert.equal(await evaluate(`(()=>{const grid=document.querySelector('.sma-grid'),strategy=document.querySelector('.strategy-panel');return document.querySelectorAll('.strategy-form').length===1 && grid.closest('[role="tabpanel"]')===strategy.closest('[role="tabpanel"]') && strategy.getBoundingClientRect().top>=grid.getBoundingClientRect().bottom})()`),true,'one strategy form follows moving-average grid in the same tab')
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid="paper-bot"]').length===1 && document.querySelector('[data-testid="paper-bot"]').closest('[role="tabpanel"]').id==='workspace-view-indicators-bot' && !document.querySelector('.decision-panel [data-testid="paper-bot"]')`),true,'bot has one dedicated Indicators tab')
  await clickButton('Paper trading bot')
  await evaluate(`document.querySelector('#workspace-tab-indicators-bot').focus()`)
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37})
  await waitFor(()=>visible('.decision-panel'),'arrow-key tab navigation')
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
  await waitFor(async()=>!await panelOpen(),'Escape closes dock')
  assert.equal(await evaluate(`document.activeElement.dataset.testid`),'workspace-menu-indicators','Escape returns focus to menu')
  await clickButton('Indicators')
  await waitFor(()=>visible('.decision-panel'),'reopening retains selected sub-tab')
  await clickButton('Indicators')
  assert.equal(await panelOpen(),false,'active icon toggles closed')

  const drafts = [['Strategy order size','3'],['Paper share quantity','7'],['Chat message','Retained chat draft']]
  await clickButton('Backtesting')
  await waitFor(()=>visible('[aria-label="Backtest Ticker"]'),'backtest draft exists')
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('[aria-label="Market details tools"] [role="tab"]')].map(b=>b.textContent.trim())`),['Inspect candle','Feed status','Backtesting'])
  assert.equal(await evaluate(`document.querySelectorAll('.backtest-workspace').length===1 && document.querySelector('.backtest-workspace').closest('[role="tabpanel"]').id==='workspace-view-details-backtesting'`),true,'Backtesting has one mounted Market details panel')
  await evaluate(`document.querySelector('#workspace-tab-details-backtesting').focus()`)
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37})
  await waitFor(()=>visible('.feed-panel'),'Market details arrow-key navigation')
  await pageCdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39})
  await waitFor(()=>visible('.backtest-form'),'Market details returns to Backtesting')
  await fill('[aria-label="Backtest Ticker"]','KEEP')
  await evaluate(`window.__workspaceBacktestInput=document.querySelector('[aria-label="Backtest Ticker"]')`)
  for (const [label,text] of drafts) await fill(`[aria-label="${label}"]`,text)
  await clickButton('Market details')
  await clickButton('Feed status')
  await waitFor(()=>visible('.feed-panel'),'feed diagnostics visible')
  await clickButton('Inspect candle')
  await waitFor(()=>visible('[data-testid="candle-details"]'),'candle inspector visible')
  for (const [label,text] of [...drafts,['Backtest Ticker','KEEP']]) {
    assert.equal(await evaluate(`document.querySelector('[aria-label="${label}"]').value`),text,`${label} survives menu switches`)
  }
  assert.equal(await evaluate(`window.__workspaceBacktestInput===document.querySelector('[aria-label="Backtest Ticker"]') && window.__workspaceAudio===document.querySelector('audio')`),true,'backtest and voice elements stay mounted')
  assert.equal((await state()).orders,0,'navigation creates no orders')
  await evaluate(`window.__workspaceReloadMarker='old-document'`)
  await pageCdp.send('Page.reload',{ignoreCache:true})
  await waitFor(()=>evaluate(`window.__workspaceReloadMarker!=='old-document' && document.querySelectorAll('.workspace-menu-button').length===5 && !document.querySelector('[data-testid="sma-toggle-10"]').disabled`),'refreshed workspace ready')
  assert.equal(await panelOpen(),false,'refresh closes all menus')
  await evaluate(`window.__layoutCanvas=document.querySelector('[data-testid="market-chart"] canvas')`)
  await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:1009,height:871,deviceScaleFactor:1,mobile:false})
  await settle()
  const collapsedShot=await pageCdp.send('Page.captureScreenshot',{format:'png'})
  const structure=()=>evaluate(`(()=>{const main=document.querySelector('.workspace-main'),aside=document.querySelector('.workspace-panel');
    const m=main.getBoundingClientRect(),a=aside.getBoundingClientRect();
    const icons=[...document.querySelectorAll('.workspace-menu-button')].map(b=>b.getBoundingClientRect().top);
    return {chartLast:main.lastElementChild.classList.contains('chart-panel'),noPageOverflow:document.documentElement.scrollWidth<=innerWidth+1,
      oneIconRow:Math.max(...icons)-Math.min(...icons)<1,dockRight:!aside.hidden && a.left>=m.right-1,mobileAbove:!aside.hidden && a.bottom<=m.top+1}})()`)
  await clickButton('Indicators')
  await clickButton('Indicator setup')
  await settle()
  const desktop=await structure()
  assert.equal(desktop.dockRight,true)
  assert.equal(desktop.chartLast,true)
  assert.equal(desktop.noPageOverflow,true)
  assert.equal(desktop.oneIconRow,true)
  const dockWidth=await evaluate(`document.querySelector('.workspace-main').getBoundingClientRect().width`)
  await clickButton('Indicators')
  await settle()
  assert.ok(await evaluate(`document.querySelector('.workspace-main').getBoundingClientRect().width`)>dockWidth+200,'closing dock restores chart width')
  await clickButton('Indicators')
  await settle()
  if (exerciseIndicators) {
    await clickButton('Indicator setup')
    await clickButton('30')
    await waitText('.indicator-notice','SMA 30 on.')
    assert.equal((await state()).indicators.find(row=>row.name==='SMA 30').settings.window,30)
    await clickButton('30')
    await waitText('.indicator-notice','SMA 30 off.')
    assert.ok(!(await state()).indicators.some(row=>row.name==='SMA 30'))
    assert.equal((await state()).orders,0)
  }
  assert.equal(await evaluate(`window.__layoutCanvas===document.querySelector('[data-testid="market-chart"] canvas')`),true)
  await evaluate(`document.querySelector('[data-testid="market-chart"]').scrollIntoView({block:'center'})`)
  const chartMapState = async () => evaluate(`(()=>{const el=document.querySelector('[data-testid="market-chart"]');const style=getComputedStyle(el);
    return {visibleSpan:parseFloat(el.dataset.chartVisibleSpan),priceRange:JSON.parse(el.dataset.chartVisiblePriceRange),autoPrice:el.dataset.chartAutoPrice==='true',size:parseFloat(style.getPropertyValue('--chart-map-size')),x:parseFloat(style.getPropertyValue('--chart-map-x'))}})()`)
  const samePriceRange = (left, right) => Math.abs(left.from-right.from)<0.000001 && Math.abs(left.to-right.to)<0.000001
  const chartPoint = await evaluate(`(()=>{const r=document.querySelector('[data-testid="market-chart"]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  const mapBeforeHorizontalScroll = await chartMapState()
  const horizontalScrollStates = [mapBeforeHorizontalScroll]
  for (const deltaY of [-720, 720]) {
    await pageCdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...chartPoint, deltaX: 0, deltaY, modifiers: 8 })
    await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
    const current = await chartMapState()
    horizontalScrollStates.push(current)
    assert.ok(Math.abs(current.visibleSpan - mapBeforeHorizontalScroll.visibleSpan) < 0.000001,
      `Shift+wheel horizontal scroll preserves visible candle span (${current.visibleSpan} vs ${mapBeforeHorizontalScroll.visibleSpan})`)
    assert.equal(current.autoPrice,true,'horizontal navigation keeps native automatic price fitting enabled')
    assert.ok(Math.abs(current.size - mapBeforeHorizontalScroll.size) < 0.01,
      `Shift+wheel horizontal scroll preserves chart zoom (${current.size} vs ${mapBeforeHorizontalScroll.size})`)
  }
  const priceAxisPoint = await evaluate(`(()=>{const r=document.querySelector('[data-testid="market-chart"]').getBoundingClientRect();return{x:r.right-24,y:r.y+r.height*.45}})()`)
  await pageCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...priceAxisPoint, button: 'left', buttons: 1, clickCount: 1 })
  await pageCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: priceAxisPoint.x, y: priceAxisPoint.y+120, button: 'left', buttons: 1 })
  await pageCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: priceAxisPoint.x, y: priceAxisPoint.y+120, button: 'left', buttons: 0, clickCount: 1 })
  await pageCdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...chartPoint, deltaX: 0, deltaY: -240, modifiers: 8 })
  await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
  const manualPriceZoom = await chartMapState()
  assert.equal(manualPriceZoom.autoPrice,false,'deliberate price-axis scaling enters native manual mode')
  assert.equal(samePriceRange(manualPriceZoom.priceRange, mapBeforeHorizontalScroll.priceRange), false,
    'deliberate price-axis scaling remains available')
  await pageCdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...chartPoint, deltaX: 0, deltaY: 240, modifiers: 8 })
  await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
  const manualPriceZoomAfterScroll = await chartMapState()
  assert.ok(samePriceRange(manualPriceZoomAfterScroll.priceRange, manualPriceZoom.priceRange),
    'horizontal scroll preserves a manually selected y-axis range')
  // Opening and closing the dock retains the user's exact logical and price ranges.
  const beforeDockToggle=await chartMapState()
  await clickButton('Indicators')
  await settle()
  await clickButton('Indicators')
  await settle()
  const afterDockToggle=await chartMapState()
  assert.ok(Math.abs(afterDockToggle.visibleSpan-beforeDockToggle.visibleSpan)<.000001,'dock resize retains logical span')
  assert.ok(samePriceRange(afterDockToggle.priceRange,beforeDockToggle.priceRange),'dock resize retains manually scaled price axis')
  assert.equal(await evaluate(`window.__layoutCanvas===document.querySelector('[data-testid="market-chart"] canvas')`),true)
  const directory=path.join(evidenceRoot,`workspace-draft-a-${Date.now()}`)
  await fs.mkdir(directory,{recursive:true})
  await fs.writeFile(path.join(directory,'desktop-closed.png'),Buffer.from(collapsedShot.data,'base64'))
  await evaluate(`document.querySelector('.workspace-panel').scrollTop=0;window.scrollTo(0,0)`)
  await settle()
  await fs.writeFile(path.join(directory,'desktop-indicators.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  for (const menu of ['Paper trading','Market details','Chat']) {
    await clickButton(menu)
    await evaluate(`document.querySelector('.workspace-panel').scrollTop=0;window.scrollTo(0,0)`)
    await fs.writeFile(path.join(directory,menu.toLowerCase().replaceAll(' ','-')+'.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  }
  await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
  await clickButton('Indicators')
  await clickButton('Indicator setup')
  await settle()
  const mobile=await structure()
  assert.equal(mobile.noPageOverflow,true)
  assert.equal(mobile.oneIconRow,true)
  assert.equal(mobile.mobileAbove,true,'mobile dock precedes chart')
  await evaluate('window.scrollTo(0,0)')
  await fs.writeFile(path.join(directory,'mobile-indicators.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await clickButton('Indicators')
  await waitFor(async()=>!await panelOpen(),'mobile icon closes tool panel')
  assert.equal((await structure()).noPageOverflow,true)
  await pageCdp.send('Emulation.clearDeviceMetricsOverride')
  await settle()
  await evaluate('window.scrollTo(0,0)')
  await fs.writeFile(path.join(directory,'observed.json'),JSON.stringify({provenance:'Constructed offline fixture; no Yahoo/model call.',
    desktop,mobile,five_menus:true,all_tools_reachable:true,one_panel_at_a_time:true,keyboard_tabs_and_escape:true,
    drafts_backtests_voice_preserved:true,refresh_closes_all:true,indicator_toggle_sqlite_checked:exerciseIndicators,
    same_chart_canvas:true,chart_expands_when_closed:true,dock_preserves_logical_and_price_range:true,
    horizontal_scroll:{preserves_time_zoom:true,automatic_price_fitting:true,states:horizontalScrollStates},
    manual_price_zoom:{remains_available:true,before_scroll:manualPriceZoom,after_scroll:manualPriceZoomAfterScroll}},null,2))
  log(`PASS Draft A: five icons, right dock, all tool tabs, preserved drafts/voice/backtests, keyboard/focus, refresh, mobile layout, chart identity/pan/zoom${exerciseIndicators ? ' and indicator SQLite toggle' : ''}. Evidence: ${directory}`)
}
