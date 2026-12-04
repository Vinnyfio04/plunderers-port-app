import { computed, createApp, h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { evaluateSmaStrategy } from './smaStrategy.js'
import { createCandleChart } from './chartAdapter.js'
import { createHistoryCache, INITIAL_HISTORY_BARS } from './historyCache.js'
import BacktestPanel from './BacktestPanel.js'
import { newPaperSession, selectedAccount } from './paperSession.js'
import { decisionReadiness, decisionErrorMessage } from './decisionReadiness.js'
import { WORKSPACE_MENUS, INDICATOR_TABS, DETAIL_TABS, workspaceIcon } from './workspaceNavigation.js'
import brandLogo from './assets/treasure-map.png'
import './style.css'

const DEFAULT_SYMBOL = 'AAPL'
const TIMEFRAMES = [
  ['1m', '1 minute'],
  ['5m', '5 minutes'],
  ['15m', '15 minutes'],
  ['1h', 'Hourly'],
  ['1d', 'Daily'],
]
const EMPTY_REPLAY_MESSAGE = 'This selection has no recorded observations.'

function formatCandleTimestamp(timestamp) {
  const date = new Date(timestamp)
  return {
    date: new Intl.DateTimeFormat('en-US', {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(date),
    time: `${new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: 'UTC',
    }).format(date)} UTC`,
  }
}

function utcInputValue(timestamp) {
  return timestamp ? new Date(timestamp).toISOString().slice(0, 19) : ''
}

function utcRequestValue(value) {
  return value ? `${value}Z` : ''
}

function detailItem(label, value, testId) {
  return h('div', { class: 'detail-item' }, [
    h('dt', label),
    h('dd', { 'data-testid': testId }, String(value)),
  ])
}

function feedItem(label, value, testId) {
  return h('div', { class: 'feed-item' }, [
    h('span', label),
    h('strong', { 'data-testid': testId }, value),
  ])
}

function formatAge(seconds) {
  if (seconds === null) return 'No live observation yet'
  if (seconds < 1) return '<1 second'
  return `${Math.floor(seconds)} seconds`
}

function formatMoney(value) {
  if (value === null || value === undefined) return 'Unavailable'
  const amount = Number(value)
  return amount < 0 ? `-$${Math.abs(amount).toFixed(2)}` : `$${amount.toFixed(2)}`
}

createApp({
  setup() {
    const chartContainer = ref(null)
    const activeWorkspace = ref(null)
    const indicatorTab = ref('setup')
    const detailTab = ref('candle')
    const workspacePanel = ref(null)
    let workspaceLayoutGeneration = 0
    const openWorkspace = (menu, tab = null) => {
      const restore = Boolean(activeWorkspace.value) !== Boolean(menu) ? chartAdapter?.preserveView() : null
      const generation = ++workspaceLayoutGeneration
      activeWorkspace.value = menu
      if (menu === 'indicators' && tab) indicatorTab.value = tab
      if (menu === 'details' && tab) detailTab.value = tab
      nextTick(() => {
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (generation === workspaceLayoutGeneration) restore?.()
        }))
      })
    }
    const closeWorkspace = () => {
      const menu = activeWorkspace.value
      openWorkspace(null)
      nextTick(() => document.querySelector(`[data-testid="workspace-menu-${menu}"]`)?.focus({preventScroll:true}))
    }
    const candles = ref([])
    const selectedCandle = ref(null)
    const mode = ref('live')
    const symbol = ref(DEFAULT_SYMBOL)
    const timeframe = ref('1m')
    const status = ref('Loading 1m candles…')
    const error = ref('')
    const source = ref('Yahoo Finance history')
    const historyLoading = ref(false)
    const historyMessage = ref('')
    const historyEarliest = ref(null)
    const historyPolicy = ref(null)
    const historyKind = ref('recorded')
    const marketState = ref(null)
    const historyFetch = ref(null)
    const liveCandleSource = ref(null)
    const lastLiveCandleTime = ref(null)
    const feedStatus = ref('connecting')
    const feedDetail = ref('')
    const backendSocketStatus = ref('connecting')
    const sourceAgeSeconds = ref(null)
    const completion = ref(null)
    const candleStatusByTime = ref({})
    const replaySelections = ref([])
    const watchlistError = ref('')
    const replayStart = ref('')
    const replayEnd = ref('')
    const replayObservationTime = ref(null)
    const replayReceiptTime = ref(null)
    const replayProgress = ref('Not started')
    const replayStoredCount = ref(null)
    const replaySelectionLoading = ref(false)
    const indicatorTypes = ref([])
    const indicators = ref([])
    const indicatorType = ref('sma')
    const indicatorName = ref('')
    const indicatorWindow = ref('2')
    const indicatorError = ref('')
    const indicatorNotice = ref('')
    const indicatorBusy = ref(false)
    const chartContextLoading = ref(true)
    const indicatorWindowDraft = ref({})
    const strategyDraft = ref({ fastId: '', slowId: '', quantity: '1' })
    const strategyConfig = ref(null)
    const strategyError = ref('')
    const strategySignals = ref(null)
    let strategyTimer = null
    let strategyAbort = null
    let strategyGeneration = 0
    const paperSession = ref(newPaperSession())
    const paperAccount = computed(() => selectedAccount(paperSession.value, symbol.value))
    const paperBusy = ref(false)
    const paperQuote = ref(null)
    const paperQuantity = ref('1')
    const paperError = ref('')
    const paperNotice = ref('')
    const decisionSnapshot = ref(null)
    const decisionResult = ref(null)
    const decisionImage = ref('')
    const decisionError = ref('')
    const decisionLoading = ref(false)
    const decisionQuantity = ref('1')
    const strategyAccount = ref(null)
    const strategyAccountBusy = ref(false)
    const pendingDecision = ref(null)
    const refreshStrategyAccount = async () => {
      const response = await fetch('/api/strategy-account')
      if (!response.ok) throw new Error('Strategy account could not be loaded.')
      strategyAccount.value = await response.json()
      if (decisionResult.value?.snapshot?.strategy_account && strategyAccount.value?.version !== decisionResult.value.snapshot.strategy_account.version) {
        decisionResult.value.current_validity = { valid: false, reasons: ['strategy_account_changed'] }
      }
    }
    const resetStrategyAccount = async () => {
      if (!strategyAccount.value || !window.confirm('Reset only the Strategy paper account to $100,000 and no holdings? Saved decisions remain.')) return
      strategyAccountBusy.value = true
      try {
        const response = await fetch('/api/strategy-account/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ request_id: crypto.randomUUID(), expected_version: strategyAccount.value.version }) })
        const result = await response.json()
        if (!response.ok) throw new Error(result.detail || 'Strategy reset failed.')
        strategyAccount.value = result
        if (decisionResult.value) decisionResult.value.current_validity = { valid: false, reasons: ['strategy_account_changed'] }
      } catch (failure) { decisionError.value = failure.message }
      finally { strategyAccountBusy.value = false }
    }
    const chatInput = ref('')
    const chatConversationId = ref(crypto.randomUUID())
    const chatMessages = ref([{
      id: 'chat-welcome',
      role: 'assistant',
      text: 'Ask me to explain the decision rules or assess the chart currently on screen.',
      tools: [],
    }])
    const chatError = ref('')
    const chatLoading = ref(false)
    const savedDecisions = ref([])
    const voiceDecisionId = ref('')
    const voiceStatus = ref('Idle')
    const voiceError = ref('')
    const microphoneActive = ref(false)
    const voiceInputTranscript = ref('')
    const voiceOutputTranscript = ref('')
    const voiceAudio = ref(null)
    let voicePeer = null
    let voiceEvents = null
    let voiceMicrophone = null
    let voiceAbort = null
    let voiceCloseTimer = null
    let voiceReadyTimer = null
    let voiceGeneration = 0
    let chartAdapter = null
    let socket = null
    let requestGeneration = 0
    let sourceAgeBase = null
    let sourceAgeMeasuredAt = null
    let ageTimer = null
    let quoteTimer = null
    let replayIndicatorGeneration = 0
    let reconnectTimer = null
    let reconnectDelay = 1000
    let nextBefore = null
    let olderLoading = false
    let lastWatermark = 0
    let followingLatest = true
    let indicatorMutationVersion = 0
    const historyCache = createHistoryCache()
    let historyRetryTimer = null
    let historyRetryDelay = 2000
    let chatGeneration = 0

    const strategyContext = () => `${mode.value}|${symbol.value}|${timeframe.value}`
    watch([paperAccount, symbol, mode], () => {
      chartAdapter?.setPositionEntry(mode.value === 'live' ? paperAccount.value.average_cost : null)
    }, { flush: 'post' })
    watch([symbol, mode], () => { paperQuote.value = null; paperError.value = ''; paperNotice.value = '' })
    const strategyPreview = computed(() => evaluateSmaStrategy({
      config: strategyConfig.value?.context === strategyContext() ? strategyConfig.value : null,
      instances: indicators.value, candles: candles.value, status: candleStatusByTime.value,
      signals: strategySignals.value,
      cutoff: selectedCandle.value?.timestamp, account: paperAccount.value,
    }))
    watch(strategyPreview, (preview) => chartAdapter?.setStrategyMarkers(preview.markers), { flush: 'post' })
    watch([strategyConfig, candles, candleStatusByTime, indicators, mode, symbol, timeframe, chartContextLoading], () => {
      const generation = ++strategyGeneration
      strategySignals.value = null
      clearTimeout(strategyTimer)
      strategyAbort?.abort()
      const config = strategyConfig.value
      if (!config || config.context !== strategyContext() || !candles.value.length || chartContextLoading.value) return
      const context = strategyContext()
      const captured = candles.value.map((candle) => ({ ...candle }))
      const flags = captured.map((candle) => ({ timestamp: candle.timestamp, ...candleStatusByTime.value[candle.timestamp] }))
      strategyTimer = window.setTimeout(async () => {
        const controller = new AbortController()
        strategyAbort = controller
        try {
          const response = await fetch('/api/strategy-signals', { method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
            body: JSON.stringify({ symbol: symbol.value, timeframe: timeframe.value, data_mode: mode.value,
              fast_id: config.fastId, slow_id: config.slowId, quantity: Number(config.quantity), candles: captured, status: flags }),
          })
          const payload = await response.json()
          if (!response.ok) throw new Error(payload.detail || 'Shared signal calculation failed.')
          if (generation !== strategyGeneration || context !== strategyContext()) return
          const prices = new Map(captured.map((candle) => [candle.timestamp, candle.close]))
          strategySignals.value = { ...payload, points: payload.points.map((point) => ({ ...point, price: prices.get(point.timestamp) })) }
        } catch (failure) {
          if (generation === strategyGeneration && !controller.signal.aborted) strategySignals.value = { error: failure.message }
        }
      }, 100)
    }, { flush: 'sync' })
    const applyStrategy = (event) => {
      event.preventDefault()
      const next = { ...strategyDraft.value, context: strategyContext() }
      const preview = evaluateSmaStrategy({ config: next, instances: indicators.value,
        candles: [], status: {}, cutoff: null, account: null })
      // Configuration errors have no selected-pair metadata. Warm-up/account status is not a configuration error.
      if (!preview.fast) { strategyError.value = preview.reason; return }
      strategyConfig.value = next
      strategyError.value = ''
    }

    const chartBarBudget = () => historyPolicy.value?.bar_budget ?? 6000

    const loadEarliestHistory = async () => {
      if (mode.value!=='live' || !historyEarliest.value || olderLoading) return
      olderLoading = true
      const generation = requestGeneration
      try {
        const query = new URLSearchParams({symbol:symbol.value,timeframe:timeframe.value,oldest:'true',limit:'2000'})
        const response = await fetch(`/api/history?${query}`,{signal:AbortSignal.timeout(15000)})
        if (!response.ok) throw new Error('Earliest interval history could not be loaded')
        const page = await response.json()
        if (generation!==requestGeneration) return
        followingLatest = false
        nextBefore = page.next_before
        candles.value = page.candles
        candleStatusByTime.value = Object.fromEntries(page.status.map(s=>[s.timestamp,s]))
        selectedCandle.value = page.candles[0] ?? null
        chartAdapter?.setCandles(page.candles,false)
        status.value = `${page.candles.length} ${timeframe.value} candles · earliest available ${page.history_earliest?.slice(0,10) ?? 'unknown'} · UTC`
        if (page.candles.length) {
          const indicatorVersion = indicatorMutationVersion
          const before = new Date(Date.parse(page.candles.at(-1).timestamp)+1000).toISOString()
          const response = await fetch(`/api/indicators?${new URLSearchParams({symbol:symbol.value,timeframe:timeframe.value,before})}`)
          if (!response.ok) throw new Error('Historical indicator values could not be loaded')
          const payload = await response.json()
          if (generation===requestGeneration && indicatorVersion===indicatorMutationVersion) { indicators.value=payload.instances; chartAdapter?.setIndicators(indicators.value) }
        }
      } catch (failure) { if(generation===requestGeneration) error.value=failure.message }
      finally { olderLoading = false }
    }

    const loadOlder = async () => {
      if (mode.value !== 'live' || !nextBefore || olderLoading) return
      olderLoading = true
      const generation = requestGeneration
      try {
        const before = nextBefore
        const query = new URLSearchParams({symbol:symbol.value,timeframe:timeframe.value,before,limit:'2000'})
        const response = await fetch(`/api/history?${query}`)
        if (!response.ok) throw new Error('Earlier history could not be loaded')
        const page = await response.json()
        if (generation !== requestGeneration) return
        nextBefore = page.next_before
        const merged = new Map([...page.candles,...candles.value].map((c) => [c.timestamp,c]))
        const ordered = [...merged.values()].sort((a,b) => a.timestamp.localeCompare(b.timestamp))
        followingLatest = ordered.length <= chartBarBudget()
        candles.value = ordered.slice(0,chartBarBudget())
        candleStatusByTime.value = {...Object.fromEntries(page.status.map((s) => [s.timestamp,s])),...candleStatusByTime.value}
        chartAdapter?.setCandles(candles.value)
        const indicatorResponse = await fetch(`/api/indicators?${query}`)
        if (indicatorResponse.ok && generation === requestGeneration) {
          const previous = (await indicatorResponse.json()).instances
          const times = new Set(candles.value.map((c) => c.timestamp))
          indicators.value = indicators.value.map((item) => {
            const older = previous.find((p) => p.indicator_id === item.indicator_id)
            const values = new Map([...(older?.values ?? []),...item.values].map((point) => [point.timestamp,point]))
            return {...item,values:[...values.values()].filter((p) => times.has(p.timestamp)).sort((a,b) => a.timestamp.localeCompare(b.timestamp))}
          })
          chartAdapter?.setIndicators(indicators.value)
        }
      } catch (failure) { error.value = failure.message }
      finally { olderLoading = false }
    }

    const selectCandle = (timestamp) => {
      selectedCandle.value =
        candles.value.find((candle) => candle.timestamp === timestamp) ?? null
    }

    const resetChart = (history = [], candleStatus = []) => {
      candles.value = history
      candleStatusByTime.value = Object.fromEntries(
        candleStatus.map((item) => [item.timestamp, item]),
      )
      selectedCandle.value = history.length ? history[history.length - 1] : null
      if (chartAdapter) {
        chartAdapter.setCandles(history,'latest')
        chartAdapter.setIndicators(indicators.value)
        return
      }
      chartAdapter = createCandleChart(
        chartContainer.value,
        history,
        (candle) => {
          selectedCandle.value = candle
        },
        loadOlder,
      )
      chartAdapter.setIndicators(indicators.value)
    }

    const replaceOrAppendCandle = (candle) => {
      const index = candles.value.findIndex(
        (existing) => existing.timestamp === candle.timestamp,
      )
      const next = [...candles.value]
      if (index >= 0) next[index] = candle
      else {
        next.push(candle)
        next.sort((left, right) => left.timestamp.localeCompare(right.timestamp))
      }
      candles.value = next
      if (next.length > chartBarBudget()) {
        candles.value = next.slice(-chartBarBudget())
        chartAdapter?.setCandles(candles.value)
      }
      selectedCandle.value = candle
      chartAdapter?.updateCandle(candle)
    }

    const captureChartContext = async (selected, purpose = 'decision') => {
      if (chartContextLoading.value) throw new Error('Chart settings are loading. Wait for the indicator panel, then retry.')
      if (!selected) throw new Error('Select a candle before asking about the chart.')
      if (!candleStatusByTime.value[selected.timestamp]?.interval_ended) {
        throw new Error('Select a completed candle, then recapture the chart.')
      }
      if (!chartAdapter) throw new Error('The chart is unavailable; reload and recapture.')
      const frozenSymbol = symbol.value
      const frozenInterval = timeframe.value
      const frozenCutoff = selected.timestamp
      const frozenAdapter = chartAdapter
      const generation = requestGeneration
      const indicatorVersion = indicatorMutationVersion
      const frozenCandles = candles.value
        .filter((candle) => candle.timestamp <= frozenCutoff && candleStatusByTime.value[candle.timestamp]?.interval_ended)
        .slice(-200)
        .map((candle) => ({ ...candle }))
      const snapshotResponse = await fetch('/api/decision-snapshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          symbol: frozenSymbol,
          timeframe: frozenInterval,
          cutoff: frozenCutoff,
          candles: frozenCandles,
          quantity: Number(strategyConfig.value?.context === strategyContext() ? strategyConfig.value.quantity : decisionQuantity.value),
          data_mode: mode.value,
          purpose,
          ...(strategyConfig.value?.context === strategyContext()
            ? { fast_id: strategyConfig.value.fastId, slow_id: strategyConfig.value.slowId } : {}),
        }),
      })
      const snapshot = await snapshotResponse.json()
      if (!snapshotResponse.ok) throw new Error(decisionErrorMessage(snapshot,'Decision snapshot could not be created.'))
      strategyAccount.value = snapshot.strategy_account
      if (generation !== requestGeneration || frozenAdapter !== chartAdapter) {
        throw new Error('The chart changed before capture. Select a completed candle and try again.')
      }
      const imageDataUrl = await frozenAdapter.captureThrough(
        frozenCutoff,
        snapshot.indicators,
        snapshot.candles,
      )
      return { snapshot, imageDataUrl, frozenSymbol, frozenInterval, frozenCutoff, generation, indicatorVersion }
    }

    const analyzeCandle = async (selected) => {
      if (decisionLoading.value || chatLoading.value) {
        return
      }
      decisionError.value = ''
      decisionResult.value = null
      decisionSnapshot.value = null
      decisionImage.value = ''
      decisionLoading.value = true
      try {
        const { snapshot, imageDataUrl, frozenSymbol, frozenInterval, frozenCutoff } = await captureChartContext(selected)
        decisionSnapshot.value = snapshot
        decisionImage.value = imageDataUrl

        const requestPayload = {
          request_id: crypto.randomUUID(), snapshot_id: snapshot.snapshot_id, symbol: frozenSymbol,
          timeframe: frozenInterval, cutoff: frozenCutoff, image_data_url: imageDataUrl,
        }
        pendingDecision.value = requestPayload
        const decisionResponse = await fetch('/api/decisions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(75000),
          body: JSON.stringify(requestPayload),
        })
        const decision = await decisionResponse.json()
        if (!decisionResponse.ok) {
          throw new Error(decisionErrorMessage(decision,'Chart analysis failed; recapture the chart.'))
        }
        decisionResult.value = decision
        pendingDecision.value = null
        refreshStrategyAccount().catch(() => {})
        voiceDecisionId.value = decision.decision_id
        loadSavedDecisions().catch((failure) => { voiceError.value = failure.message })
        return decision
      } catch (requestError) {
        decisionError.value = requestError.name === 'TimeoutError'
          ? 'Chart analysis timed out. Check the backend connection, then try again.' : requestError.message
      } finally {
        decisionLoading.value = false
      }
    }

    const askAboutChart = () => analyzeCandle(selectedCandle.value)

    const recoverDecision = async () => {
      if (!pendingDecision.value || decisionLoading.value) return
      decisionLoading.value = true
      try {
        const requestPayload = pendingDecision.value
        let response = await fetch(`/api/decision-requests/${encodeURIComponent(requestPayload.request_id)}`)
        let result = await response.json()
        if (response.status === 404) {
          // The original request may never have reached FastAPI. Reuse its ID and exact evidence.
          response = await fetch('/api/decisions', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestPayload), signal: AbortSignal.timeout(75000) })
          result = await response.json()
        } else if (result.state === 'complete') result = result.response
        else throw new Error(`Request ${result.state || 'unavailable'}. No duplicate model request was sent. Interrupted work needs a new assessment.`)
        if (!response.ok) throw new Error(decisionErrorMessage(result, 'Recovery failed.'))
        decisionResult.value = result
        decisionSnapshot.value = result.snapshot
        decisionImage.value = requestPayload.image_data_url
        pendingDecision.value = null
        decisionError.value = ''
        loadSavedDecisions().catch(() => {})
      } catch (failure) { decisionError.value = failure.message }
      finally { decisionLoading.value = false }
    }

    const newChat = () => {
      chatGeneration += 1
      chatConversationId.value = crypto.randomUUID()
      chatMessages.value = [{ id: 'chat-welcome', role: 'assistant',
        text: 'New conversation. Ask about the rules or assess the current chart.', tools: [] }]
      chatInput.value = ''
      chatError.value = ''
      chatLoading.value = false
    }

    const sendChat = async (event) => {
      event?.preventDefault()
      const message = chatInput.value.trim()
      if (!message || chatLoading.value || decisionLoading.value) return
      chatError.value = ''
      chatInput.value = ''
      const generation = ++chatGeneration
      const conversationId = chatConversationId.value
      const dataMode = mode.value
      const userId = `chat-user-${Date.now()}-${generation}`
      chatMessages.value = [...chatMessages.value, { id: userId, role: 'user', text: message, tools: [] }]
      chatLoading.value = true
      try {
        const capture = await captureChartContext(selectedCandle.value, 'chat_context')
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(90000),
          body: JSON.stringify({
            message,
            conversation_id: conversationId,
            chart: {
              data_mode: dataMode,
              snapshot_id: capture.snapshot.snapshot_id,
              symbol: capture.frozenSymbol,
              timeframe: capture.frozenInterval,
              cutoff: capture.frozenCutoff,
              image_data_url: capture.imageDataUrl,
            },
          }),
        })
        const payload = await response.json()
        if (generation !== chatGeneration || conversationId !== chatConversationId.value) return
        if (!response.ok) throw new Error(payload.detail || 'The assistant could not answer.')
        const currentCandles = new Map(candles.value.map((candle) => [candle.timestamp, candle]))
        const sameCandles = capture.snapshot.candles.every((frozen) => {
          const current = currentCandles.get(frozen.timestamp)
          return current && ['open', 'high', 'low', 'close', 'volume'].every((key) => current[key] === frozen[key])
        })
        if (generation !== chatGeneration || capture.generation !== requestGeneration
            || symbol.value !== capture.frozenSymbol || timeframe.value !== capture.frozenInterval
            || mode.value !== dataMode || payload.conversation_id !== conversationId
            || selectedCandle.value?.timestamp !== capture.frozenCutoff || !sameCandles
            || capture.indicatorVersion !== indicatorMutationVersion) {
          chatError.value = 'A delayed assistant response was discarded because the visible chart changed.'
          return
        }
        const assessment = payload.assessment
        const matchingAssessment = assessment?.status === 'ok'
          && assessment.ticker === capture.frozenSymbol
          && assessment.interval === capture.frozenInterval
          && assessment.chart_time === capture.frozenCutoff
          && assessment.snapshot_id === capture.snapshot.snapshot_id
          && assessment.data_mode === dataMode
        if (assessment?.status === 'ok' && !matchingAssessment) {
          chatError.value = 'An assistant assessment was discarded because it did not match the captured chart.'
          return
        }
        if (matchingAssessment) {
          decisionSnapshot.value = assessment.decision.snapshot
          decisionImage.value = capture.imageDataUrl
          decisionResult.value = assessment.decision
          voiceDecisionId.value = assessment.decision.decision_id
          loadSavedDecisions().catch((failure) => { voiceError.value = failure.message })
        }
        chatMessages.value = [...chatMessages.value, {
          id: `chat-assistant-${Date.now()}-${generation}`,
          role: 'assistant',
          text: payload.response,
          tools: payload.tools ?? [],
          assessment: matchingAssessment ? assessment : null,
          context: {
            ticker: capture.frozenSymbol,
            dataMode,
            chartTime: capture.frozenCutoff,
            snapshotId: capture.snapshot.snapshot_id,
          },
        }]
      } catch (failure) {
        if (generation === chatGeneration) {
          chatError.value = failure.name === 'TimeoutError'
            ? 'The assistant timed out; the captured chart was not applied.' : failure.message
        }
      } finally {
        if (generation === chatGeneration) chatLoading.value = false
      }
    }

    const loadSavedDecisions = async () => {
      const response = await fetch(`/api/saved-decisions?symbol=${encodeURIComponent(symbol.value)}`)
      if (!response.ok) return
      savedDecisions.value = await response.json()
      if (!voiceDecisionId.value && savedDecisions.value.length) {
        voiceDecisionId.value = savedDecisions.value[0].decision_id
      }
    }

    const releaseVoice = () => {
      voiceGeneration += 1
      if (voiceCloseTimer !== null) window.clearTimeout(voiceCloseTimer)
      if (voiceReadyTimer !== null) window.clearTimeout(voiceReadyTimer)
      voiceCloseTimer = null
      voiceReadyTimer = null
      voiceAbort?.abort()
      voiceAbort = null
      const events = voiceEvents
      const peer = voicePeer
      const microphone = voiceMicrophone
      voiceEvents = null
      voicePeer = null
      voiceMicrophone = null
      microphone?.getTracks().forEach((track) => track.stop())
      events?.close()
      peer?.close()
      if (voiceAudio.value) {
        voiceAudio.value.pause()
        voiceAudio.value.srcObject = null
      }
      microphoneActive.value = false
    }

    const endVoice = () => {
      if (voiceEvents?.readyState === 'open' && voiceStatus.value === 'Connected') {
        voiceStatus.value = 'Ending…'
        voiceEvents.send(JSON.stringify({ type: 'session.close' }))
        voiceMicrophone?.getTracks().forEach((track) => track.stop())
        microphoneActive.value = false
        voiceCloseTimer = window.setTimeout(() => {
          voiceStatus.value = 'Ended; provider close confirmation timed out.'
          releaseVoice()
        }, 15000)
      } else {
        releaseVoice()
        voiceStatus.value = 'Ended'
      }
    }

    const startVoice = async () => {
      const decisionId = voiceDecisionId.value
      if (!decisionId) return
      releaseVoice()
      const generation = voiceGeneration
      voiceError.value = ''
      voiceInputTranscript.value = ''
      voiceOutputTranscript.value = ''
      voiceStatus.value = 'Requesting microphone…'
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access requires localhost or HTTPS.')
        const microphone = await navigator.mediaDevices.getUserMedia({ audio: true })
        if (generation !== voiceGeneration) {
          microphone.getTracks().forEach((track) => track.stop())
          return
        }
        voiceMicrophone = microphone
        microphoneActive.value = true
        const peer = new RTCPeerConnection()
        voicePeer = peer
        peer.addEventListener('track', (event) => {
          if (generation !== voiceGeneration || !voiceAudio.value) return
          voiceAudio.value.srcObject = new MediaStream([event.track])
          voiceAudio.value.play().catch(() => {
            voiceStatus.value = 'Connected; press play on the audio control.'
          })
        })
        peer.addEventListener('connectionstatechange', () => {
          if (generation !== voiceGeneration) return
          if (['failed', 'disconnected', 'closed'].includes(peer.connectionState)) {
            voiceStatus.value = 'Disconnected'
            releaseVoice()
          }
        })
        for (const track of microphone.getAudioTracks()) peer.addTrack(track, microphone)
        const events = peer.createDataChannel('oai-events')
        voiceEvents = events
        events.addEventListener('message', ({ data }) => {
          if (generation !== voiceGeneration) return
          let message
          try { message = JSON.parse(data) } catch { return }
          if (message.type === 'session.started') {
            if (voiceReadyTimer !== null) window.clearTimeout(voiceReadyTimer)
            voiceReadyTimer = null
            voiceStatus.value = 'Connected'
          }
          if (message.type === 'session.input_transcript.delta' && typeof message.delta === 'string') {
            voiceInputTranscript.value += message.delta
          }
          if (message.type === 'session.output_transcript.delta' && typeof message.delta === 'string') {
            voiceOutputTranscript.value += message.delta
          }
          if (message.type === 'session.closed') {
            voiceStatus.value = 'Ended'
            releaseVoice()
          }
        })
        events.addEventListener('close', () => {
          if (generation !== voiceGeneration) return
          voiceStatus.value = 'Disconnected'
          releaseVoice()
        })
        voiceStatus.value = 'Connecting…'
        const offer = await peer.createOffer()
        await peer.setLocalDescription(offer)
        if (peer.iceGatheringState !== 'complete') {
          await new Promise((resolve, reject) => {
            const timer = window.setTimeout(() => {
              peer.removeEventListener('icegatheringstatechange', check)
              reject(new Error('Timed out gathering WebRTC candidates.'))
            }, 10000)
            function check() {
              if (peer.iceGatheringState !== 'complete') return
              window.clearTimeout(timer)
              peer.removeEventListener('icegatheringstatechange', check)
              resolve()
            }
            peer.addEventListener('icegatheringstatechange', check)
            check()
          })
        }
        if (generation !== voiceGeneration) return
        voiceAbort = new AbortController()
        const response = await fetch('/api/voice-sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ decision_id: decisionId, offer_sdp: peer.localDescription?.sdp }),
          signal: voiceAbort.signal,
        })
        const result = await response.json()
        if (!response.ok) throw new Error(result.detail || 'Voice connection failed.')
        if (generation !== voiceGeneration) return
        await peer.setRemoteDescription({ type: 'answer', sdp: result.answer_sdp })
        if (voiceStatus.value !== 'Connected') {
          voiceReadyTimer = window.setTimeout(() => {
            if (generation !== voiceGeneration || voiceStatus.value === 'Connected') return
            voiceError.value = 'Voice session did not start before the timeout.'
            voiceStatus.value = 'Failed'
            releaseVoice()
          }, 20000)
        }
        // POST starts the session; session.started arrives on the event channel.
      } catch (error) {
        if (generation !== voiceGeneration) return
        voiceError.value = error.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Allow microphone access and retry.'
          : error.message
        voiceStatus.value = 'Failed'
        releaseVoice()
      }
    }

    const connectCandleStream = (generation) => {
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
      reconnectTimer = null
      socket?.close()
      backendSocketStatus.value = 'connecting'
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
      const url = new URL(`${protocol}://${window.location.host}/ws/candles`)
      url.searchParams.set('symbol', symbol.value)
      url.searchParams.set('timeframe', timeframe.value)
      url.searchParams.set('limit',String(INITIAL_HISTORY_BARS))
      const cached = historyCache.get(symbol.value,timeframe.value)
      if (cached?.stream_id) {
        url.searchParams.set('stream_id',cached.stream_id)
        for (const [name,field] of [['since','watermark'],['daily_since','daily_watermark'],['interval_since','interval_watermark']]) {
          url.searchParams.set(name,String(cached[field] ?? 0))
        }
      }
      const activeSocket = new WebSocket(url)
      socket = activeSocket
      let retryScheduled = false
      const retry = () => {
        if (retryScheduled || generation !== requestGeneration || socket !== activeSocket || mode.value !== 'live') return
        retryScheduled = true
        backendSocketStatus.value = 'disconnected'
        feedStatus.value = 'unavailable'
        reconnectTimer = window.setTimeout(() => {
          if (generation === requestGeneration && mode.value === 'live') connectCandleStream(generation)
        }, reconnectDelay)
        reconnectDelay = Math.min(30000,reconnectDelay*2)
      }
      // A failed proxy upgrade can leave CONNECTING open without delivering close.
      const connectionDeadline = window.setTimeout(() => {
        if (generation === requestGeneration && socket === activeSocket && activeSocket.readyState !== WebSocket.OPEN) {
          retry()
          activeSocket.close()
        }
      }, 5000)

      activeSocket.addEventListener('open', () => {
        window.clearTimeout(connectionDeadline)
        reconnectDelay = 1000
        if (generation === requestGeneration) backendSocketStatus.value = 'connected'
      })
      activeSocket.addEventListener('message', (event) => {
        if (generation !== requestGeneration) return
        const message = JSON.parse(event.data)
        if (message.symbol !== symbol.value || message.interval !== timeframe.value) return
        if (message.market) marketState.value = message.market
        if (message.history_fetch) historyFetch.value = message.history_fetch
        if (message.type === 'history') {
          historyCache.put(symbol.value,timeframe.value,message)
          historyEarliest.value = message.history_earliest ?? message.daily_earliest ?? null
          historyPolicy.value = message.history_policy ?? null
          nextBefore = message.next_before
          lastWatermark = message.watermark ?? 0
          candles.value = message.candles
          candleStatusByTime.value = Object.fromEntries(message.status.map((s) => [s.timestamp,s]))
          selectedCandle.value = candles.value.at(-1) ?? null
          completion.value = message.status.at(-1) ?? null
          source.value = message.source
          historyKind.value = message.data_kind ?? 'recorded'
          historyMessage.value = message.message ?? ''
          historyLoading.value = false
          status.value = candles.value.length ? `${candles.value.length} ${timeframe.value} candles · UTC` : 'Recent history unavailable · retrying'
          if (candles.value.length) error.value = ''
          chartAdapter?.setCandles(candles.value)
          chartAdapter?.setIndicators(indicators.value)
          return
        }
        historyCache.update(symbol.value,timeframe.value,message)
        source.value = message.source
        feedStatus.value = message.feed_status
        feedDetail.value = message.detail ?? ''
        if (message.source_age_seconds !== null && message.source_age_seconds !== undefined) {
          sourceAgeBase = message.source_age_seconds
          sourceAgeMeasuredAt = Date.now()
          sourceAgeSeconds.value = sourceAgeBase
        }
        if (message.type === 'candle') {
          if (message.watermark && message.watermark < lastWatermark) return
          lastWatermark = message.watermark ?? lastWatermark
          if (!followingLatest && message.candle.timestamp > candles.value.at(-1)?.timestamp) return
          if (candles.value.length && message.candle.timestamp < candles.value[0].timestamp) return
          liveCandleSource.value = message.source
          lastLiveCandleTime.value = message.candle.timestamp
          completion.value = message.completion
          candleStatusByTime.value = {
            ...candleStatusByTime.value,
            [message.candle.timestamp]: message.completion,
          }
          replaceOrAppendCandle(message.candle)
          status.value = `${candles.value.length} ${timeframe.value} candles · UTC`
          loadIndicators(generation).catch((failure) => { indicatorError.value = failure.message })
          refreshPaperQuote()
        }
      })
      activeSocket.addEventListener('error', () => {
        window.clearTimeout(connectionDeadline)
        retry()
        activeSocket.close()
      })
      activeSocket.addEventListener('close', () => {
        window.clearTimeout(connectionDeadline)
        retry()
      })
    }

    const loadIndicators = async (generation = requestGeneration) => {
      const version = indicatorMutationVersion
      const query = new URLSearchParams({
        symbol: symbol.value,
        timeframe: timeframe.value,
        limit:String(Math.min(2000,Math.max(INITIAL_HISTORY_BARS,candles.value.length))),
      })
      const [typesResponse, instancesResponse] = await Promise.all([
        fetch('/api/indicator-types'),
        fetch(`/api/indicators?${query}`),
      ])
      if (!typesResponse.ok || !instancesResponse.ok) {
        throw new Error('Indicator configuration could not be loaded')
      }
      const typesPayload = await typesResponse.json()
      const instancesPayload = await instancesResponse.json()
      if (generation !== requestGeneration || version !== indicatorMutationVersion) return
      indicatorTypes.value = typesPayload.types
      indicators.value = instancesPayload.instances
      indicatorWindowDraft.value = Object.fromEntries(
        indicators.value.map((instance) => [instance.indicator_id, String(instance.settings.window)]),
      )
      chartAdapter?.setIndicators(indicators.value)
    }

    const evaluateReplayIndicators = async () => {
      if (mode.value !== 'replay') return
      const generation = ++replayIndicatorGeneration
      const version = indicatorMutationVersion
      const response = await fetch('/api/indicators/evaluate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: symbol.value, timeframe: timeframe.value,
          candles: candles.value, status: Object.values(candleStatusByTime.value) }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Replay indicators could not be calculated.')
      if (generation !== replayIndicatorGeneration || mode.value !== 'replay' || version !== indicatorMutationVersion) return
      indicators.value = result.instances
      chartAdapter?.setIndicators(indicators.value)
    }

    const createIndicator = async (event) => {
      event.preventDefault()
      if (indicatorBusy.value) return
      indicatorBusy.value = true
      indicatorMutationVersion += 1
      indicatorError.value = ''
      indicatorNotice.value = ''
      const windowSize = Number(indicatorWindow.value)
      try {
        const response = await fetch('/api/indicators', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: symbol.value,
            timeframe: timeframe.value,
            type: indicatorType.value,
            name: indicatorName.value,
            settings: { window: windowSize },
          }),
        })
        const payload = await response.json()
        if (!response.ok) {
          throw new Error(payload.detail || 'Indicator could not be created')
        }
        indicators.value = payload.instances
        chartAdapter?.setIndicators(indicators.value)
        indicatorWindowDraft.value = Object.fromEntries(
          indicators.value.map((instance) => [instance.indicator_id, String(instance.settings.window)]),
        )
        if (mode.value === 'replay') await evaluateReplayIndicators()
        indicatorNotice.value = `${payload.created.name} saved for ${timeframe.value}.`
        indicatorName.value = ''
      } catch (requestError) {
        indicatorError.value = requestError.message
      } finally { indicatorBusy.value = false }
    }

    const updateIndicator = async (instance) => {
      if (indicatorBusy.value) return
      indicatorBusy.value = true
      indicatorMutationVersion += 1
      indicatorError.value = ''
      indicatorNotice.value = ''
      try {
        const response = await fetch(`/api/indicators/${instance.indicator_id}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ settings: { window: Number(indicatorWindowDraft.value[instance.indicator_id]) } }),
        })
        const result = await response.json()
        if (!response.ok) throw new Error(result.detail || 'Indicator window could not be changed.')
        indicators.value = result.instances
        if (mode.value === 'replay') await evaluateReplayIndicators()
        else chartAdapter?.setIndicators(indicators.value)
        indicatorNotice.value = `${instance.name} window updated.`
      } catch (failure) { indicatorError.value = failure.message }
      finally { indicatorBusy.value = false }
    }

    const deleteIndicator = async (instance) => {
      if (indicatorBusy.value) return
      indicatorBusy.value = true
      indicatorMutationVersion += 1
      replayIndicatorGeneration += 1
      indicatorError.value = ''
      indicatorNotice.value = ''
      const context = strategyContext()
      try {
        const response = await fetch(`/api/indicators/${instance.indicator_id}`, { method: 'DELETE' })
        const result = await response.json()
        if (!response.ok) throw new Error(result.detail || 'Indicator could not be deleted.')
        indicatorMutationVersion += 1
        replayIndicatorGeneration += 1
        const id = String(instance.indicator_id)
        indicators.value = indicators.value.filter((item) => String(item.indicator_id) !== id)
        delete indicatorWindowDraft.value[instance.indicator_id]
        if ([strategyConfig.value?.fastId, strategyConfig.value?.slowId].some((value) => String(value) === id)) {
          strategyConfig.value = null
          strategySignals.value = null
          strategyError.value = 'A selected SMA was deleted. Select a new pair and apply the preview.'
        }
        for (const key of ['fastId', 'slowId']) {
          if (String(strategyDraft.value[key]) === id) strategyDraft.value[key] = ''
        }
        chartAdapter?.setIndicators(indicators.value)
        if (context === strategyContext()) indicatorNotice.value = `${instance.name} deleted.`
        else {
          await loadIndicators()
          if (mode.value === 'replay') await evaluateReplayIndicators()
        }
      } catch (failure) {
        if (context === strategyContext()) indicatorError.value = failure.message
      } finally { indicatorBusy.value = false }
    }

    // This refreshes a public quote, never restores an account.
    let quoteGeneration = 0
    const refreshPaperQuote = async () => {
      const generation = ++quoteGeneration
      const ticker = symbol.value
      if (mode.value !== 'live') { paperQuote.value = null; return }
      try {
        const response = await fetch(`/api/paper-session/quote?symbol=${encodeURIComponent(ticker)}`, { signal: AbortSignal.timeout(10000) })
        if (!response.ok) throw new Error('Price unavailable')
        const result = await response.json()
        if (generation === quoteGeneration && ticker === symbol.value && mode.value === 'live') paperQuote.value = result.quote
      } catch {
        if (generation === quoteGeneration) paperQuote.value = null
      }
    }
    const submitPaperAction = async (side) => {
      if (paperBusy.value) return
      paperError.value = ''
      paperNotice.value = ''
      if (mode.value !== 'live') { paperError.value = 'Replay is read only.'; return }
      if (!/^\d+$/.test(paperQuantity.value) || !Number.isSafeInteger(Number(paperQuantity.value)) || Number(paperQuantity.value) < 1) {
        paperError.value = 'Shares must be a positive whole number.'; return
      }
      const ticker = symbol.value
      paperBusy.value = true
      try {
        const response = await fetch('/api/paper-session/trade', { method: 'POST',
          headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000),
          body: JSON.stringify({ symbol: ticker, side, quantity: Number(paperQuantity.value), data_mode: mode.value,
            state: { cash_cents: paperSession.value.cash_cents, positions: paperSession.value.positions } }),
        })
        const result = await response.json()
        if (!response.ok) throw new Error(result.detail || 'Trade failed; account unchanged.')
        paperSession.value = { ...result.state, transactions: [...paperSession.value.transactions, result.fill] }
        paperNotice.value = `${side === 'buy' ? 'Bought' : 'Sold'} ${result.fill.quantity} ${ticker} at ${formatMoney(result.fill.price)}.`
      } catch (failure) {
        paperError.value = `${failure.message} No local trade was applied.`
      } finally { paperBusy.value = false; refreshPaperQuote() }
    }

    const loadDashboard = async (nextTimeframe) => {
      if (historyRetryTimer !== null) window.clearTimeout(historyRetryTimer)
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
      socket?.close()
      socket = null
      followingLatest = true
      const generation = ++requestGeneration
      mode.value = 'live'
      timeframe.value = nextTimeframe
      symbol.value = DEFAULT_SYMBOL
      error.value = ''
      status.value = `Loading ${nextTimeframe} candles…`
      feedStatus.value = 'connecting'
      feedDetail.value = ''
      source.value = 'Yahoo Finance history'
      historyLoading.value = true
      chartContextLoading.value = true
      historyMessage.value = ''
      liveCandleSource.value = null
      lastLiveCandleTime.value = null
      replayObservationTime.value = null
      sourceAgeBase = null
      sourceAgeMeasuredAt = null
      sourceAgeSeconds.value = null
      historyCache.cancelPrefetch()
      const cached = historyCache.get(symbol.value,nextTimeframe)
      nextBefore = cached?.next_before ?? null
      historyEarliest.value = cached?.history_earliest ?? cached?.daily_earliest ?? null
      historyPolicy.value = cached?.history_policy ?? null
      completion.value = cached?.status.at(-1) ?? null
      indicators.value = []
      resetChart(cached?.candles ?? [], cached?.status ?? [])
      if (cached?.candles.length) {
        status.value = `${cached.candles.length} cached ${nextTimeframe} candles · refreshing · UTC`
        source.value = cached.source ?? 'Recorded SQLite history'
        historyKind.value = cached.data_kind ?? 'recorded'
        marketState.value = cached.market ?? null
        historyFetch.value = cached.history_fetch ?? null
        historyMessage.value = 'Showing cached history while checking the latest saved candles.'
        if (cached.latest_source_time) {
          sourceAgeBase = Math.max(0,(Date.now()-Date.parse(cached.latest_source_time))/1000)
          sourceAgeMeasuredAt = Date.now()
          sourceAgeSeconds.value = sourceAgeBase
        }
      }

      try {
        const historyResponse = await historyCache.load(symbol.value,nextTimeframe)
        if (generation !== requestGeneration) return
        const history = historyResponse.candles
        historyEarliest.value = historyResponse.history_earliest ?? historyResponse.daily_earliest ?? null
        historyPolicy.value = historyResponse.history_policy ?? null
        nextBefore = historyResponse.next_before
        lastWatermark = historyResponse.watermark ?? 0
        if (!Array.isArray(history)) throw new Error('Invalid candle history response')
        historyRetryDelay = 2000
        historyMessage.value = historyResponse.message ?? ''
        historyKind.value = historyResponse.data_kind ?? 'test'
        marketState.value = historyResponse.market ?? null
        historyFetch.value = historyResponse.history_fetch ?? null
        source.value = historyResponse.source ?? 'TEST DATA — configured CSV fixture'
        feedDetail.value = historyResponse.volume_note ?? 'Explicit test fixture; not live market history.'
        if (historyResponse.latest_source_time) {
          sourceAgeBase = Math.max(0, (Date.now() - Date.parse(historyResponse.latest_source_time)) / 1000)
          sourceAgeMeasuredAt = Date.now()
          sourceAgeSeconds.value = sourceAgeBase
        }
        completion.value = historyResponse.status[historyResponse.status.length - 1]
        resetChart(history, historyResponse.status)
        status.value = history.length ? `${history.length} ${historyResponse.timeframe} candles · UTC`
          : 'No recorded candles · waiting for feed'
        if (historyResponse.live_feed_enabled === false) {
          socket?.close()
          backendSocketStatus.value = 'disconnected'
          feedStatus.value = 'disabled'
        } else connectCandleStream(generation)
        historyCache.prefetch(symbol.value,TIMEFRAMES.map(([value])=>value).filter(value=>value!==nextTimeframe))
        if (historyResponse.daily_download_pending || historyResponse.interval_download_pending || historyResponse.minute_download_pending) {
          historyMessage.value = `Loading Yahoo ${timeframe.value} history; saved candles remain available.`
          if (!history.length) historyRetryTimer = window.setTimeout(()=>{
            if (generation===requestGeneration && mode.value==='live') loadDashboard(nextTimeframe)
          },4000)
        }
        // Supporting panels cannot block a usable market chart or its live socket.
        loadIndicators(generation)
          .catch((failure) => { if (generation === requestGeneration) indicatorError.value = `Indicator configuration could not be loaded: ${failure.message}` })
          .finally(() => { if (generation === requestGeneration) chartContextLoading.value = false })
        refreshPaperQuote().catch((failure) => { paperError.value = failure.message })
      } catch (requestError) {
        if (generation === requestGeneration) {
          error.value = `${requestError.message}. Retrying recent history; check that FastAPI is running.`
          status.value = candles.value.length ? `${candles.value.length} saved candles · retrying history` : 'Recent history unavailable · retrying'
          connectCandleStream(generation)
          historyRetryTimer = window.setTimeout(() => {
            if (generation === requestGeneration && mode.value === 'live') loadDashboard(nextTimeframe)
          }, historyRetryDelay)
          historyRetryDelay = Math.min(30000,historyRetryDelay*2)
        }
      } finally {
        if (generation === requestGeneration) historyLoading.value = false
      }
    }

    const applyReplaySelection = (nextSymbol) => {
      symbol.value = nextSymbol
      const selection = replaySelections.value.find((item) => item.ticker === nextSymbol)
      if (!selection) return
      replayStart.value = utcInputValue(selection.first_source_time)
      replayEnd.value = utcInputValue(
        new Date(new Date(selection.last_source_time).getTime() + 1000).toISOString(),
      )
      replayStoredCount.value = selection.observations
    }

    const loadWatchlist = async () => {
      try {
        const response = await fetch('/api/replay/selections')
        if (!response.ok) throw new Error('Recorded symbols are unavailable.')
        replaySelections.value = (await response.json()).selections
        watchlistError.value = ''
      } catch (requestError) {
        watchlistError.value = requestError.message
      }
    }

    const loadReplaySelections = async (preferredSymbol = null) => {
      historyCache.cancelPrefetch()
      chartContextLoading.value = true
      replaySelectionLoading.value = true
      const generation = ++requestGeneration
      socket?.close()
      mode.value = 'replay'
      error.value = ''
      source.value = 'Recorded SQLite session'
      feedStatus.value = 'disconnected'
      backendSocketStatus.value = 'disconnected'
      sourceAgeSeconds.value = null
      replayObservationTime.value = null
      replayReceiptTime.value = null
      replayProgress.value = 'Not started'
      status.value = 'Loading recorded sessions…'
      resetChart([])
      indicators.value = []
      try {
        const response = await fetch('/api/replay/selections')
        if (!response.ok) throw new Error(`Replay selections failed with status ${response.status}`)
        const payload = await response.json()
        if (generation !== requestGeneration) return
        replaySelections.value = payload.selections
        if (!payload.selections.length) {
          error.value = EMPTY_REPLAY_MESSAGE
          status.value = 'No replay data'
          return
        }
        applyReplaySelection(
          payload.selections.find((item) => item.ticker === preferredSymbol)?.ticker
            ?? payload.selections[0].ticker,
        )
        await loadIndicators(generation)
        status.value = 'Choose a saved range, then start Replay'
      } catch (requestError) {
        if (generation === requestGeneration) {
          error.value = requestError.message
          status.value = 'Replay unavailable'
        }
      } finally {
        if (generation === requestGeneration) { replaySelectionLoading.value = false; chartContextLoading.value = false }
      }
    }

    const startReplay = () => {
      const generation = ++requestGeneration
      socket?.close()
      error.value = ''
      source.value = 'Recorded SQLite session'
      feedStatus.value = 'disconnected'
      feedDetail.value = 'Replay is read-only; Yahoo live feed is not used.'
      backendSocketStatus.value = 'connecting'
      replayObservationTime.value = null
      replayReceiptTime.value = null
      replayProgress.value = 'Starting'
      completion.value = null
      resetChart([])

      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
      const url = new URL(`${protocol}://${window.location.host}/ws/replay`)
      url.searchParams.set('symbol', symbol.value)
      url.searchParams.set('timeframe', timeframe.value)
      url.searchParams.set('start', utcRequestValue(replayStart.value))
      url.searchParams.set('end', utcRequestValue(replayEnd.value))
      url.searchParams.set('speed', '100')
      const activeSocket = new WebSocket(url)
      socket = activeSocket

      activeSocket.addEventListener('open', () => {
        if (generation === requestGeneration) backendSocketStatus.value = 'connected'
      })
      activeSocket.addEventListener('message', (event) => {
        if (generation !== requestGeneration) return
        const message = JSON.parse(event.data)
        if (message.type === 'replay_started') {
          status.value = `Replay started · ${message.total} recorded arrivals`
          return
        }
        if (message.type === 'replay_empty') {
          error.value = message.message || EMPTY_REPLAY_MESSAGE
          status.value = 'No replay data'
          replayProgress.value = 'Empty selection'
          return
        }
        if (message.type === 'replay_error') {
          error.value = message.message
          status.value = 'Replay failed'
          return
        }
        if (message.type === 'replay_observation') {
          replayObservationTime.value = message.replay_observation_time
          replayReceiptTime.value = message.replay_receipt_time
          replayProgress.value = `${message.sequence} of ${message.total}`
          for (const update of message.updates) {
            completion.value = update.completion
            candleStatusByTime.value = {
              ...candleStatusByTime.value,
              [update.candle.timestamp]: update.completion,
            }
            replaceOrAppendCandle(update.candle)
          }
          status.value = `Replay ${message.sequence} of ${message.total}`
          evaluateReplayIndicators().catch((failure) => { indicatorError.value = failure.message })
          refreshPaperQuote()
          return
        }
        if (message.type === 'replay_complete') {
          replayStoredCount.value = message.stored_observation_count_after
          status.value = `Replay complete · ${candles.value.length} ${timeframe.value} candles`
          replayProgress.value = 'Complete'
          feedDetail.value = `Read-only check: ${message.stored_observation_count_before} observations before, ${message.stored_observation_count_after} after.`
          evaluateReplayIndicators().catch((failure) => { indicatorError.value = failure.message })
        }
      })
      activeSocket.addEventListener('error', () => {
        if (generation === requestGeneration) backendSocketStatus.value = 'error'
      })
      activeSocket.addEventListener('close', () => {
        if (generation === requestGeneration) backendSocketStatus.value = 'disconnected'
      })
    }

    const changeTimeframe = (nextTimeframe) => {
      timeframe.value = nextTimeframe
      if (mode.value === 'replay') startReplay()
      else loadDashboard(nextTimeframe)
    }

    onMounted(() => {
      loadDashboard('1m')
      loadWatchlist()
      refreshStrategyAccount().catch((failure) => { decisionError.value = failure.message })
      loadSavedDecisions().catch((failure) => { voiceError.value = failure.message })
      ageTimer = window.setInterval(() => {
        if (decisionResult.value?.snapshot?.expires_at && Date.now() >= Date.parse(decisionResult.value.snapshot.expires_at)) {
          const validity = decisionResult.value.current_validity
          decisionResult.value.current_validity = { valid: false, reasons: [...new Set([...(validity?.reasons ?? []), 'assessment_expired'])] }
        }
        if (sourceAgeBase !== null && sourceAgeMeasuredAt !== null) {
          sourceAgeSeconds.value = sourceAgeBase + (Date.now() - sourceAgeMeasuredAt) / 1000
        }
      }, 1000)
      quoteTimer = window.setInterval(() => {
        refreshPaperQuote()
        refreshStrategyAccount().catch(() => {})
      }, 5000)
    })

    onBeforeUnmount(() => {
      clearTimeout(strategyTimer)
      strategyAbort?.abort()
      strategyGeneration += 1
      historyCache.dispose()
      if (historyRetryTimer !== null) window.clearTimeout(historyRetryTimer)
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
      releaseVoice()
      requestGeneration += 1
      socket?.close()
      chartAdapter?.destroy()
      if (ageTimer !== null) window.clearInterval(ageTimer)
      window.clearInterval(quoteTimer)
    })

    return () => {
      const selected = selectedCandle.value
      const displayTime = selected ? formatCandleTimestamp(selected.timestamp) : null
      const inspectedCompletion = selected ? candleStatusByTime.value[selected.timestamp] : completion.value
      const candleState = inspectedCompletion
        ? inspectedCompletion.interval_ended
          ? inspectedCompletion.coverage_complete
            ? 'Complete'
            : 'Ended · partial coverage'
          : 'Still forming'
        : 'Waiting for candle status'
      const replayTime = replayObservationTime.value
        ? `${formatCandleTimestamp(replayObservationTime.value).date} ${formatCandleTimestamp(replayObservationTime.value).time}`
        : 'Waiting for Replay'
      const latestCandleTime = candles.value.at(-1)?.timestamp
      const latestCandleLabel = latestCandleTime
        ? `${formatCandleTimestamp(latestCandleTime).date} ${formatCandleTimestamp(latestCandleTime).time}`
        : 'Unavailable'
      const selectedIndicatorValues = selected
        ? indicators.value.map((instance) => ({
            ...instance,
            selectedValue: instance.values.find(
              (point) => point.timestamp === selected.timestamp,
            )?.value ?? null,
          }))
        : []
      const decisionAnswers = Object.fromEntries(
        (decisionResult.value?.answers ?? []).map((answer) => [answer.name, answer.choice]),
      )
      const decisionReady = decisionReadiness({instances: indicators.value,
        symbol: symbol.value, timeframe: timeframe.value,
        config: strategyConfig.value?.context === strategyContext() ? strategyConfig.value : null,
        cutoff: selected?.timestamp, completion: selected ? candleStatusByTime.value[selected.timestamp] : null,
        loading: chartContextLoading.value})
      const selectedVoiceDecision = savedDecisions.value.find(
        (item) => item.decision_id === voiceDecisionId.value,
      )

      const selectedIndicatorPanel = h('section', { class: 'indicator-values', 'aria-label': 'Indicator values' }, [
                      h('h3', 'Indicator values'),
                      selectedIndicatorValues.length
                        ? h('dl', { class: 'indicator-value-grid' }, selectedIndicatorValues.map((instance) =>
                            detailItem(instance.name, instance.selectedValue === null
                              ? 'Warm-up gap' : `${instance.selectedValue} ${instance.units}`,
                            `indicator-value-${instance.indicator_id}`)))
                        : h('p', 'No indicators configured for this chart.'),
                    ])

      const indicatorPanel = h('section', { class: 'indicator-panel', 'aria-labelledby': 'indicator-title' }, [
            h('div', { class: 'indicator-heading' }, [
              h('div', [
                h('p', { class: 'eyebrow' }, 'Python indicators'),
                h('h2', { id: 'indicator-title' }, 'Configured indicators'),
              ]),
              h('p', `${indicators.value.length} saved for ${symbol.value} ${timeframe.value}`),
            ]),
            h('form', { class: 'indicator-form', onSubmit: createIndicator }, [
              h('label', [
                h('span', 'Indicator type'),
                h('select', {
                  'aria-label': 'Indicator type',
                  value: indicatorType.value,
                  onChange: (event) => { indicatorType.value = event.target.value },
                }, indicatorTypes.value.map((item) =>
                  h('option', { value: item.type }, item.label),
                )),
              ]),
              h('label', [
                h('span', 'Indicator name'),
                h('input', {
                  'aria-label': 'Indicator name',
                  required: true,
                  maxlength: '80',
                  value: indicatorName.value,
                  onInput: (event) => { indicatorName.value = event.target.value },
                }),
              ]),
              h('label', [
                h('span', 'Window'),
                h('input', {
                  'aria-label': 'Indicator window',
                  type: 'number',
                  step: '1',
                  min: '0',
                  required: true,
                  value: indicatorWindow.value,
                  onInput: (event) => { indicatorWindow.value = event.target.value },
                }),
              ]),
              h('button', { class: 'replay-button', type: 'submit', disabled: chartContextLoading.value || indicatorBusy.value }, 'Add indicator'),
            ]),
            indicatorError.value
              ? h('p', { class: 'error', role: 'alert', 'data-testid': 'indicator-error' }, indicatorError.value)
              : null,
            indicatorNotice.value
              ? h('p', { class: 'indicator-notice', 'aria-live': 'polite' }, indicatorNotice.value)
              : null,
            h('div', { class: 'indicator-list' }, indicators.value.map((instance) => {
              const definition = indicatorTypes.value.find((item) => item.type === instance.type)
              return h('article', { class: 'indicator-card' }, [
                h('strong', instance.name),
                h('span', `${definition?.label ?? instance.type} · window ${instance.settings.window}`),
                h('small', definition?.description ?? ''),
                h('label', [
                  'Change window ',
                  h('input', { type: 'number', min: '1', step: '1',
                    'aria-label': `${instance.name} window`,
                    value: indicatorWindowDraft.value[instance.indicator_id] ?? String(instance.settings.window),
                    onInput: (event) => { indicatorWindowDraft.value = {
                      ...indicatorWindowDraft.value, [instance.indicator_id]: event.target.value,
                    } },
                  }),
                ]),
                h('div', { class: 'indicator-card-actions' }, [
                  h('button', { type: 'button', class: 'replay-button', disabled: indicatorBusy.value,
                    onClick: () => updateIndicator(instance) }, `Update ${instance.name}`),
                  h('button', { type: 'button', class: 'indicator-delete', disabled: indicatorBusy.value,
                    'aria-label': `Delete ${instance.name}`, onClick: () => deleteIndicator(instance) }, `Delete ${instance.name}`),
                ]),
              ])
            })),
            h('p', { class: 'selected-candle-context' }, selected ? `Selected candle: ${selected.timestamp}` : 'Choose a candle to inspect indicator values.'),
            selectedIndicatorPanel,
          ])

      const preview = strategyPreview.value
      const smaChoices = indicators.value.filter((item) => item.type === 'sma')
      const strategyPanel = h('section', { class: 'strategy-panel', 'aria-labelledby': 'strategy-title' }, [
        h('h2', { id: 'strategy-title' }, 'SMA crossover strategy'),
        h('p', 'Choose two saved SMAs below. Create or change their lengths in Configured indicators. Upward crossing enters while flat; downward crossing closes an existing position. Otherwise hold or wait.'),
        h('form', { class: 'strategy-form', onSubmit: applyStrategy }, [
          ...[['fastId', 'Fast SMA'], ['slowId', 'Slow SMA']].map(([key, label]) => h('label', [
            label,
            h('select', { 'aria-label': label, value: strategyDraft.value[key],
              onChange: (event) => { strategyDraft.value = { ...strategyDraft.value, [key]: event.target.value } } }, [
              h('option', { value: '' }, 'Select a saved SMA'),
              ...smaChoices.map((item) => h('option', { value: String(item.indicator_id) }, `${item.name} · ${item.settings.window} candles`)),
            ]),
          ])),
          h('label', [ 'Order size (whole shares)', h('input', { 'aria-label': 'Strategy order size',
            type: 'number', min: '1', step: '1', value: strategyDraft.value.quantity,
            onInput: (event) => { strategyDraft.value = { ...strategyDraft.value, quantity: event.target.value } } }) ]),
          h('button', { class: 'replay-button', type: 'submit', disabled: chartContextLoading.value }, 'Apply strategy preview'),
        ]),
        strategyError.value ? h('p', { class: 'error', role: 'alert', 'data-testid': 'strategy-error' }, strategyError.value) : null,
        h('p', { 'data-testid': 'strategy-pair' }, preview.fast
          ? `Selected pair: ${preview.fast} (${preview.fastWindow}) / ${preview.slow} (${preview.slowWindow}); entry size ${preview.quantity}.`
          : 'No valid strategy pair selected for this chart.'),
        h('p', { 'data-testid': 'strategy-signal' }, preview.available
          ? `${symbol.value} ${timeframe.value} · ${preview.chartTime} · crossover ${preview.signal} · fast ${preview.fastValue} / slow ${preview.slowValue}`
          : 'Crossover unavailable for this candle.'),
        h('p', { 'data-testid': 'strategy-action' }, preview.available
          ? `Strategy preview: ${preview.action}${preview.actionQuantity ? ` ${preview.actionQuantity} shares` : ''}. ${preview.reason}` : preview.reason),
        h('p', { 'data-testid': 'strategy-markers' }, `Chart crossover markers: ${preview.markers.length}; arrows are signals, not fills.`),
        h('p', paperAccount.value
          ? `Preview uses the currently loaded paper account: cash ${formatMoney(paperAccount.value.cash)}, ${paperAccount.value.shares} shares. Selecting an older candle does not reconstruct a historical account.`
          : 'The page account starts with $100,000.'),
        h('p', { class: 'sidebar-note' }, 'Preview only; applies no orders. Python computes the chart SMAs and crossover signals from completed, fully covered candles. Pair selection is local to this page; saved SMA lengths persist. Chart assessments use this pair when it is applied.'),
      ])

      const account = paperAccount.value
      const paperPanel = h('section', { class: 'paper-panel', 'aria-labelledby': 'paper-title' }, [
        h('p', { class: 'eyebrow' }, 'Page-only simulation'),
        h('h2', { id: 'paper-title' }, 'Paper trading'),
        h('p', 'Start with $100,000. Refresh this page to reset. Nothing in this account is saved.'),
        h('dl', { class: 'account-summary' }, [
          detailItem('Cash available', formatMoney(account.cash), 'paper-cash'),
          detailItem(`${symbol.value} shares held`, account.shares, 'paper-shares'),
        ]),
        h('p', { 'data-testid': 'paper-quote' }, paperQuote.value
          ? `${formatMoney(paperQuote.value.price)} · ${paperQuote.value.timestamp} · ${paperQuote.value.source} · ${paperQuote.value.status}`
          : 'No available price. Trading is disabled.'),
        mode.value === 'replay' ? h('p', 'Replay is read only. Use Backtesting to simulate historical trades.') : null,
        h('div', { class: 'paper-trade-row' }, [
          h('label', [h('span', 'Shares'), h('input', { type: 'text', inputmode: 'numeric',
            'aria-label': 'Paper share quantity', value: paperQuantity.value,
            onInput: (event) => { paperQuantity.value = event.target.value } })]),
          ...['buy', 'sell'].map((side) => h('button', { type: 'button',
            disabled: paperBusy.value || mode.value !== 'live' || !paperQuote.value || chartContextLoading.value,
            onClick: () => submitPaperAction(side) }, side === 'buy' ? 'Buy' : 'Sell')),
        ]),
        paperError.value ? h('p', { class: 'error', role: 'alert', 'data-testid': 'paper-error' }, paperError.value) : null,
        paperNotice.value ? h('p', { 'aria-live': 'polite' }, paperNotice.value) : null,
        h('p', { 'data-testid': 'paper-average-cost' }, account.shares ? `Average entry ${formatMoney(account.average_cost)} · ${symbol.value}` : 'No open position'),
        h('h3', 'Transactions'),
        h('div', { class: 'paper-transactions', 'data-testid': 'paper-transactions' },
          paperSession.value.transactions.length ? [...paperSession.value.transactions].reverse().map((fill) =>
            h('article', { class: `paper-transaction paper-${fill.side}` }, [
              h('strong', `${fill.side === 'buy' ? 'Buy' : 'Sell'} ${fill.quantity} ${fill.symbol} · ${formatMoney(fill.price)}`),
              h('small', `Price time ${fill.price_time} · filled ${new Date(fill.execution_time).toISOString().replace(/\.\d{3}Z$/, 'Z')}`),
            ])) : h('p', 'No transactions this session.')),
        h('p', { class: 'paper-assumptions' }, 'Immediate simulation at the latest available ticker price, rounded to cents. Cached prices can be stale. Whole shares, cash only, no shorting, fees or spread.'),
      ])

      const replayControls = mode.value === 'replay'
        ? h('section', { key: 'replay-controls', class: 'replay-controls', 'aria-label': 'Replay selection' }, [
            h('div', { class: 'replay-label' }, [
              h('strong', 'Replay'),
              h('span', 'Read only · live Yahoo feed disconnected'),
            ]),
            h('label', { class: 'timeframe-picker' }, [
              h('span', 'Saved symbol'),
              h('select', {
                'aria-label': 'Select saved symbol',
                disabled: replaySelectionLoading.value,
                value: symbol.value,
                onChange: (event) => applyReplaySelection(event.target.value),
              }, replaySelections.value.map((item) => h('option', { value: item.ticker }, item.ticker))),
            ]),
            h('label', { class: 'timeframe-picker' }, [
              h('span', 'Start UTC'),
              h('input', {
                'aria-label': 'Replay start UTC',
                type: 'datetime-local',
                step: '1',
                value: replayStart.value,
                onInput: (event) => { replayStart.value = event.target.value },
              }),
            ]),
            h('label', { class: 'timeframe-picker' }, [
              h('span', 'End UTC (exclusive)'),
              h('input', {
                'aria-label': 'Replay end UTC',
                type: 'datetime-local',
                step: '1',
                value: replayEnd.value,
                onInput: (event) => { replayEnd.value = event.target.value },
              }),
            ]),
            h('button', { class: 'replay-button', type: 'button', onClick: startReplay,
              disabled: replaySelectionLoading.value || !replayStart.value || !replayEnd.value }, 'Start Replay'),
          ])
        : null

      const decisionPanel = h('section', {
        class: 'decision-panel',
        'aria-labelledby': 'decision-title',
      }, [
        h('div', { class: 'decision-heading' }, [
          h('div', [
            h('p', { class: 'eyebrow' }, 'Advisory analysis only'),
            h('h2', { id: 'decision-title' }, 'Ask about chart'),
          ]),
          h('button', {
            class: 'replay-button',
            type: 'button',
            disabled: decisionLoading.value || chatLoading.value || !decisionReady.ready,
            onClick: askAboutChart,
            'data-testid': 'ask-about-chart',
          }, decisionLoading.value ? 'Analyzing…' : 'Ask about chart'),
        ]),
        h('div', { 'data-testid': 'decision-readiness', role: 'status' }, [
          h('p', decisionReady.ready ? decisionReady.message : `Analysis not run. ${decisionReady.message}`),
          !decisionReady.ready ? h('button', { type: 'button', class: 'secondary-button',
            onClick: () => { openWorkspace('indicators','setup');
              nextTick(() => document.querySelector('[aria-label="Indicator type"]')?.focus({preventScroll:true})) } }, 'Open indicator setup') : null,
        ]),
        h('p', 'Analyze up to 200 completed candles through the selected cutoff. The frozen preview shows exactly what the agents see. Analysis does not place an order.'),
        h('p', 'Advisory only. The first assessment creates a separate backend-owned Strategy paper account at $100,000. Its cash and holdings are sent to the model and saved with the evidence. Your private manual page account is excluded. No assessment places a trade.'),
        h('div', { class: 'strategy-account-summary', 'data-testid': 'strategy-account' }, [
          h('p', strategyAccount.value
            ? `${strategyAccount.value.name} · v${strategyAccount.value.version} · cash ${formatMoney(strategyAccount.value.cash)} · ${strategyAccount.value.shares} shares · no pending orders`
            : 'Strategy account will be created when you request an assessment.'),
          strategyAccount.value ? h('small', `Limits: ${strategyAccount.value.max_order_shares} shares per entry, ${strategyAccount.value.max_position_shares} shares per position. Automatic execution disabled.`) : null,
          h('label', ['Decision entry shares ', h('input', { type: 'number', min: '1', max: '1000000', step: '1',
            'aria-label': 'Decision share quantity', value: decisionQuantity.value,
            disabled: decisionLoading.value || chatLoading.value || Boolean(strategyConfig.value?.context === strategyContext()),
            onInput: (event) => { decisionQuantity.value = event.target.value } })]),
          h('small', strategyConfig.value?.context === strategyContext() ? 'Uses the applied SMA strategy quantity.' : 'Entry quantity is checked against full buying power and share limits.'),
          strategyAccount.value ? h('button', { type: 'button', class: 'secondary-button',
            disabled: strategyAccountBusy.value || decisionLoading.value || chatLoading.value,
            onClick: resetStrategyAccount, 'data-testid': 'reset-strategy-account' }, 'Reset strategy account') : null,
        ]),
        pendingDecision.value ? h('button', { type: 'button', disabled: decisionLoading.value,
          onClick: recoverDecision, 'data-testid': 'recover-decision' }, 'Recover last request') : null,
        decisionError.value
          ? h('p', { class: 'error', role: 'alert', 'data-testid': 'decision-error' }, decisionError.value)
          : null,
        decisionSnapshot.value && decisionImage.value
          ? h('div', { class: 'decision-capture' }, [
              h('img', {
                src: decisionImage.value,
                alt: `Captured ${decisionSnapshot.value.symbol} ${decisionSnapshot.value.interval} chart through ${decisionSnapshot.value.cutoff}`,
                'data-testid': 'decision-preview',
              }),
              h('dl', { class: 'decision-metadata' }, [
                detailItem('Snapshot', decisionSnapshot.value.snapshot_id, 'decision-snapshot-id'),
                detailItem('Symbol', decisionSnapshot.value.symbol, 'decision-symbol'),
                detailItem('Interval', decisionSnapshot.value.interval, 'decision-interval'),
                detailItem('Cutoff', decisionSnapshot.value.cutoff, 'decision-cutoff'),
                detailItem(
                  'Chart range',
                  `${decisionSnapshot.value.chart_range.start} – ${decisionSnapshot.value.chart_range.end}`,
                  'decision-range',
                ),
                detailItem(
                  'Python crossover',
                  decisionSnapshot.value.python_crossover.signal,
                  'decision-python-crossover',
                ),
              ]),
            ])
          : null,
        decisionResult.value
          ? h('div', { class: 'decision-response', 'data-testid': 'decision-response' }, [
              h('h3', `Decision ${decisionResult.value.decision_id}`),
              h('p', { 'data-testid': 'assessment-status' }, `Assessment: ${decisionResult.value.assessment_status ?? 'legacy'} · current context: ${decisionResult.value.current_validity?.valid ? 'valid' : (decisionResult.value.current_validity?.reasons ?? ['unknown']).join(', ')}`),
              h('p', { 'data-testid': 'decision-explanation' }, decisionResult.value.explanation?.summary ?? ''),
              h('ul', (decisionResult.value.explanation?.evidence ?? []).map((item) => h('li', item))),
              h('p', { 'data-testid': 'decision-execution' }, `Execution: ${decisionResult.value.execution?.status ?? 'not_submitted'} · ${(decisionResult.value.execution?.blocking_reasons ?? []).join(', ')}`),
              h('p', `Expires: ${decisionResult.value.snapshot.expires_at ?? 'legacy'} · source: ${decisionResult.value.snapshot.market_context?.source ?? 'Unknown'} · source time: ${decisionResult.value.snapshot.market_context?.latest_source_time ?? 'Unknown'} · account captured at: ${decisionResult.value.snapshot.strategy_account?.observed_at ?? 'Unknown'}`),
              h('p', 'Model confidence describes its choice, not the chance of a profitable trade. Stored last prices are not executable bid/ask quotes.'),
              h('details', [h('summary', 'Request evidence and checks'), h('pre', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' },
                JSON.stringify({ request_id: decisionResult.value.request_id, account: decisionResult.value.snapshot.strategy_account,
                  market: decisionResult.value.snapshot.market_context, audit: decisionResult.value.audit, checks: decisionResult.value.final_check }, null, 2))]),
              h('p', `Provider: ${decisionResult.value.provider} · model: ${decisionResult.value.model}`),
              h('h4', 'Analyst proposal'),
              !decisionResult.value.answers.some(answer => answer.choice != null)
                ? h('p', { 'data-testid': 'analyst-unavailable' }, decisionResult.value.analyst_status === 'not_run'
                  ? 'Analysis not run. Check the setup requirements or provider configuration.'
                  : `Model response unavailable. ${decisionResult.value.analyst_error ?? 'The provider returned no usable answers.'}`)
                : h('div', { class: 'decision-grid' }, decisionResult.value.questions.map((question) =>
                h('article', { class: 'decision-card' }, [
                  h('strong', question.name),
                  h('p', question.instructions),
                  h('small', `Choices: ${question.choices.map((choice) => choice.value).join(', ')}`),
                  h('span', { 'data-testid': `decision-answer-${question.name}` },
                    `Answer: ${decisionAnswers[question.name] ?? 'Not supplied'}`),
                  h('small', (() => {
                    const answer = decisionResult.value.answers.find((item) => item.name === question.name)
                    return typeof answer?.confidence === 'number' ? `Model confidence: ${(answer.confidence*100).toFixed(0)}%` : 'Model confidence not supplied.'
                  })()),
                ]),
              )),
              h('p', { class: 'decision-comparison', 'data-testid': 'decision-comparison' },
                `Visual crossover: ${decisionAnswers.crossover ?? 'Not assessed'} · Python crossover: ${decisionSnapshot.value.python_crossover.signal}`),
              h('h4', 'Independent reviewer'),
              h('p', `Reviewer model: ${decisionResult.value.reviewer_model ?? 'No valid response'}`),
              h('p', { 'data-testid': 'reviewer-verdict' },
                `Verdict: ${decisionResult.value.reviewer_answers?.find((answer) => answer.name === 'verdict')?.choice ?? (decisionResult.value.reviewer_error ? 'Unavailable' : 'Not run')}`),
              h('p', `Review choices: ${decisionResult.value.review_questions?.[0]?.choices.map((choice) => choice.value).join(', ') ?? 'Unavailable'}`),
              h('h4', 'Python final check'),
              h('p', { 'data-testid': 'decision-facts' },
                `Cash: $${decisionResult.value.final_check?.facts?.cash ?? 'unknown'} · One-share price: $${decisionResult.value.final_check?.facts?.price ?? 'unknown'} · Shares: ${decisionResult.value.final_check?.facts?.shares ?? 'unknown'} · Crossover: ${decisionResult.value.final_check?.facts?.python_crossover?.signal ?? 'unknown'}`),
              h('p', `Python account and strategy rules: ${decisionResult.value.final_check?.rules_passed ? 'passed' : 'failed'}`),
              h('p', {
                class: decisionResult.value.assessment_passed ? 'decision-eligible' : 'decision-ineligible',
                'data-testid': 'decision-eligibility',
              }, decisionResult.value.assessment_passed
                ? 'Analysis passed review. This assessment never places a trade.'
                : `Assessment did not pass review: ${decisionResult.value.eligibility_reasons.join(' ')}`),
              h('p', `Paper orders unchanged during analysis: ${decisionResult.value.paper_orders_unchanged ? 'yes' : 'no'}`),
            ])
          : null,
      ])

      const voicePanel = h('section', { class: 'voice-panel', 'aria-labelledby': 'voice-title' }, [
          h('h3', { id: 'voice-title' }, 'Talk about a saved decision'),
          h('label', [
            'Selected decision ',
            h('select', {
              'aria-label': 'Selected paper decision',
              value: voiceDecisionId.value,
              disabled: microphoneActive.value,
              onChange: (event) => { voiceDecisionId.value = event.target.value },
            }, [
              h('option', { value: '' }, 'Choose a decision'),
              ...savedDecisions.value.map((item) => h('option', { value: item.decision_id },
                `${item.symbol} ${item.cutoff_utc} · ${item.decision_id}`)),
            ]),
          ]),
          selectedVoiceDecision ? h('div', { 'data-testid': 'voice-decision-summary' }, [
            h('p', `${selectedVoiceDecision.symbol} ${selectedVoiceDecision.interval} · ${selectedVoiceDecision.cutoff_utc}`),
            h('p', `Analyst: ${selectedVoiceDecision.analyst.action ?? 'no proposal'} · reviewer: ${selectedVoiceDecision.reviewer.verdict ?? 'no verdict'}`),
            h('p', `Paper outcome: ${selectedVoiceDecision.paper_outcome.status}${selectedVoiceDecision.paper_outcome.reason ? ` · ${selectedVoiceDecision.paper_outcome.reason}` : ''}`),
            selectedVoiceDecision.paper_outcome.fill_id
              ? h('p', `Fill ${selectedVoiceDecision.paper_outcome.fill_id}: ${selectedVoiceDecision.paper_outcome.order_quantity} shares at $${selectedVoiceDecision.paper_outcome.fill_price} · cash $${selectedVoiceDecision.paper_outcome.cash_after_fill} · shares ${selectedVoiceDecision.paper_outcome.shares_after_fill}`)
              : h('p', 'No recorded fill for this decision.'),
          ]) : h('p', 'No saved decision selected.'),
          h('div', { class: 'paper-actions' }, [
            h('button', { type: 'button', disabled: !voiceDecisionId.value || !['Idle', 'Ended', 'Failed', 'Disconnected'].includes(voiceStatus.value),
              onClick: startVoice, 'data-testid': 'start-voice' }, 'Start voice'),
            h('button', { type: 'button', disabled: ['Idle', 'Ended', 'Failed', 'Disconnected', 'Ending…'].includes(voiceStatus.value),
              onClick: endVoice, 'data-testid': 'end-voice' }, 'End voice'),
          ]),
          h('p', { 'data-testid': 'voice-status', 'aria-live': 'polite' },
            `Voice: ${voiceStatus.value} · microphone ${microphoneActive.value ? 'active' : 'off'}`),
          voiceError.value ? h('p', { class: 'error', role: 'alert' }, voiceError.value) : null,
          voiceInputTranscript.value ? h('p', { 'data-testid': 'voice-question' }, `You said: ${voiceInputTranscript.value}`) : null,
          voiceOutputTranscript.value ? h('p', { 'data-testid': 'voice-answer' }, `Voice answer: ${voiceOutputTranscript.value}`) : null,
          h('audio', { ref: voiceAudio, controls: true, autoplay: true, 'aria-label': 'Voice answer' }),
        ])

      const chatPanel = h('section', {
        class: 'chat-panel',
        'aria-labelledby': 'chat-title',
      }, [
        h('div', { class: 'chat-heading' }, [
          h('div', [
            h('p', { class: 'eyebrow' }, 'Backend SDK agent'),
            h('h2', { id: 'chat-title' }, 'Decision assistant'),
          ]),
          h('span', { class: chatLoading.value ? 'state-badge state-on' : 'state-badge' },
            chatLoading.value ? 'Working' : 'Ready'),
          h('button', { type: 'button', class: 'secondary-button', onClick: newChat,
            'data-testid': 'new-chat' }, 'New chat'),
        ]),
        h('p', { class: 'chat-advisory' },
          'Every message captures the selected completed chart. Responses are advisory only and cannot place trades.'),
        h('div', { class: 'chat-messages', 'aria-live': 'polite', 'data-testid': 'chat-messages' },
          chatMessages.value.map((message) => h('article', {
            class: `chat-message chat-message-${message.role}`,
            'data-testid': `chat-${message.role}-message`,
          }, [
            h('strong', message.role === 'user' ? 'You' : 'Assistant'),
            h('p', message.text),
            message.context ? h('p', {
              class: 'chat-context',
              'data-testid': 'chat-assessment-meta',
            }, [
              `Ticker ${message.context.ticker} · ${message.context.dataMode} · chart time ${message.context.chartTime}`,
              message.assessment?.choice ? ` · choice ${message.assessment.choice}` : '',
              typeof message.assessment?.probability === 'number'
                ? ` · probability ${(message.assessment.probability * 100).toFixed(0)}%` : '',
            ]) : null,
            ...(message.tools ?? []).map((tool, index) => h('details', {
              class: 'chat-tool-record',
              'data-testid': 'chat-tool-record',
            }, [
              h('summary', `Tool ${index + 1}: ${tool.name}`),
              h('p', [h('strong', 'Arguments'), h('code', JSON.stringify(tool.arguments ?? {}))]),
              h('p', [h('strong', 'Returned result'), h('code', JSON.stringify(tool.result ?? null, null, 2))]),
            ])),
          ]))),
        chatError.value
          ? h('p', { class: 'error', role: 'alert', 'data-testid': 'chat-error' }, chatError.value)
          : null,
        h('form', { class: 'chat-form', onSubmit: sendChat }, [
          h('label', [
            h('span', 'Message'),
            h('textarea', {
              'aria-label': 'Chat message',
              maxlength: '2000',
              rows: '3',
              placeholder: 'Explain the wait rule, or assess this chart…',
              value: chatInput.value,
              disabled: chatLoading.value || decisionLoading.value,
              onInput: (event) => { chatInput.value = event.target.value },
              onKeydown: (event) => {
                if (event.key === 'Enter' && !event.shiftKey) sendChat(event)
              },
            }),
          ]),
          h('button', {
            class: 'replay-button',
            type: 'submit',
            disabled: chatLoading.value || decisionLoading.value || chartContextLoading.value || !selected || !chatInput.value.trim(),
            'data-testid': 'chat-send',
          }, chatLoading.value ? 'Capturing and asking…' : 'Send'),
        ]),
        voicePanel,
      ])

      const watchlistPanel = h('section', { class: 'watchlist-panel', 'aria-label': 'Watchlist symbols' }, [
        h('p', { class: 'sidebar-note' }, 'Symbols available from this local workspace.'),
        h('p', { class: 'watchlist-group' }, 'LIVE / HISTORY'),
        h('button', { type: 'button', class: `watchlist-row ${mode.value === 'live' ? 'is-selected' : ''}`,
          'data-testid': 'watchlist-AAPL',
          onClick: () => loadDashboard(timeframe.value) }, [
          h('span', { class: 'symbol-mark' }, 'A'),
          h('span', { class: 'watchlist-name' }, [h('strong', 'AAPL'), h('small', 'Apple · local history')]),
          h('span', { class: 'watchlist-value' }, selected && mode.value === 'live' ? String(selected.close) : 'Open'),
        ]),
        h('p', { class: 'watchlist-group' }, 'RECORDED SESSIONS'),
        replaySelections.value.length
          ? replaySelections.value.map((item) => h('button', {
              type: 'button',
              class: `watchlist-row ${mode.value === 'replay' && symbol.value === item.ticker ? 'is-selected' : ''}`,
              onClick: () => loadReplaySelections(item.ticker),
            }, [
              h('span', { class: 'symbol-mark recorded-mark' }, 'R'),
              h('span', { class: 'watchlist-name' }, [h('strong', item.ticker), h('small', 'Saved replay')]),
              h('span', { class: 'watchlist-value' }, `${item.observations} rows`),
            ]))
          : h('p', { class: 'sidebar-note' }, watchlistError.value || 'No recorded symbols yet.'),
      ])

      const workspaceTabs = (menu, tabs, selectedTab) => h('div', { class: 'workspace-tabs', role: 'tablist', 'aria-label': menu === 'indicators' ? 'Indicator tools' : 'Market details tools',
        onKeydown: event => {
          if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
          event.preventDefault()
          const index = tabs.findIndex(([id]) => id === selectedTab)
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1 : (index+(event.key === 'ArrowRight' ? 1 : -1)+tabs.length)%tabs.length
          openWorkspace(menu,tabs[next][0])
          nextTick(() => document.getElementById(`workspace-tab-${menu}-${tabs[next][0]}`)?.focus())
        } }, tabs.map(([id,label]) => h('button', { type:'button', role:'tab', id:`workspace-tab-${menu}-${id}`,
          'data-testid':`workspace-tab-${menu}-${id}`, 'aria-selected':selectedTab === id, 'aria-controls':`workspace-view-${menu}-${id}`,
          tabindex:selectedTab === id ? 0 : -1, onClick:() => openWorkspace(menu,id) },label)))
      const workspaceView = (menu,tab,selectedTab,content,testId = null,extraClass = '') => h('section', {
        id:`workspace-view-${menu}-${tab}`, role:'tabpanel', 'aria-labelledby':`workspace-tab-${menu}-${tab}`,
        hidden:selectedTab !== tab, class:`workspace-view ${extraClass}`, 'data-workspace-menu':menu, 'data-workspace-tab':tab,
        ...(testId ? {'data-testid':testId} : {}),
      }, [content])

      const inspectorPanel = h('section', { class: 'inspector', 'aria-labelledby': 'inspector-title' }, [
              h('div', { class: 'inspector-heading' }, [
                h('div', [h('p', { class: 'eyebrow' }, 'CROSSHAIR DETAILS'), h('h2', { id: 'inspector-title' }, 'Inspect a candle')]),
                h('label', { class: 'minute-picker' }, [
                  h('span', 'UTC candle'),
                  h('select', {
                    'aria-label': 'Inspect candle by UTC timestamp',
                    value: selected?.timestamp ?? '',
                    onChange: (event) => selectCandle(event.target.value),
                  }, candles.value.map((candle) => h('option', { value: candle.timestamp }, candle.timestamp))),
                ]),
              ]),
              selected
                ? h('div', [
                    h('dl', { class: 'detail-grid', 'data-testid': 'candle-details' }, [
                      detailItem('Date', displayTime.date, 'detail-date'),
                      detailItem('Time', displayTime.time, 'detail-time'),
                      detailItem('Open', selected.open, 'detail-open'),
                      detailItem('High', selected.high, 'detail-high'),
                      detailItem('Low', selected.low, 'detail-low'),
                      detailItem('Close', selected.close, 'detail-close'),
                      detailItem('Volume', selected.volume === null ? 'Unknown' : `${selected.volume} shares`, 'detail-volume'),
                    ]),
                  ])
                : h('p', mode.value === 'replay' ? 'Start Replay to inspect its recorded candles.' : 'Move the crosshair over a candle or choose a timestamp.'),
            ])

      const feedPanel = h('div', [
h('section', { class: 'feed-panel', 'aria-label': 'Feed status' }, [
              feedItem('Mode', mode.value === 'replay' ? 'Replay · read only' : 'Live', 'feed-mode'),
              feedItem('Symbol', symbol.value, 'feed-symbol'),
              feedItem('Interval', timeframe.value, 'feed-interval'),
              mode.value==='live' && historyPolicy.value ? feedItem('History range',historyPolicy.value.label,'history-range') : null,
              feedItem('Market session', marketState.value?.label ?? 'Fixture / replay', 'market-status'),
              feedItem('Chart data', mode.value === 'replay' ? 'Recorded replay' : historyKind.value === 'recorded' ? 'Recorded market data' : 'TEST DATA'),
              feedItem('Source', source.value, 'feed-source'),
              feedItem(mode.value === 'replay' ? 'Replay observation' : 'Source age', mode.value === 'replay' ? replayTime : formatAge(sourceAgeSeconds.value), 'feed-age'),
              feedItem('Upstream feed', feedStatus.value, 'feed-status'),
              feedItem('FastAPI socket', backendSocketStatus.value, 'socket-status'),
              feedItem('Candle', candleState, 'candle-state'),
              mode.value === 'replay' ? feedItem('Replay progress', replayProgress.value, 'replay-progress') : null,
              mode.value === 'replay' ? feedItem('Stored observations', replayStoredCount.value ?? 'Unknown', 'replay-count') : null,
            ].filter(Boolean)),
            mode.value === 'replay' && replayReceiptTime.value
              ? h('p', { class: 'receipt-time', 'data-testid': 'replay-receipt-time' }, `Original backend receipt time: ${replayReceiptTime.value}`)
              : null,
h('footer', { class: 'attribution' }, [
              h('p', 'TradingView Lightweight Charts™ Copyright (с) 2025 TradingView, Inc.'),
              h('a', { href: 'https://www.tradingview.com/', target: '_blank', rel: 'noreferrer' }, 'Visit TradingView'),
              h('a', { href: 'https://tradingview.github.io/lightweight-charts/docs', target: '_blank', rel: 'noreferrer' }, 'Lightweight Charts documentation'),
            ])
      ])

      return h('main', { class: 'market-shell', onKeydown: event => { if (event.key === 'Escape' && activeWorkspace.value) { event.preventDefault(); closeWorkspace() } } }, [
        h('header', { class: 'market-header' }, [
          h('div', { class: 'brand-lockup' }, [
            h('img', { class: 'brand-mark', src: brandLogo, alt: '', width: 38, height: 38 }),
            h('span', { class: 'brand-name' }, "Plunderer's Port"),
          ]),
          h('div', { class: 'header-controls' }, [
            h('div', { class: 'toolbar-symbol' }, [
              h('strong', symbol.value),
              h('span', mode.value === 'replay' ? 'Recorded session' : 'Market chart'),
            ]),
            h('label', { class: 'timeframe-picker' }, [
              h('span', 'Interval'),
              h('select', {
                'aria-label': 'Select chart timeframe',
                value: timeframe.value,
                onChange: (event) => changeTimeframe(event.target.value),
              }, TIMEFRAMES.map(([value, label]) => h('option', { value }, label))),
            ]),
            h('button', { class: 'toolbar-button', type: 'button', onClick: () => loadDashboard(timeframe.value) }, 'Latest · UTC'),
            mode.value==='live'
              ? h('button',{class:'toolbar-button',type:'button',onClick:loadEarliestHistory,
                  disabled:!historyEarliest.value,'data-testid':timeframe.value==='1d' ? 'earliest-daily' : 'earliest-history',
                  title:historyEarliest.value ? `Earliest saved record in this chart range: ${historyEarliest.value}` : 'History is loading or unavailable'},
                  historyEarliest.value ? `Earliest · ${historyEarliest.value.slice(0,10)}` : historyKind.value==='test' ? 'Earliest · fixture range' : historyFetch.value?.status==='unavailable' ? 'Earliest · unavailable' : 'Earliest · loading') : null,
            h('label', { class: 'timeframe-picker mode-picker' }, [
              h('span', 'Workspace'),
              h('select', {
                'aria-label': 'Select dashboard mode',
                value: mode.value,
                onChange: (event) => event.target.value === 'replay' ? loadReplaySelections() : loadDashboard(timeframe.value),
              }, [h('option', { value: 'live' }, 'Live'), h('option', { value: 'replay' }, 'Replay')]),
            ]),
          ]),
          h('p', { class: 'status-chip', 'aria-live': 'polite' }, status.value),
        ]),
        h('nav', { class:'workspace-toolbar', 'aria-label':'Workspace menus', 'data-testid':'workspace-toolbar' },
          WORKSPACE_MENUS.map(menu => h('button', { type:'button', id:`workspace-trigger-${menu.id}`,
            class:`workspace-menu-button${activeWorkspace.value === menu.id ? ' is-active' : ''}`,
            'data-testid':`workspace-menu-${menu.id}`, 'aria-controls':'workspace-panel',
            'aria-expanded':activeWorkspace.value === menu.id, title:menu.label,
            onClick:() => openWorkspace(activeWorkspace.value === menu.id ? null : menu.id),
          }, [workspaceIcon(menu.icon),h('span',menu.label),
            menu.id === 'chat' && microphoneActive.value ? h('span',{class:'workspace-recording',role:'status','aria-label':'Microphone active'},'●') : null]))),
        h('div', { class: `workspace-grid${activeWorkspace.value ? ' has-workspace-panel' : ''}` }, [
          h('div', { key: 'workspace-main', class: 'workspace-main' }, [
            h('div', { class: 'instrument-strip' }, [
              h('div', [
                h('p', { class: 'eyebrow' }, mode.value === 'replay'
                  ? 'RECORDED MARKET SESSION'
                  : liveCandleSource.value
                    ? `${liveCandleSource.value.toUpperCase()} OBSERVATIONS`
                    : historyKind.value === 'recorded' ? 'RECORDED MARKET OBSERVATIONS' : 'LABELED TEST FIXTURE'),
                h('h1', `${symbol.value} ${mode.value === 'replay' ? 'Replay' : 'Chart'}`),
              ]),
              h('span', { class: completion.value?.interval_ended ? 'state-badge' : 'state-badge state-on' }, candleState),
            ]),
            replayControls,
            mode.value === 'live' && candles.value.length
              ? h('p', { class: 'sample-notice', 'data-testid': 'history-freshness', role: 'status' },
                  liveCandleSource.value
                    ? `Latest candle: ${latestCandleLabel}. Completed minutes reconcile with Yahoo reported OHLCV; provisional volume may be unknown.`
                    : `Yahoo recorded history: latest candle ${latestCandleLabel}. ${marketState.value?.label ?? 'Waiting for feed'}.`)
              : null,
            mode.value === 'live' && marketState.value
              ? h('p', { class: 'market-session-notice', 'data-testid': 'market-session' },
                  `${marketState.value.label} · Regular session · Next open ${marketState.value.next_open}. Prices retain their source timestamps.`) : null,
            historyFetch.value?.message
              ? h('p', { class: 'error', role: 'status', 'data-testid': 'history-fetch-error' }, historyFetch.value.message) : null,
            historyMessage.value && candles.value.length
              ? h('p',{class:'sample-notice',role:'status'},historyMessage.value) : null,
            mode.value === 'live' && !candles.value.length
              ? h('p', { class: 'sample-notice', role: 'status' }, historyLoading.value
                  ? 'Loading recent trading-session history. Market-closed hours do not prevent historical candles from loading.'
                  : historyMessage.value || 'Recent history is unavailable. Retrying the backend; the market does not need to be open.') : null,
            feedDetail.value ? h('p', { class: 'feed-detail', 'data-testid': 'feed-detail' }, feedDetail.value) : null,
            error.value ? h('p', { class: 'error', role: 'alert' }, error.value) : null,
            h('section', { key: 'chart-panel', class: 'chart-panel', 'aria-label': mode.value === 'replay' ? 'Replay chart' : 'Market chart' }, [
              mode.value === 'replay' ? h('div', { key: 'replay-banner', class: 'chart-mode-banner' }, 'Replay · recorded observations') : null,
              h('div', { class: 'chart-view-controls', 'aria-label': 'Chart view controls' }, [
                h('button', { type: 'button', 'data-testid': 'fit-chart', disabled: !candles.value.length || decisionLoading.value || chatLoading.value, onClick: () => chartAdapter?.fitContent(),
                  title: 'Show all loaded candles and fit their prices' }, 'Fit chart'),
                h('button', { type: 'button', 'data-testid': 'auto-price', disabled: !candles.value.length || decisionLoading.value || chatLoading.value, onClick: () => chartAdapter?.resetPriceScale(),
                  title: 'Restore automatic price fitting without changing the time view' }, 'Auto price'),
                h('span', 'Scroll to zoom · Shift+scroll to pan · Drag price axis to scale'),
              ]),
              h('div', { key: 'market-chart-canvas', ref: chartContainer, class: 'chart-container', 'data-testid': 'market-chart',
                title: 'Scroll or pinch to zoom. Shift+scroll pans. Prices fit visible candles automatically; drag the price axis for manual scaling. Fit chart restores an overview.' }),
            ]),

          ]),
          h('aside', { ref: workspacePanel, id: 'workspace-panel', class: 'workspace-sidebar workspace-panel',
            hidden: !activeWorkspace.value, 'data-testid': 'workspace-panel',
            'aria-labelledby': 'workspace-panel-title' }, [
            h('div', { class: 'workspace-panel-header' }, [
              h('div', [h('h2', { id: 'workspace-panel-title' }, WORKSPACE_MENUS.find(menu => menu.id === activeWorkspace.value)?.label ?? 'Workspace'),
                h('p', `${symbol.value} · ${timeframe.value} · ${mode.value === 'replay' ? 'Replay' : 'Live / history'}`)]),
              h('button', { type: 'button', class: 'workspace-close', 'aria-label': 'Close workspace panel',
                'data-testid': 'workspace-close', onClick: closeWorkspace }, '×'),
            ]),
            h('section', { hidden: activeWorkspace.value !== 'watchlist', 'data-workspace-menu': 'watchlist' }, [watchlistPanel]),
            h('section', { hidden: activeWorkspace.value !== 'indicators', 'data-workspace-menu': 'indicators' }, [
              workspaceTabs('indicators', INDICATOR_TABS, indicatorTab.value),
              workspaceView('indicators','setup',indicatorTab.value,indicatorPanel,'indicator-dock','indicator-dock'),
              workspaceView('indicators','strategy',indicatorTab.value,strategyPanel),
              workspaceView('indicators','decisions',indicatorTab.value,decisionPanel),
              workspaceView('indicators','backtesting',indicatorTab.value,
                h(BacktestPanel, { key: 'backtest-workspace', embedded: true,
                  active: activeWorkspace.value === 'indicators' && indicatorTab.value === 'backtesting', chartContext: {
                  symbol: symbol.value, timeframe: timeframe.value,
                  start: candles.value[0]?.timestamp,
                  end: candles.value.length ? new Date(Math.min(Date.now(),
                    Date.parse(candles.value.at(-1).timestamp) + ({ '1m':60,'5m':300,'15m':900,'1h':3600,'1d':86400 }[timeframe.value]*1000))).toISOString() : null,
                  fast: preview.fastWindow, slow: preview.slowWindow, quantity: preview.quantity,
                } })),
            ]),
            h('section', { hidden: activeWorkspace.value !== 'paper', 'data-workspace-menu': 'paper' }, [paperPanel]),
            h('section', { hidden: activeWorkspace.value !== 'details', 'data-workspace-menu': 'details' }, [
              workspaceTabs('details', DETAIL_TABS, detailTab.value),
              workspaceView('details','candle',detailTab.value,inspectorPanel,'candle-inspector-dock'),
              workspaceView('details','feed',detailTab.value,feedPanel),
            ]),
            h('section', { hidden: activeWorkspace.value !== 'chat', 'data-workspace-menu': 'chat' }, [chatPanel]),
          ]),

        ]),
      ])
    }
  },
}).mount('#app')
