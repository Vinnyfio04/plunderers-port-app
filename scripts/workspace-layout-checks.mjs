import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

export async function workspaceLayoutChecks({ evaluate, pageCdp, fill, clickButton, waitFor, waitText, value, state, evidenceRoot, log, exerciseIndicators }) {
  const initial = await evaluate(`[...document.querySelectorAll('.workspace-sidebar > details')].map(section=>({name:section.querySelector('summary').textContent,open:section.open}))`)
  assert.ok(initial.length > 0, 'Workspace sections exist')
  assert.ok(initial.every(section=>!section.open), 'all Workspace sections start collapsed')
  for (let index=0;index<initial.length;index++) {
    await waitFor(async()=>{
      if (await evaluate(`document.querySelectorAll('.workspace-sidebar > details')[${index}].open`)) return true
      const point = await evaluate(`(async()=>{const summary=document.querySelectorAll('.workspace-sidebar > details')[${index}].querySelector('summary');
        summary.scrollIntoView({block:'center'});await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const r=summary.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
        return summary.contains(document.elementFromPoint(x,y))?{x,y}:null})()`)
      if (!point) return false
      for (const type of ['mousePressed','mouseReleased']) await pageCdp.send('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1})
      return evaluate(`document.querySelectorAll('.workspace-sidebar > details')[${index}].open`)
    }, `opening ${initial[index].name}`)
  }
  await evaluate(`window.__workspaceReloadMarker='old-document'`)
  await pageCdp.send('Page.reload',{ignoreCache:true})
  await waitFor(async()=>evaluate(`window.__workspaceReloadMarker!=='old-document' && document.querySelectorAll('.workspace-sidebar > details').length===${initial.length} && !document.querySelector('.indicator-form button').disabled`),'refreshed workspace ready')
  assert.equal(await evaluate(`document.querySelectorAll('.workspace-sidebar > details[open]').length`),0,'refresh collapses every previously opened section')
  const original = await evaluate(`(()=>{const aside=document.querySelector('.workspace-sidebar');
    window.__layoutCanvas=document.querySelector('[data-testid="market-chart"] canvas');
    const sections=[...aside.children].filter(el=>el.tagName==='DETAILS');
    return sections.map(el=>el.open)})()`)
  await pageCdp.send('Emulation.setDeviceMetricsOverride', { width: 1009, height: 871, deviceScaleFactor: 1, mobile: false })
  const collapsedShot = await pageCdp.send('Page.captureScreenshot', { format: 'png' })
  const structure = async () => evaluate(`(()=>{const main=document.querySelector('.workspace-main'),aside=document.querySelector('.workspace-sidebar');
    return {chartLast:main.lastElementChild?.classList.contains('chart-panel'),
      toolsInSidebar:['.indicator-dock','.inspector','.feed-panel','.backtest-workspace','.attribution'].every(selector=>Boolean(aside.querySelector(selector))),
      noPageOverflow:document.documentElement.scrollWidth<=window.innerWidth+1,
      sidebarWidth:aside.getBoundingClientRect().width}})()`)
  assert.deepEqual(await structure(), { chartLast: true, toolsInSidebar: true, noPageOverflow: true, sidebarWidth: 336 })
  const point = await evaluate(`(()=>{const summary=document.querySelector('[data-testid="indicator-dock"] > summary');
    summary.scrollIntoView({block:'center'});const r=summary.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  for (const type of ['mousePressed', 'mouseReleased']) await pageCdp.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 })
  await waitFor(async () => evaluate(`document.querySelector('[data-testid="indicator-dock"]').open`), 'real click opens Indicators dropdown')
  assert.equal(await evaluate(`document.querySelector('.indicator-panel').getBoundingClientRect().width<=document.querySelector('.workspace-sidebar').clientWidth`), true)
  if (exerciseIndicators) {
    await waitFor(async () => evaluate(`!document.querySelector('.indicator-form button').disabled`), 'ready sidebar indicator controls')
    await fill('[aria-label="Indicator type"]', 'sma')
    await fill('[aria-label="Indicator name"]', 'Sidebar SMA')
    await fill('[aria-label="Indicator window"]', '3')
    await clickButton('Add indicator')
    await waitText('.indicator-list', 'Sidebar SMA')
    let stored = (await state()).indicators.find(row => row.name === 'Sidebar SMA')
    assert.equal(stored.settings.window, 3)
    const indicatorId = await evaluate(`fetch('/api/indicators?symbol=AAPL&timeframe=1m').then(r=>r.json()).then(data=>data.instances.find(row=>row.name==='Sidebar SMA').indicator_id)`)
    await evaluate(`document.querySelector('[data-testid="candle-inspector-dock"]').open=true`)
    await fill('[aria-label="Inspect candle by UTC timestamp"]', '2026-11-09T14:32:00Z')
    await waitText(`[data-testid="indicator-value-${indicatorId}"]`, '10.333333333333334 price')
    await fill('[aria-label="Sidebar SMA window"]', '2')
    await clickButton('Update Sidebar SMA')
    await waitText(`[data-testid="indicator-value-${indicatorId}"]`, '10.5 price')
    stored = (await state()).indicators.find(row => row.name === 'Sidebar SMA')
    assert.equal(stored.settings.window, 2)
    assert.equal((await state()).orders, 0)
  }
  assert.equal(await evaluate(`window.__layoutCanvas===document.querySelector('[data-testid="market-chart"] canvas')`), true)
  const chartMapState = async () => evaluate(`(()=>{const el=document.querySelector('[data-testid="market-chart"]');const style=getComputedStyle(el);
    return {visibleSpan:parseFloat(el.dataset.chartVisibleSpan),priceRange:JSON.parse(el.dataset.chartVisiblePriceRange),size:parseFloat(style.getPropertyValue('--chart-map-size')),x:parseFloat(style.getPropertyValue('--chart-map-x'))}})()`)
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
    assert.ok(samePriceRange(current.priceRange, mapBeforeHorizontalScroll.priceRange),
      `Shift+wheel horizontal scroll preserves y-axis range (${JSON.stringify(current.priceRange)} vs ${JSON.stringify(mapBeforeHorizontalScroll.priceRange)})`)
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
  assert.equal(samePriceRange(manualPriceZoom.priceRange, mapBeforeHorizontalScroll.priceRange), false,
    'deliberate price-axis scaling remains available')
  await pageCdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...chartPoint, deltaX: 0, deltaY: 240, modifiers: 8 })
  await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
  const manualPriceZoomAfterScroll = await chartMapState()
  assert.ok(samePriceRange(manualPriceZoomAfterScroll.priceRange, manualPriceZoom.priceRange),
    'horizontal scroll preserves a manually selected y-axis range')
  const directory = path.join(evidenceRoot, `workspace-sidebar-${Date.now()}`)
  await fs.mkdir(directory, { recursive: true })
  await fs.writeFile(path.join(directory, 'workspace_collapsed_on_refresh.png'), Buffer.from(collapsedShot.data, 'base64'))
  await evaluate(`document.querySelector('.indicator-dock').scrollIntoView({block:'nearest'});window.scrollTo(0,0)`)
  let shot = await pageCdp.send('Page.captureScreenshot', { format: 'png' })
  await fs.writeFile(path.join(directory, 'indicators_in_workspace.png'), Buffer.from(shot.data, 'base64'))
  await pageCdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await evaluate(`document.querySelectorAll('.workspace-sidebar > details').forEach(el=>el.open=false)`)
  const mobile = await structure()
  assert.equal(mobile.noPageOverflow, true)
  assert.equal(mobile.chartLast, true)
  assert.equal(await evaluate(`document.querySelector('.workspace-sidebar').getBoundingClientRect().bottom<=document.querySelector('.workspace-main').getBoundingClientRect().top+1`), true,
    'mobile tools precede the main chart, with no tools below it')
  await evaluate(`document.querySelector('[data-testid="market-chart"]').scrollIntoView({block:'end'})`)
  shot = await pageCdp.send('Page.captureScreenshot', { format: 'png' })
  await fs.writeFile(path.join(directory, 'mobile_chart_last.png'), Buffer.from(shot.data, 'base64'))
  await pageCdp.send('Emulation.clearDeviceMetricsOverride')
  await evaluate(`(()=>{const sections=[...document.querySelector('.workspace-sidebar').children].filter(el=>el.tagName==='DETAILS');
    const original=${JSON.stringify(original)};sections.forEach((el,i)=>el.open=original[i]);document.querySelector('.workspace-sidebar').scrollTop=0;window.scrollTo(0,0)})()`)
  await fs.writeFile(path.join(directory, 'observed.json'), JSON.stringify({ label: 'Constructed offline browser fixture; no live Yahoo/model call.',
    desktop: { width: 1009, height: 871, chart_last: true, tools_in_sidebar: true, page_overflow: false },
    mobile: { width: 390, height: 844, chart_last: true, tools_before_chart: true, page_overflow: false },
    indicator_create_update_sqlite_checked: exerciseIndicators, same_chart_canvas: true,
    horizontal_scroll: { preserves_time_zoom: true, preserves_price_axis: true, states: horizontalScrollStates },
    manual_price_zoom: { remains_available: true, before_scroll: manualPriceZoom, after_scroll: manualPriceZoomAfterScroll },
    all_sections_start_collapsed:true, all_open_by_click:true, refresh_collapses_all:true }, null, 2))
  log(`Workspace layout PASS: Shift+wheel horizontal scroll preserves candle spacing and y-axis range; manual price-axis zoom remains available; all sections collapse on refresh and open by click; own Indicators dropdown, chart last, desktop/mobile fit${exerciseIndicators ? ', sidebar SMA create/update 3→2 agrees with SQLite/inspector' : ''}. Evidence: ${directory}`)
}
