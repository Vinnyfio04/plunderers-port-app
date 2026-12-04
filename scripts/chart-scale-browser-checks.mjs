import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'

export async function chartScaleChecks({evaluate,pageCdp,clickButton,waitFor,evidenceRoot,log}) {
  const settle = () => evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))')
  const state = selector => evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});return {
    price:JSON.parse(el.dataset.chartVisiblePriceRange),logical:JSON.parse(el.dataset.chartVisibleLogicalRange),
    auto:el.dataset.chartAutoPrice==='true',width:el.clientWidth,span:Number(el.dataset.chartVisibleSpan)}})()`)
  const same = (a,b) => Math.abs(a.from-b.from)<1e-6 && Math.abs(a.to-b.to)<1e-6
  const point = async (selector,axis=false) => {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center'})`)
    await settle()
    return evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return {x:${axis ? 'r.right-24' : 'r.x+r.width*.55'},y:r.y+r.height*.43}})()`)
  }
  const dragAxis = async selector => {
    const p=await point(selector,true)
    for (const type of ['mouseMoved','mousePressed']) await pageCdp.send('Input.dispatchMouseEvent',{type,...p,button:'left',buttons:1,clickCount:1})
    await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y+100,button:'left',buttons:1})
    await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y+100,button:'left',buttons:0,clickCount:1})
    await settle()
  }
  await waitFor(()=>evaluate(`Boolean(document.querySelector('[data-testid="market-chart"]')?.dataset.chartVisibleLogicalRange)
    && !document.querySelector('[data-testid="fit-chart"]').disabled`),'loaded chart and enabled view controls')
  await clickButton('Fit chart')
  await settle()
  const mainFit=await state('[data-testid="market-chart"]')
  assert.equal(mainFit.auto,true,'Fit chart enables automatic fitting in the actual app')
  await dragAxis('[data-testid="market-chart"]')
  const manual=await state('[data-testid="market-chart"]')
  assert.equal(manual.auto,false)
  await clickButton('Auto price')
  await settle()
  const mainReset=await state('[data-testid="market-chart"]')
  assert.equal(mainReset.auto,true)
  assert.ok(same(mainReset.logical,manual.logical),'Auto price retains the chosen time window')

  // Isolated, explicitly constructed series reproduce a narrow startup followed by a broad move.
  await evaluate(`(async()=>{
    const {createCandleChart}=await import('/src/chartAdapter.js');
    const host=document.createElement('section');host.id='scale-fixture';host.style.cssText='position:fixed;z-index:10000;left:16px;top:80px;width:calc(100vw - 32px);max-width:960px;background:#e8cd96;padding:8px;border:2px solid #694721;box-sizing:border-box';
    const label=document.createElement('strong');label.textContent='Constructed chart-scale regression';host.append(label);
    const controls=document.createElement('div');host.append(controls);
    const chart=document.createElement('div');chart.className='chart-container';chart.id='scale-fixture-chart';chart.style.height='420px';host.append(chart);document.body.append(host);
    const opening=Date.parse('2026-11-09T14:30:00Z');
    const bar=(i,p)=>({timestamp:new Date(opening+i*60000).toISOString(),open:p,high:p+.01,low:p-.01,close:p,volume:100});
    const narrow=Array.from({length:60},(_,i)=>bar(i,100+(i%2)*.01));
    const broad=[...narrow,bar(60,150)];
    const many=Array.from({length:3000},(_,i)=>bar(i,100+Math.sin(i/30)*20));
    let olderRequests=0;
    const adapter=createCandleChart(chart,narrow,()=>{},()=>{olderRequests++});
    for(const [text,action] of [['Fit fixture',()=>adapter.fitContent()],['Auto fixture',()=>adapter.resetPriceScale()]]){
      const button=document.createElement('button');button.textContent=text;button.style.cssText='min-height:44px;margin:4px';button.onclick=action;controls.append(button);
    }
    window.__scaleFixture={host,adapter,narrow,broad,many,olderRequests:()=>olderRequests};
  })()`)
  const observations={}
  try {
    await settle()
    observations.narrow=await state('#scale-fixture-chart')
    assert.equal(await evaluate('window.__scaleFixture.olderRequests()'),0,'initial fit does not request older history')
    assert.equal(observations.narrow.auto,true)
    assert.ok(observations.narrow.price.to-observations.narrow.price.from<.2,'reproduces a cents-wide initial price range')
    await evaluate('window.__scaleFixture.adapter.updateCandle(window.__scaleFixture.broad.at(-1))')
    await settle()
    observations.broad=await state('#scale-fixture-chart')
    assert.equal(observations.broad.auto,true)
    assert.ok(observations.broad.price.from<=99.99 && observations.broad.price.to>=150.01,
      'automatic range grows beyond ten cents and includes the broad move')
    await evaluate(`window.__scaleFixture.adapter.setCandles(window.__scaleFixture.many,'latest')`)
    await settle()
    const p=await point('#scale-fixture-chart')
    for(let i=0;i<30;i++) await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',...p,deltaX:0,deltaY:160})
    await settle()
    observations.wheelOut=await state('#scale-fixture-chart')
    assert.ok(observations.wheelOut.span>observations.wheelOut.width/5*3,'wheel zoom out is no longer limited by five-pixel candle spacing')
    assert.equal(observations.wheelOut.auto,true)
    await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',...p,deltaX:0,deltaY:-2000,modifiers:8})
    await settle()
    assert.ok((await state('#scale-fixture-chart')).logical.from<5,'user pans to the loaded history edge')
    assert.ok(await evaluate('window.__scaleFixture.olderRequests()')>0,'navigation at the loaded edge requests older history')
    const olderBeforeFit=await evaluate('window.__scaleFixture.olderRequests()')
    await clickButton('Fit fixture')
    await settle()
    observations.fit=await state('#scale-fixture-chart')
    assert.equal(await evaluate('window.__scaleFixture.olderRequests()'),olderBeforeFit,'explicit Fit uses loaded bars without fetching more')
    assert.ok(observations.fit.logical.from<=0 && observations.fit.logical.to>=2999,'Fit includes every loaded bar')
    assert.ok(observations.fit.price.from<=80 && observations.fit.price.to>=120)
    await evaluate(`window.__scaleFixture.adapter.captureThrough(window.__scaleFixture.many.at(-1).timestamp,[],window.__scaleFixture.many.slice(-200))`)
    await settle()
    assert.equal((await state('#scale-fixture-chart')).auto,true,'frozen chart capture restores auto mode')
    await dragAxis('#scale-fixture-chart')
    observations.manual=await state('#scale-fixture-chart')
    assert.equal(observations.manual.auto,false)
    const pan=await point('#scale-fixture-chart')
    for(const deltaY of [-300,300]) await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',...pan,deltaX:0,deltaY,modifiers:8})
    await settle()
    assert.ok(same((await state('#scale-fixture-chart')).price,observations.manual.price),'manual price range survives horizontal panning')
    await evaluate(`window.__scaleFixture.adapter.captureThrough(window.__scaleFixture.many.at(-1).timestamp,[],window.__scaleFixture.many.slice(-200))`)
    await settle()
    observations.afterManualCapture=await state('#scale-fixture-chart')
    assert.equal(observations.afterManualCapture.auto,false)
    assert.ok(same(observations.afterManualCapture.price,observations.manual.price),'capture restores manual range')
    await clickButton('Auto fixture')
    await settle()
    assert.equal((await state('#scale-fixture-chart')).auto,true)
    await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
    await clickButton('Fit fixture')
    await settle()
    observations.mobile=await state('#scale-fixture-chart')
    assert.ok(observations.mobile.logical.from<=0 && observations.mobile.logical.to>=2999,'mobile Fit includes all 3,000 bars')
    assert.equal(observations.mobile.auto,true)
    await pageCdp.send('Emulation.clearDeviceMetricsOverride')
    await clickButton('Fit fixture')
    await settle()
    const directory=path.join(evidenceRoot,`chart-scaling-${Date.now()}`)
    await fs.mkdir(directory,{recursive:true})
    await fs.writeFile(path.join(directory,'overview.png'),Buffer.from((await pageCdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
    await fs.writeFile(path.join(directory,'observed.json'),JSON.stringify({provenance:'Constructed chart-only bars; actual browser/native chart gestures; no Yahoo/model/account mutation.',...observations},null,2))
    log(`PASS chart scaling: automatic cents-to-$50 price expansion, wider wheel overview, Fit all 3,000 bars desktop/mobile, manual axis/pan, auto reset and capture mode restoration. Evidence: ${directory}`)
  } finally {
    await pageCdp.send('Emulation.clearDeviceMetricsOverride')
    await evaluate('window.__scaleFixture.adapter.destroy();window.__scaleFixture.host.remove();delete window.__scaleFixture')
    await clickButton('Fit chart')
    await settle()
  }
}
