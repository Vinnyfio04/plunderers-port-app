import assert from 'node:assert/strict'
import test from 'node:test'
import { decisionReadiness, decisionErrorMessage, selectAnalysisCandle } from '../frontend/src/decisionReadiness.js'

const point = (timestamp,value) => ({timestamp,value})
const indicator = (id,window,extra={}) => ({indicator_id:id,name:`SMA ${window}`,symbol:'AAPL',timeframe:'1m',type:'sma',
  settings:{window},values:[point('previous',12),point('selected',13)],...extra})
const ready = extra => decisionReadiness({symbol:'AAPL',timeframe:'1m',instances:[indicator(1,1),indicator(2,2)],
  cutoff:'selected',completion:{interval_ended:true,coverage_complete:true},loading:false,...extra})

test('requires two different SMAs belonging to the selected chart',()=>{
  for (const instances of [[],[indicator(1,1)],[indicator(1,2),indicator(2,2)],
    [indicator(1,1,{timeframe:'1d'}),indicator(2,2,{timeframe:'1d'})],
    [indicator(1,1,{symbol:'MSFT'}),indicator(2,2)]]) {
    assert.equal(ready({instances}).reason,'missing_sma_pair')
  }
})
test('requires completed coverage and previous/current ready values',()=>{
  assert.equal(ready({loading:true}).reason,'loading')
  assert.equal(ready({completion:{interval_ended:false,coverage_complete:true}}).reason,'incomplete_candle')
  assert.equal(ready({completion:{interval_ended:true,coverage_complete:false}}).ready,false)
  assert.equal(ready({instances:[indicator(1,1),indicator(2,2,{values:[point('previous',null),point('selected',13)]})]}).reason,'insufficient_sma_history')
  assert.equal(ready({instances:[indicator(1,1),indicator(2,2,{values:[point('previous',12),point('selected',null)]})]}).ready,false)
})
test('uses explicit pair and never silently replaces a broken applied pair',()=>{
  assert.equal(ready({}).ready,true)
  assert.equal(ready({config:{fastId:'1',slowId:'2'}}).ready,true)
  assert.equal(ready({config:{fastId:'2',slowId:'1'}}).ready,false)
  assert.equal(ready({config:{fastId:'1',slowId:'99'}}).ready,false)
})
test('renders structured setup errors instead of object strings or Missing cards',()=>{
  assert.equal(decisionErrorMessage({detail:{code:'decision_setup_required',message:'Add two SMAs.'}},'fallback'),'Add two SMAs.')
  assert.equal(decisionErrorMessage({detail:'Expired snapshot.'},'fallback'),'Expired snapshot.')
  assert.equal(decisionErrorMessage({},'fallback'),'fallback')
})

test('forming selection uses the latest earlier fully completed candle, without future evidence',()=>{
  const candles=['01','02','03','04','05'].map(timestamp=>({timestamp}))
  const status=Object.fromEntries(candles.map(c=>[c.timestamp,{interval_ended:true,coverage_complete:true}]))
  status['03'].coverage_complete=false
  status['04'].interval_ended=false
  const choose=extra=>selectAnalysisCandle({selected:candles[3],candles:[...candles].reverse(),status,...extra})
  assert.equal(choose().timestamp,'02','skip earlier partial candle and never choose future 05')
  assert.equal(choose({selected:candles[1]}),candles[1],'explicit completed selection stays selected')
  assert.equal(choose({selected:candles[2]}),candles[2],'ended partial selection stays blocked by readiness')
  assert.equal(choose({selected:null}),null)
  assert.equal(choose({candles:[candles[3],candles[4]]}),null,'no earlier completed evidence cannot enable analysis')
  assert.equal(choose({status:{}}),candles[3],'unknown status is never promoted to completed')
})
