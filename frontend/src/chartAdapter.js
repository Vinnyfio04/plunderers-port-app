import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  createSeriesMarkers,
} from 'lightweight-charts'

const UP_COLOR = '#00e676'
const DOWN_COLOR = '#f23645'
const INDICATOR_COLORS = ['#f3c969', '#d8b4fe', '#ffad5c', '#67e0d4', '#ff91b8']
const MAP_TILE_SIZE = 820
const MAP_REFERENCE_BAR_SPACING = 12

export function toChartTime(timestamp) {
  const milliseconds = Date.parse(timestamp)

  if (Number.isNaN(milliseconds)) {
    throw new Error(`Invalid UTC candle timestamp: ${timestamp}`)
  }

  return Math.floor(milliseconds / 1000)
}

export function formatChartTime(time) {
  const date = new Date(typeof time === 'number' ? time * 1000 : `${time.year}-${String(time.month).padStart(2,'0')}-${String(time.day).padStart(2,'0')}T00:00:00Z`)
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getUTCMonth()+1)}/${pad(date.getUTCDate())}/${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`
}

export function createCandleChart(container, candles, onInspect, onLoadOlder = () => {}) {
  const chart = createChart(container, {
    autoSize: true,
    height: 500,
    layout: {
      attributionLogo: false,
      background: { type: ColorType.Solid, color: 'rgba(8, 47, 54, 0.1)' },
      textColor: '#fff1c9',
      fontFamily: 'Georgia, Cambria, "Times New Roman", serif',
      fontSize: 12,
      panes: {
        separatorColor: 'rgba(255, 238, 196, 0.34)',
        separatorHoverColor: 'rgba(255, 220, 133, 0.68)',
      },
    },
    grid: {
      vertLines: { color: 'rgba(255, 241, 207, 0.22)' },
      horzLines: { color: 'rgba(255, 241, 207, 0.22)' },
    },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: '#e6c574', labelBackgroundColor: '#53351d' },
      horzLine: { color: '#e6c574', labelBackgroundColor: '#53351d' },
    },
    localization: {
      timeFormatter: formatChartTime,
    },
    rightPriceScale: {
      autoScale: true,
      borderColor: 'rgba(255, 238, 196, 0.58)',
      scaleMargins: { top: 0.07, bottom: 0.31 },
    },
    timeScale: {
      tickMarkFormatter: formatChartTime,
      tickMarkMaxCharacterLength: 16,
      borderColor: 'rgba(255, 238, 196, 0.58)',
      timeVisible: true,
      secondsVisible: false,
      rightOffset: 1,
      barSpacing: 36,
      minBarSpacing: 0.5,
      fixRightEdge: true,
    },
  })

  const candleSeries = chart.addSeries(CandlestickSeries, {
    upColor: UP_COLOR,
    downColor: DOWN_COLOR,
    borderUpColor: UP_COLOR,
    borderDownColor: DOWN_COLOR,
    wickUpColor: UP_COLOR,
    wickDownColor: DOWN_COLOR,
    priceLineVisible: false,
  })
  const rightPriceScale = chart.priceScale('right')

  const volumeSeries = chart.addSeries(HistogramSeries, {
    priceFormat: { type: 'volume' },
    priceScaleId: '',
    lastValueVisible: false,
    priceLineVisible: false,
  })

  volumeSeries.priceScale().applyOptions({
    scaleMargins: { top: 0.78, bottom: 0 },
  })

  const normalizedCandles = candles.map((candle) => ({
    ...candle,
    time: toChartTime(candle.timestamp),
  }))
  const candlesByTime = new Map(
    normalizedCandles.map((candle) => [candle.time, candle]),
  )
  let indicatorSeries = []
  let indicatorInstances = []
  let isCapturing = false
  let historyNavigationActive = false
  container.dataset.positionEntry = ''
  let entryPrice = null
  let entryLine = null
  const applyPositionEntry = () => {
    if (entryLine) candleSeries.removePriceLine(entryLine)
    entryLine = null
    const price = isCapturing ? null : entryPrice
    container.dataset.positionEntry = price === null ? '' : String(price)
    if (Number.isFinite(price) && price > 0) entryLine = candleSeries.createPriceLine({
      price, color: '#d8b4fe', lineWidth: 2, lineStyle: 2,
      axisLabelVisible: true, title: 'Avg entry',
    })
  }
  let strategyMarkers = []
  let strategyMarkerKey = '[]'
  const markerPlugin = createSeriesMarkers(candleSeries, [])
  container.dataset.strategyMarkerCount = '0'
  const applyStrategyMarkers = () => {
    const visible = new Set(candleSeries.data().map((point) => point.time))
    const markers = strategyMarkers.filter((item) => visible.has(item.time))
    markerPlugin.setMarkers(markers)
    container.dataset.strategyMarkerCount = String(markers.length)
  }

  const handleChartWheel = (event) => {
    if (!isCapturing) historyNavigationActive = true
    if (!event.shiftKey || event.ctrlKey || event.metaKey) return
    // Capture Shift+wheel before the library interprets it as a zoom gesture.
    event.preventDefault()
    event.stopPropagation()
    if (isCapturing) return
    const timeScale = chart.timeScale()
    // Some browsers translate Shift+wheel into deltaX; others retain deltaY.
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
    const pixelsPerUnit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? timeScale.width() : 1
    const offset = delta * pixelsPerUnit / timeScale.options().barSpacing
    // Move only the right offset. Replacing the logical range can make the
    // library recalculate bar spacing when the requested range hits an edge.
    timeScale.scrollToPosition(timeScale.scrollPosition() + offset, false)
  }
  container.addEventListener('wheel', handleChartWheel, { capture: true, passive: false })
  const armHistoryNavigation = (event) => {
    const point = event.touches?.[0] ?? event
    const x = point.clientX-container.getBoundingClientRect().left
    if (!isCapturing && x>=0 && x<chart.timeScale().width()) historyNavigationActive = true
  }
  container.addEventListener('mousedown',armHistoryNavigation,{capture:true,passive:true})
  container.addEventListener('touchstart',armHistoryNavigation,{capture:true,passive:true})

  const applyCandleData = (ordered) => {
    candleSeries.setData(
      ordered.map(({ time, open, high, low, close }) => ({
        time,
        open,
        high,
        low,
        close,
      })),
    )
    volumeSeries.setData(
      ordered.map(({ time, open, close, volume }) =>
        volume === null
          ? { time }
          : {
              time,
              value: volume,
              color: close >= open ? `${UP_COLOR}99` : `${DOWN_COLOR}99`,
            },
      ),
    )
  }

  const applyIndicatorData = (instances, cutoffTime = null) => {
    container.dataset.indicatorIds = JSON.stringify(instances.map((item) => item.indicator_id))
    const visibleTimes = new Set(candleSeries.data().map(point => point.time))
    for (const series of indicatorSeries) chart.removeSeries(series)
    indicatorSeries = instances.map((instance, index) => {
      const series = chart.addSeries(LineSeries, {
        title: instance.name,
        color: INDICATOR_COLORS[index % INDICATOR_COLORS.length],
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        // Price-valued SMAs must align with candle prices, not an independent scale.
        priceScaleId: instance.type === 'sma' ? 'right' : 'indicators',
      })
      series.setData(
        instance.values
          .filter((point) => visibleTimes.has(toChartTime(point.timestamp)) && (cutoffTime === null || toChartTime(point.timestamp) <= cutoffTime))
          .map((point) =>
            point.value === null
              ? { time: toChartTime(point.timestamp) }
              : { time: toChartTime(point.timestamp), value: point.value },
          ),
      )
      return series
    })
  }

  candleSeries.setData(
    normalizedCandles.map(({ time, open, high, low, close }) => ({
      time,
      open,
      high,
      low,
      close,
    })),
  )
  volumeSeries.setData(
    normalizedCandles.map(({ time, open, close, volume }) =>
      volume === null
        ? { time }
        : {
            time,
            value: volume,
            color: close >= open ? `${UP_COLOR}99` : `${DOWN_COLOR}99`,
          },
    ),
  )

  const handleCrosshairMove = (parameter) => {
    if (parameter.time === undefined) {
      return
    }

    const candle = candlesByTime.get(parameter.time)
    if (candle) {
      onInspect(candle)
    }
  }

  chart.subscribeCrosshairMove(handleCrosshairMove)
  const syncMapBackground = (range) => {
    if (!range) return
    const priceRange = rightPriceScale.getVisibleRange()
    if (priceRange) container.dataset.chartVisiblePriceRange = JSON.stringify(priceRange)
    container.dataset.chartAutoPrice = String(rightPriceScale.options().autoScale)
    container.dataset.chartVisibleLogicalRange = JSON.stringify(range)
    const span = range.to - range.from
    const width = chart.timeScale().width()
    if (span > 0 && width > 0) {
      container.dataset.chartVisibleSpan = span.toFixed(6)
      const pixelsPerBar = width / span
      const baseSize = container.clientWidth <= 560 ? 640 : MAP_TILE_SIZE
      const scale = Math.sqrt(pixelsPerBar / MAP_REFERENCE_BAR_SPACING)
      const tileSize = baseSize * Math.min(2.2, Math.max(0.5, scale))
      const offset = ((-range.from * pixelsPerBar) % tileSize + tileSize) % tileSize
      container.style.setProperty('--chart-map-size', `${tileSize.toFixed(2)}px`)
      container.style.setProperty('--chart-map-x', `${offset.toFixed(2)}px`)
    }
  }
  const onRange = (range) => {
    syncMapBackground(range)
    if (!range) return
    if (range.from < 5 && historyNavigationActive && !isCapturing) onLoadOlder()
  }
  chart.timeScale().subscribeVisibleLogicalRangeChange(onRange)
  chart.timeScale().fitContent()
  syncMapBackground(chart.timeScale().getVisibleLogicalRange())
  // Price-axis drag/reset can change the range without changing the time scale.
  let scaleSyncFrame = null
  const syncAfterGesture = () => {
    if (scaleSyncFrame !== null) return
    scaleSyncFrame = requestAnimationFrame(() => {
      scaleSyncFrame = null
      if (container.isConnected) syncMapBackground(chart.timeScale().getVisibleLogicalRange())
    })
  }
  container.addEventListener('mouseup', syncAfterGesture)
  container.addEventListener('dblclick', syncAfterGesture)
  container.addEventListener('wheel', syncAfterGesture, { passive: true })

  return {
    preserveView() {
      if (isCapturing) return null
      const logical = chart.timeScale().getVisibleLogicalRange()
      const price = rightPriceScale.getVisibleRange()
      const autoPrice = rightPriceScale.options().autoScale
      return () => {
        if (isCapturing || !container.isConnected) return
        if (logical) chart.timeScale().setVisibleLogicalRange(logical)
        if (autoPrice) rightPriceScale.setAutoScale(true)
        else if (price) rightPriceScale.setVisibleRange(price)
        syncMapBackground(chart.timeScale().getVisibleLogicalRange())
      }
    },
    fitContent() {
      if (isCapturing) return
      historyNavigationActive = false
      // Fit every loaded bar even on a narrow screen; this is an explicit user action.
      chart.timeScale().applyOptions({ minBarSpacing: Math.min(0.5, Math.max(1,chart.timeScale().width())/(candlesByTime.size+4)) })
      rightPriceScale.setAutoScale(true)
      chart.timeScale().fitContent()
      syncAfterGesture()
    },
    resetPriceScale() {
      if (isCapturing) return
      rightPriceScale.setAutoScale(true)
      syncAfterGesture()
    },
    setStrategyMarkers(markers) {
      const key = JSON.stringify(markers)
      if (key === strategyMarkerKey) return
      strategyMarkerKey = key
      strategyMarkers = markers.map((item) => ({
        time: toChartTime(item.timestamp),
        position: item.signal === 'upward' ? 'belowBar' : 'aboveBar',
        color: item.signal === 'upward' ? UP_COLOR : DOWN_COLOR,
        shape: item.signal === 'upward' ? 'arrowUp' : 'arrowDown',
        text: `SMA ${item.signal}`,
      }))
      if (!isCapturing) applyStrategyMarkers()
    },
    setCandles(history, preserveView = true) {
      if (preserveView !== true) historyNavigationActive = false
      const visible = preserveView === true ? chart.timeScale().getVisibleRange() : null
      candlesByTime.clear()
      for (const candle of history) candlesByTime.set(toChartTime(candle.timestamp), {...candle,time:toChartTime(candle.timestamp)})
      if (isCapturing) return
      applyCandleData([...candlesByTime.values()].sort((a,b) => a.time-b.time))
      applyStrategyMarkers()
      if (visible) chart.timeScale().setVisibleRange(visible)
      else if (preserveView === 'latest') {
        rightPriceScale.setAutoScale(true)
        chart.timeScale().fitContent()
      } else if (!preserveView && history.length) {
        rightPriceScale.setAutoScale(true)
        chart.timeScale().setVisibleLogicalRange({from:-2,to:Math.min(120,history.length)})
      }
      syncAfterGesture()
    },
    setIndicators(instances) {
      indicatorInstances = instances
      if (!isCapturing) applyIndicatorData(indicatorInstances)
      syncAfterGesture()
    },
    updateCandle(candle) {
      const normalized = {
        ...candle,
        time: toChartTime(candle.timestamp),
      }
      const latestTime = Math.max(...candlesByTime.keys())
      candlesByTime.set(normalized.time, normalized)
      if (isCapturing) return
      if (normalized.time < latestTime) {
        const ordered = [...candlesByTime.values()].sort(
          (left, right) => left.time - right.time,
        )
        candleSeries.setData(
          ordered.map(({ time, open, high, low, close }) => ({
            time,
            open,
            high,
            low,
            close,
          })),
        )
        volumeSeries.setData(
          ordered.map(({ time, open, close, volume }) =>
            volume === null
              ? { time }
              : {
                  time,
                  value: volume,
                  color: close >= open ? `${UP_COLOR}99` : `${DOWN_COLOR}99`,
                },
          ),
        )
        syncAfterGesture()
        return
      }
      candleSeries.update({
        time: normalized.time,
        open: normalized.open,
        high: normalized.high,
        low: normalized.low,
        close: normalized.close,
      })
      volumeSeries.update(
        normalized.volume === null
          ? { time: normalized.time }
          : {
              time: normalized.time,
              value: normalized.volume,
              color:
                normalized.close >= normalized.open
                  ? `${UP_COLOR}99`
                  : `${DOWN_COLOR}99`,
            },
      )
      syncAfterGesture()
    },
    setPositionEntry(price) {
      entryPrice = Number.isFinite(price) && price > 0 ? price : null
      applyPositionEntry()
    },
    async captureThrough(cutoffTimestamp, frozenIndicators, snapshotCandles) {
      const originalRange = chart.timeScale().getVisibleRange()
      const originalPriceRange = rightPriceScale.getVisibleRange()
      const originalAutoPrice = rightPriceScale.options().autoScale
      const cutoffTime = toChartTime(cutoffTimestamp)
      const frozenCandles = (snapshotCandles ?? [...candlesByTime.values()])
        .map((candle) => ({ ...candle, time: toChartTime(candle.timestamp) }))
        .filter((candle) => candle.time <= cutoffTime)
        .sort((left, right) => left.time - right.time)
      if (!frozenCandles.length || frozenCandles.at(-1).time !== cutoffTime) {
        throw new Error('The selected cutoff is not available in the chart; recapture it.')
      }
      isCapturing = true
      applyPositionEntry()
      try {
        // This preview pair is independent of the existing reviewed-analysis pair.
        rightPriceScale.setAutoScale(true)
        markerPlugin.setMarkers([])
        container.dataset.strategyMarkerCount = '0'
        applyCandleData(frozenCandles)
        applyIndicatorData(frozenIndicators, cutoffTime)
        chart.timeScale().fitContent()
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        return chart.takeScreenshot(true).toDataURL('image/png')
      } finally {
        isCapturing = false
        applyPositionEntry()
        const currentCandles = [...candlesByTime.values()].sort(
          (left, right) => left.time - right.time,
        )
        applyCandleData(currentCandles)
        applyIndicatorData(indicatorInstances)
        applyStrategyMarkers()
        if (originalRange) chart.timeScale().setVisibleRange(originalRange)
        if (originalAutoPrice) rightPriceScale.setAutoScale(true)
        else if (originalPriceRange) rightPriceScale.setVisibleRange(originalPriceRange)
        syncAfterGesture()
      }
    },
    destroy() {
      if (scaleSyncFrame !== null) cancelAnimationFrame(scaleSyncFrame)
      container.removeEventListener('wheel', handleChartWheel, true)
      container.removeEventListener('mousedown',armHistoryNavigation,true)
      container.removeEventListener('touchstart',armHistoryNavigation,true)
      container.removeEventListener('mouseup', syncAfterGesture)
      container.removeEventListener('dblclick', syncAfterGesture)
      container.removeEventListener('wheel', syncAfterGesture)
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange)
      chart.unsubscribeCrosshairMove(handleCrosshairMove)
      container.style.removeProperty('--chart-map-size')
      container.style.removeProperty('--chart-map-x')
      delete container.dataset.chartVisibleSpan
      delete container.dataset.chartVisiblePriceRange
      delete container.dataset.chartAutoPrice
      delete container.dataset.chartVisibleLogicalRange
      delete container.dataset.strategyMarkerCount
      chart.remove()
    },
  }
}
