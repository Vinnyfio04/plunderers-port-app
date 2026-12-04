// Legacy 1/2/3-candle math fixtures still exercise the unchanged backend contract.
// They are not user-facing presets. Grid behavior has its own real-click coverage.
export async function refreshIndicatorFixtures({evaluate,clickButton,waitFor,waitText}) {
  await clickButton('Indicator setup')
  await waitFor(()=>evaluate(`!document.querySelector('[data-testid="sma-toggle-200"]').disabled`),'ready SMA grid')
  const selected=await evaluate(`document.querySelector('[data-testid="sma-toggle-200"]').getAttribute('aria-pressed')==='true'`)
  for(const on of [!selected,selected]) {
    await clickButton('200')
    await waitText('.indicator-notice',`SMA 200 ${on?'on':'off'}.`)
    await waitFor(()=>evaluate(`!document.querySelector('[data-testid="sma-toggle-200"]').disabled`),'SMA refresh finished')
  }
}

export async function seedIndicatorFixtures(context, rows) {
  await context.evaluate(`(async()=>{for(const [name,window] of ${JSON.stringify(rows)}){
    const r=await fetch('/api/indicators',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({symbol:'AAPL',timeframe:'1m',type:'sma',name,settings:{window:Number(window)}})});
    if(!r.ok)throw new Error(await r.text());}})()`)
  await refreshIndicatorFixtures(context)
}
