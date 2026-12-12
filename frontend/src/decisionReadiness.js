// Analysis may use earlier completed evidence while the inspected bar is forming.
// Never choose a later candle or substitute for an ended but incomplete bar.
export function selectAnalysisCandle({ selected, candles, status }) {
  if (!selected || status[selected.timestamp]?.interval_ended !== false) return selected
  return candles.filter(candle => candle.timestamp < selected.timestamp
    && status[candle.timestamp]?.interval_ended && status[candle.timestamp]?.coverage_complete)
    .reduce((latest, candle) => !latest || candle.timestamp > latest.timestamp ? candle : latest, null)
}

// Read readiness from the server-calculated SMA points; never calculate an SMA here.
export function decisionReadiness({ instances, config, cutoff, completion, loading, symbol, timeframe }) {
  const blocked = (reason, message) => ({ ready: false, reason, message })
  if (loading) return blocked('loading', 'Loading chart and SMA settings…')
  const sma = instances.filter(item => item.type === 'sma' && item.symbol === symbol && item.timeframe === timeframe)
    .sort((a,b) => a.settings.window-b.settings.window || a.indicator_id-b.indicator_id)
  const pair = config
    ? [sma.find(item => String(item.indicator_id) === String(config.fastId)), sma.find(item => String(item.indicator_id) === String(config.slowId))]
    : [sma[0], sma.at(-1)]
  if (!pair[0] || !pair[1] || !(pair[0].settings.window < pair[1].settings.window)) {
    return blocked('missing_sma_pair', 'Add two SMAs with different lengths for this symbol and timeframe. Choose a fast and slow pair in SMA Strategy if you want to select them explicitly.')
  }
  if (!cutoff || !completion?.interval_ended || !completion?.coverage_complete) {
    return blocked('incomplete_candle', 'Choose a completed, fully covered candle before requesting analysis.')
  }
  const points = pair.map(item => new Map(item.values.map(point => [point.timestamp, point.value])))
  const times = [...new Set([...points[0].keys(), ...points[1].keys()])].sort()
  const index = times.indexOf(cutoff)
  const finite = value => typeof value === 'number' && Number.isFinite(value)
  if (index < 1 || ![times[index-1], times[index]].every(time => points.every(map => finite(map.get(time))))) {
    return blocked('insufficient_sma_history', 'The selected candle needs enough completed history for both previous and current SMA values. Choose a later completed candle or shorter SMA lengths.')
  }
  return { ready: true, reason: 'ready', message: `Ready · ${pair[0].name} (${pair[0].settings.window}) / ${pair[1].name} (${pair[1].settings.window})` }
}

export function decisionErrorMessage(payload, fallback) {
  const detail = payload?.detail
  return typeof detail === 'string' ? detail : detail?.message || fallback
}
