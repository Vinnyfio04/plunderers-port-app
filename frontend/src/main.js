import { computed, createApp, h, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { evaluateSmaStrategy, updateStrategyOverlay } from './smaStrategy.js'
import { createCandleChart } from './chartAdapter.js'
import { createHistoryCache, INITIAL_HISTORY_BARS } from './historyCache.js'
import BacktestPanel from './BacktestPanel.js'
import FeatureHelp from './FeatureHelp.js'
import { plainChatText } from './chatText.js'
import { newPaperSession, selectedAccount } from './paperSession.js'
import { decisionReadiness, decisionErrorMessage, selectAnalysisCandle } from './decisionReadiness.js'
import { WORKSPACE_MENUS, INDICATOR_TABS, PAPER_TABS, DETAIL_TABS, workspaceIcon } from './workspaceNavigation.js'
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
const SMA_WINDOWS = Array.from({ length: 20 }, (_, index) => (index + 1) * 10)
const CHAT_SUGGESTIONS = [
  ['SMA crossover rules', 'Explain the SMA crossover rules.'],
  ['Source age and feed status', 'What is the source age and feed status?'],
  ['Strategy balance and bot activity', 'What is the current Strategy balance and recent bot activity?'],
  ['Why did the bot skip?', 'Why did the latest bot action get skipped?'],
  ['Assess this chart', 'Assess the chart currently on screen.'],
  ['Compare chart assessments', 'Assess this chart and compare it with the previous assessment.'],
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

const botReason = reason => ({ upstream_not_live: 'The upstream feed is not live.', market_not_open: 'The market is closed.',
  verified_quote_unavailable: 'No current quote matches a recorded source receipt.', source_time_stale_or_future: 'The source price is stale or future-dated.',
  receipt_time_stale_or_future: 'The source receipt is stale or future-dated.', assessment_not_approved: 'The assessment did not pass all checks.',
  bot_stopped_or_expired: 'The bot stopped or its session expired.', strategy_account_changed: 'The Strategy account changed during assessment.',
  assessment_expired: 'The assessment expired.', market_or_indicator_evidence_changed: 'The candle or indicator evidence changed.',
  historical_or_replay_cutoff: 'This is no longer the latest completed Live candle.', constructed_feed: 'Constructed data cannot authorize this fill.',
  quote_session_mismatch: 'The quote belongs to another trading day.' }[reason] ?? reason)

createApp({
  setup() {
    const chartContainer = ref(null)
    const activeWorkspace = ref(null)
    const indicatorTab = ref('setup')
    const paperTab = ref('manual')
    const detailTab = ref('candle')
    const workspacePanel = ref(null)
    let chatLayoutFrame = null
    const fitChatPanel = () => {
      if (chatLayoutFrame !== null) return
      chatLayoutFrame = requestAnimationFrame(() => {
        chatLayoutFrame = null
        if (activeWorkspace.value !== 'chat' || !workspacePanel.value) return
        const top = Math.max(12, workspacePanel.value.getBoundingClientRect().top)
        workspacePanel.value.style.setProperty('--chat-panel-height', `${Math.max(440, window.innerHeight - top - 12)}px`)
      })
    }
    watch(activeWorkspace, () => nextTick(fitChatPanel))
    let workspaceLayoutGeneration = 0
    const openWorkspace = (menu, tab = null) => {
      const restore = Boolean(activeWorkspace.value) !== Boolean(menu) ? chartAdapter?.preserveView() : null
      const generation = ++workspaceLayoutGeneration
      activeWorkspace.value = menu
      if (menu === 'indicators' && tab) indicatorTab.value = tab
      if (menu === 'paper' && tab) paperTab.value = tab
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
    const indicators = ref([])
    const indicatorError = ref('')
    const indicatorNotice = ref('')
    const indicatorPending = ref(new Set())
    const indicatorLoadedContext = ref(null)
    let indicatorQueue = Promise.resolve()
    const chartContextLoading = ref(true)
    const strategyDraft = ref({ fastId: '', slowId: '', quantity: '1' })
    const strategyConfig = ref(null)
    const strategyError = ref('')
    const strategySignals = ref(null)
    const strategyOverlay = ref({ key: null, markers: [] })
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
    const botStatus = ref({ running: false, cycles: [] })
    const botToken = ref(null)
    const botBusy = ref(false)
    const botNotice = ref('')
    let botCutoff = null
    let botPollBusy = false
    let botGeneration = 0
    const botRequest = async (path, payload = {}) => {
      const response = await fetch(`/api/strategy-bot${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(path === '/cycles' ? 75000 : 15000) })
      const result = await response.json()
      if (!response.ok) throw new Error(decisionErrorMessage(result, 'Paper bot request failed.'))
      return result
    }
    const refreshBot = async () => {
      const generation = botGeneration
      const response = await fetch('/api/strategy-bot', { signal: AbortSignal.timeout(10000) })
      if (!response.ok) throw new Error('Paper bot status unavailable.')
      const status = await response.json()
      if (generation !== botGeneration) return
      botStatus.value = status
      if (!status.running && botToken.value) {
        botGeneration += 1
        botToken.value = null
        botNotice.value = 'Stopped. The session ended; Start explicitly again.'
      }
    }
    const stopBot = async () => {
      botGeneration += 1
      botToken.value = null
      botNotice.value = 'Pending assessments cannot fill.'
      try { await botRequest('/stop'); botGeneration += 1; await refreshBot() }
      catch (failure) { botNotice.value = `${failure.message} The session expires if its heartbeat stops.` }
    }
    const leaveBotPage = () => {
      if (botToken.value) {
        botGeneration += 1
        botToken.value = null
        fetch('/api/strategy-bot/stop', { method: 'POST', keepalive: true }).catch(() => {})
      }
    }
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
    const chatMessages = ref([])
    const chatError = ref('')
    const chatLoading = ref(false)
    const chatTranscript = ref(null)
    const chatSuggestions = ref(null)
    const chatSuggestionsOpen = ref(false)
    const voicePanelOpen = ref(false)
    const dismissChatSuggestions = event => {
      if (!chatSuggestions.value?.contains(event.target)) chatSuggestionsOpen.value = false
    }
    watch(activeWorkspace, () => { chatSuggestionsOpen.value = false })
    watch(() => chatMessages.value.length, () => nextTick(() => {
      if (chatTranscript.value) chatTranscript.value.scrollTop = chatTranscript.value.scrollHeight
    }))
    const savedDecisions = ref([])
    const voiceDecisionId = ref('')
    const voiceStatus = ref('Idle')
    const voiceError = ref('')
    const microphoneActive = ref(false)
    const voiceInputTranscript = ref('')
    const voiceOutputTranscript = ref('')
    const voicePlayback = ref('No audio received')
    const voiceContextTime = ref('')
    const voiceCaptionSegments = ref([])
    const voiceAudio = ref(null)
    let voicePeer = null
    let voiceEvents = null
    let voiceMicrophone = null
    let voiceAbort = null
    let voiceCloseTimer = null
    let voiceReadyTimer = null
    let voiceGeneration = 0
    let voiceSessionTimer = null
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
    watch([strategyPreview, strategySignals, strategyConfig, mode, symbol, timeframe], () => {
      strategyOverlay.value = updateStrategyOverlay(strategyOverlay.value, {
        context: strategyContext(), config: strategyConfig.value,
        preview: strategyPreview.value, signals: strategySignals.value,
      })
      chartAdapter?.setStrategyMarkers(strategyOverlay.value.markers)
    }, { flush: 'post' })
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

    const analysisCandle = computed(() => selectAnalysisCandle({
      selected: selectedCandle.value, candles: candles.value, status: candleStatusByTime.value,
    }))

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

    const askAboutChart = () => analyzeCandle(analysisCandle.value)

    const latestBotCandle = () => candles.value.filter(candle => {
      const flags = candleStatusByTime.value[candle.timestamp]
      return flags?.interval_ended && flags?.coverage_complete
    }).at(-1)
    const startBot = async () => {
      botGeneration += 1
      botBusy.value = true
      try {
        if (mode.value !== 'live' || strategyConfig.value?.context !== strategyContext()) {
          throw new Error('Apply a fast/slow SMA strategy on the current Live chart before starting.')
        }
        const { snapshot } = await captureChartContext(latestBotCandle())
        const started = await botRequest('/start', { snapshot_id: snapshot.snapshot_id })
        botGeneration += 1
        botToken.value = started.session_id
        botCutoff = snapshot.cutoff
        botStatus.value = { ...started, cycles: botStatus.value.cycles }
        botNotice.value = 'Waiting for the next completed candle.'
      } catch (failure) { botNotice.value = failure.message }
      finally { botBusy.value = false }
    }
    const runBotCycle = async () => {
      const token = botToken.value
      if (!token || botBusy.value || decisionLoading.value || chatLoading.value || chartContextLoading.value) return
      const latest = latestBotCandle()
      if (!latest || latest.timestamp === botCutoff) return
      if (backendSocketStatus.value !== 'connected') return
      botCutoff = latest.timestamp
      botBusy.value = true
      try {
        const capture = await captureChartContext(latest)
        if (botToken.value !== token) return
        const result = await botRequest('/cycles', { session_id: token, snapshot_id: capture.snapshot.snapshot_id,
          symbol: capture.frozenSymbol, timeframe: capture.frozenInterval, cutoff: capture.frozenCutoff,
          image_data_url: capture.imageDataUrl })
        botNotice.value = `${result.execution.status}: ${result.execution.action ?? 'no action'} · ${result.execution.blocking_reasons.join(', ') || 'Strategy checks complete.'}`
        await refreshStrategyAccount()
        await refreshBot()
        loadSavedDecisions().catch(() => {})
      } catch (failure) {
        botNotice.value = `${failure.message} This cutoff is not automatically retried; check saved cycle status.`
        refreshBot().catch(() => {})
      } finally {
        botBusy.value = false
        // Coalesce arrivals while busy into the newest candle, without a backlog.
        if (botToken.value && latestBotCandle()?.timestamp !== botCutoff) queueMicrotask(runBotCycle)
      }
    }
    watch([candles, candleStatusByTime], () => { runBotCycle() })
    watch([symbol, timeframe, mode, strategyConfig, indicators], () => {
      const settings = botStatus.value.settings
      if (!botToken.value || !settings) return
      const config = strategyConfig.value
      if (mode.value !== 'live' || symbol.value !== settings.symbol || timeframe.value !== settings.timeframe || !config ||
          String(config.fastId) !== String(settings.fast_id) || String(config.slowId) !== String(settings.slow_id) ||
          Number(config.quantity) !== settings.quantity ||
          !indicators.value.some(i => i.indicator_id === settings.fast_id) || !indicators.value.some(i => i.indicator_id === settings.slow_id)) stopBot()
    })
    watch(backendSocketStatus, (next, previous) => {
      if (botToken.value && next === 'connected' && previous !== 'connected') {
        botCutoff = latestBotCandle()?.timestamp ?? botCutoff
        botNotice.value = 'Reconnected. Waiting for a new completed candle; missed cutoffs are skipped.'
      }
    })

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
      chatSuggestionsOpen.value = false
      chatGeneration += 1
      chatConversationId.value = crypto.randomUUID()
      chatMessages.value = []
      chatInput.value = ''
      chatError.value = ''
      chatLoading.value = false
    }

    const sendChat = async (event) => {
      event?.preventDefault()
      const message = chatInput.value.trim()
      if (!message || chatLoading.value || decisionLoading.value) return
      chatSuggestionsOpen.value = false
      chatError.value = ''
      chatInput.value = ''
      const generation = ++chatGeneration
      const conversationId = chatConversationId.value
      const dataMode = mode.value
      const selection = { symbol: symbol.value, timeframe: timeframe.value, data_mode: dataMode }
      const contextGeneration = requestGeneration
      const userId = `chat-user-${Date.now()}-${generation}`
      chatMessages.value = [...chatMessages.value, { id: userId, role: 'user', text: message, tools: [] }]
      chatLoading.value = true
      try {
        const target = analysisCandle.value
        const usingCompletedCandle = target && target.timestamp !== selectedCandle.value?.timestamp
        const canCapture = !chartContextLoading.value && target && candleStatusByTime.value[target.timestamp]?.interval_ended
        const capture = canCapture ? await captureChartContext(target, 'chat_context') : null
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(90000),
          body: JSON.stringify({
            message,
            conversation_id: conversationId,
            selection,
            chart: capture ? {
              data_mode: dataMode,
              snapshot_id: capture.snapshot.snapshot_id,
              symbol: capture.frozenSymbol,
              timeframe: capture.frozenInterval,
              cutoff: capture.frozenCutoff,
              image_data_url: capture.imageDataUrl,
            } : null,
          }),
        })
        const payload = await response.json()
        if (generation !== chatGeneration || conversationId !== chatConversationId.value) return
        if (!response.ok) throw new Error(payload.detail || 'The assistant could not answer.')
        const currentCandles = new Map(candles.value.map((candle) => [candle.timestamp, candle]))
        const sameCandles = !capture || capture.snapshot.candles.every((frozen) => {
          const current = currentCandles.get(frozen.timestamp)
          return current && ['open', 'high', 'low', 'close', 'volume'].every((key) => current[key] === frozen[key])
        })
        if (generation !== chatGeneration || contextGeneration !== requestGeneration
            || symbol.value !== selection.symbol || timeframe.value !== selection.timeframe
            || mode.value !== dataMode || payload.conversation_id !== conversationId
            || (capture && (analysisCandle.value?.timestamp !== capture.frozenCutoff || !sameCandles
            || capture.indicatorVersion !== indicatorMutationVersion))) {
          chatError.value = 'A delayed assistant response was discarded because the visible chart changed.'
          return
        }
        const assessment = payload.assessment
        const matchingAssessment = capture && assessment?.status === 'ok'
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
            ticker: selection.symbol,
            dataMode,
            chartTime: capture?.frozenCutoff ?? 'No completed chart captured',
            usingCompletedCandle: Boolean(capture && usingCompletedCandle),
            snapshotId: capture?.snapshot.snapshot_id ?? null,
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
      if (voiceSessionTimer !== null) window.clearTimeout(voiceSessionTimer)
      voiceSessionTimer = null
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
      voicePlayback.value = 'Audio stopped'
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
      releaseVoice()
      const generation = voiceGeneration
      voiceError.value = ''
      voiceInputTranscript.value = ''
      voiceOutputTranscript.value = ''
      voiceCaptionSegments.value = []
      voicePlayback.value = 'No audio received'
      voiceContextTime.value = ''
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
          voicePlayback.value = 'Audio received'
          voiceAudio.value.play().catch(() => {
            if (generation !== voiceGeneration) return
            voicePlayback.value = 'Press play on the audio control'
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
            voiceSessionTimer = window.setTimeout(endVoice, 5 * 60 * 1000)
          }
          if (message.type === 'session.input_transcript.delta' && typeof message.delta === 'string') {
            voiceInputTranscript.value = (voiceInputTranscript.value + message.delta).slice(-12000)
          }
          if (message.type === 'session.output_transcript.delta' && typeof message.delta === 'string') {
            voiceOutputTranscript.value = (voiceOutputTranscript.value + message.delta).slice(-12000)
          }
          if (['session.input_transcript.delta','session.output_transcript.delta'].includes(message.type)) {
            voiceCaptionSegments.value = [...voiceCaptionSegments.value,{speaker:message.type.includes('input_')?'user':'assistant',text:String(message.delta??'').slice(0,12000),start_ms:message.start_ms,end_ms:message.end_ms}].slice(-1000)
          }
          if (message.type === 'error') {
            voiceError.value = 'The voice provider reported a session error. End the session and check configuration before retrying.'
            endVoice()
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
          body: JSON.stringify({ ...(decisionId ? {decision_id:decisionId}:{}), selection:{symbol:symbol.value,timeframe:timeframe.value,data_mode:mode.value}, offer_sdp: peer.localDescription?.sdp }),
          signal: AbortSignal.any([voiceAbort.signal,AbortSignal.timeout(25000)]),
        })
        const result = await response.json()
        if (!response.ok) throw new Error(result.detail || 'Voice connection failed.')
        if (generation !== voiceGeneration) return
        voiceContextTime.value = result.context_as_of ?? 'Saved context'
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

    watch([symbol,timeframe,mode,voiceDecisionId], () => {
      if (voicePeer || voiceMicrophone || voiceAbort || voiceStatus.value === 'Requesting microphone…') {
        endVoice()
      }
    })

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
      const response = await fetch(`/api/indicators?${query}`)
      if (!response.ok) throw new Error('Indicator configuration could not be loaded')
      const payload = await response.json()
      if (generation !== requestGeneration || version !== indicatorMutationVersion) return
      indicators.value = payload.instances
      indicatorLoadedContext.value = `${symbol.value}|${timeframe.value}`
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

    const removeStrategyIndicators = (ids) => {
      const removed = new Set(ids.map(String))
      if ([strategyConfig.value?.fastId, strategyConfig.value?.slowId].some(id => removed.has(String(id)))) {
        strategyConfig.value = null
        strategySignals.value = null
        strategyError.value = 'A selected SMA was deleted. Select a new pair and apply the preview.'
      }
      for (const key of ['fastId', 'slowId']) {
        if (removed.has(String(strategyDraft.value[key]))) strategyDraft.value[key] = ''
      }
    }

    const toggleSma = (windowSize) => {
      const context = strategyContext()
      const ticker = symbol.value
      const interval = timeframe.value
      const key = `${ticker}|${interval}|${windowSize}`
      if (chartContextLoading.value || indicatorLoadedContext.value !== `${ticker}|${interval}` || indicatorPending.value.has(key)) return
      const enable = !indicators.value.some(item => item.type === 'sma' && item.settings.window === windowSize)
      indicatorPending.value = new Set([...indicatorPending.value, key])
      indicatorError.value = ''
      indicatorNotice.value = ''
      // Serialize writes while accepting other preset clicks; one response must not
      // overwrite a later selection or relabel another timeframe's chart.
      indicatorQueue = indicatorQueue.then(async () => {
        indicatorMutationVersion += 1
        replayIndicatorGeneration += 1
        const generation = requestGeneration
        const current = () => context === strategyContext() && generation === requestGeneration
        const query = new URLSearchParams({ symbol: ticker, timeframe: interval,
          limit: String(Math.min(2000, Math.max(INITIAL_HISTORY_BARS, candles.value.length))) })
        const read = async () => {
          const response = await fetch(`/api/indicators?${query}`)
          if (!response.ok) throw new Error('SMA selections could not be loaded.')
          return (await response.json()).instances
        }
        const apply = async (instances) => {
          if (!current()) return
          indicators.value = instances
          indicatorLoadedContext.value = `${ticker}|${interval}`
          chartAdapter?.setIndicators(instances)
          if (mode.value === 'replay') await evaluateReplayIndicators()
        }
        try {
          const instances = await read()
          const matches = instances.filter(item => item.type === 'sma' && item.settings.window === windowSize)
          if (enable && !matches.length) {
            const baseName = `SMA ${windowSize}`
            let name = baseName, suffix = 2
            while (instances.some(item => item.name.toLowerCase() === name.toLowerCase())) name = `${baseName} (${suffix++})`
            const response = await fetch('/api/indicators', { method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ symbol: ticker, timeframe: interval, type: 'sma', name, settings: { window: windowSize } }) })
            const result = await response.json()
            if (!response.ok) throw new Error(result.detail || 'SMA could not be selected.')
          } else if (!enable) {
            for (const item of matches) {
              const response = await fetch(`/api/indicators/${item.indicator_id}`, { method: 'DELETE' })
              if (!response.ok) {
                const result = await response.json()
                throw new Error(result.detail || 'SMA could not be removed.')
              }
              if (current()) removeStrategyIndicators([item.indicator_id])
            }
          }
          indicatorMutationVersion += 1
          await apply(await read())
          if (current()) indicatorNotice.value = `SMA ${windowSize} ${enable ? 'on' : 'off'}.`
        } catch (failure) {
          if (current()) {
            indicatorError.value = failure.message
            // Reconcile a partial multi-row removal; a failed request never
            // pretends the selected average was removed successfully.
            try { await apply(await read()) } catch { /* Keep the last confirmed chart. */ }
          }
        } finally {
          const remaining = new Set(indicatorPending.value)
          remaining.delete(key)
          indicatorPending.value = remaining
          // A context switch during a write may invalidate its initial read.
          if (!current()) {
            loadIndicators().then(() => evaluateReplayIndicators()).catch(failure => { indicatorError.value = failure.message })
          }
        }
      })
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
      indicatorLoadedContext.value = null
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
      indicatorLoadedContext.value = null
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
      window.addEventListener('resize', fitChatPanel)
      window.addEventListener('scroll', fitChatPanel, { passive: true })
      document.addEventListener('pointerdown', dismissChatSuggestions)
      window.addEventListener('pagehide',leaveBotPage)
      loadDashboard('1m')
      loadWatchlist()
      refreshStrategyAccount().catch((failure) => { decisionError.value = failure.message })
      refreshBot().catch((failure) => { botNotice.value = failure.message })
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
        if (!botPollBusy) {
          botPollBusy = true
          const generation = botGeneration
          ;(async () => {
            if (botToken.value) await botRequest('/heartbeat', { session_id: botToken.value })
            if (generation !== botGeneration) return
            await refreshBot()
            runBotCycle()
          })().catch(failure => {
            if (generation !== botGeneration) return
            botGeneration += 1
            botToken.value = null
            botNotice.value = `${failure.message} Start explicitly again.`
          })
            .finally(() => { botPollBusy = false })
        }
      }, 5000)
    })

    onBeforeUnmount(() => {
      window.removeEventListener('resize', fitChatPanel)
      window.removeEventListener('scroll', fitChatPanel)
      if (chatLayoutFrame !== null) cancelAnimationFrame(chatLayoutFrame)
      document.removeEventListener('pointerdown', dismissChatSuggestions)
      window.removeEventListener('pagehide',leaveBotPage)
      if (botToken.value) stopBot()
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
        cutoff: analysisCandle.value?.timestamp, completion: analysisCandle.value ? candleStatusByTime.value[analysisCandle.value.timestamp] : null,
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
        h(FeatureHelp, { helpId: 'indicator-setup', title: 'Simple moving averages', label: 'Indicator setup', headingId: 'indicator-title' }, () => [
          h('p', 'Each button is an SMA length in completed candles. Click a length to show its average on the chart; click it again to remove it. Selected buttons stay highlighted, and choices are saved for this symbol and interval.'),
          h('p', 'Choose any number of lengths from 10 to 200. An SMA needs enough completed history before values appear. Inspect candle shows the selected candle’s values. Removing an SMA used by the strategy clears that applied pair.'),
        ]),
        h('p', { class: 'control-caption' }, 'SMA length · candles'),
        h('div', { class: 'sma-grid', role: 'group', 'aria-label': 'SMA windows', 'data-testid': 'sma-grid' },
          SMA_WINDOWS.map(windowSize => {
            const selected = indicators.value.some(item => item.type === 'sma' && item.settings.window === windowSize)
            const pending = indicatorPending.value.has(`${symbol.value}|${timeframe.value}|${windowSize}`)
            return h('button', { type: 'button', class: 'sma-toggle', key: windowSize,
              'data-testid': `sma-toggle-${windowSize}`, 'aria-label': `SMA ${windowSize}`,
              'aria-pressed': selected, 'aria-busy': pending,
              title: `${windowSize}-candle simple moving average — click to ${selected ? 'remove' : 'add'}`,
              disabled: chartContextLoading.value || pending || indicatorLoadedContext.value !== `${symbol.value}|${timeframe.value}`,
              onClick: () => toggleSma(windowSize),
            }, String(windowSize))
          })),
        indicatorError.value ? h('p', { class: 'error', role: 'alert', 'data-testid': 'indicator-error' }, indicatorError.value) : null,
        indicatorNotice.value ? h('p', { class: 'indicator-notice', role: 'status', 'aria-live': 'polite' }, indicatorNotice.value) : null,
      ])

      const preview = strategyPreview.value
      const smaChoices = indicators.value.filter((item) => item.type === 'sma')
      const strategyPanel = h('section', { class: 'strategy-panel', 'aria-labelledby': 'strategy-title' }, [
        h(FeatureHelp, { helpId: 'sma-strategy', title: 'SMA crossover strategy', headingId: 'strategy-title' }, () => [
          h('p', 'Choose two saved SMAs from the moving-average grid above. Fast must be shorter than slow. Enter whole shares and click Apply strategy preview to use that pair and entry size.'),
          h('p', 'Upward crossing supports entering while flat; downward crossing supports closing an existing position. Otherwise hold or wait. The chart arrows are crossover signals, not fills.'),
          h('p', 'This is a preview only and places no orders. Python calculates from completed, fully covered candles. The preview uses your current private page account, even for an older candle; it does not reconstruct a historical account. Pair selection is local, saved SMA lengths persist, and chart assessments use the applied pair.'),
          h('p', { 'data-testid': 'strategy-pair' }, preview.fast
            ? `Selected pair: ${preview.fast} (${preview.fastWindow}) / ${preview.slow} (${preview.slowWindow}); entry size ${preview.quantity}.`
            : 'No valid strategy pair selected for this chart.'),
          h('p', { 'data-testid': 'strategy-signal' }, preview.available
            ? `${symbol.value} ${timeframe.value} · ${preview.chartTime} · crossover ${preview.signal} · fast ${preview.fastValue} / slow ${preview.slowValue}`
            : 'Crossover unavailable for this candle.'),
          h('p', { 'data-testid': 'strategy-action' }, preview.available
            ? `Strategy preview: ${preview.action}${preview.actionQuantity ? ` ${preview.actionQuantity} shares` : ''}. ${preview.reason}` : preview.reason),
          h('p', { 'data-testid': 'strategy-markers' }, `Chart crossover markers: ${strategyOverlay.value.markers.length}${strategyOverlay.value.markers.length && !strategySignals.value?.points ? ' · Last verified markers; current signals are refreshing or unavailable.' : ''}`),
          h('p', paperAccount.value
            ? `Page account: cash ${formatMoney(paperAccount.value.cash)} · ${paperAccount.value.shares} shares`
            : 'The page account starts with $100,000.'),
        ]),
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
          strategyError.value ? h('p', { class: 'error', role: 'alert', 'data-testid': 'strategy-error' }, strategyError.value) : null,
          h('button', { class: 'replay-button', type: 'submit', disabled: chartContextLoading.value }, 'Apply strategy preview'),
        ]),
      ])

      const account = paperAccount.value
      const paperPanel = h('section', { class: 'paper-panel', 'aria-labelledby': 'paper-title' }, [
        h(FeatureHelp, { helpId: 'paper-trading', title: 'Paper trading', headingId: 'paper-title' }, () => [
          h('p', 'This private page account starts with $100,000 and resets on refresh. Cash, holdings and transactions are not saved. It is separate from the persistent Strategy account used by Decision analysis and the paper bot.'),
          h('p', 'Enter whole shares, then Buy or Sell. Buys require enough cash; sells require held shares. Fills use the latest available one-minute ticker price, not the inspected candle. The returned price, source and time are shown; cached prices can be stale.'),
          h('p', 'Immediate simulation, rounded to cents: cash only, no shorting, fees or spread. Multiple buys combine average entry; a full sale removes the chart entry line. Replay cannot trade; use Backtesting for historical simulation.'),
        ]),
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

      const paperBotPanel = h('section', { class: 'paper-bot-panel', 'data-testid': 'paper-bot', 'aria-labelledby': 'paper-bot-title' }, [
          h(FeatureHelp, { helpId: 'paper-bot', title: 'Automated paper bot', headingId: 'paper-bot-title' }, () => [
            h('p', 'Apply a fast/slow SMA pair and entry size below the moving-average grid in Indicator setup first. Start paper bot authorizes model requests and simulated trades in the separate Strategy account on new completed candles. Keep this dashboard open. Start never trades the historical baseline candle.'),
            h('p', 'Upward crossing supports a flat-account entry; downward crossing supports a full close. The analyst, reviewer and Python checks must agree. Otherwise hold, wait or skip. Fresh source data, session, evidence, cash and limits are checked again at the actual fill price. Stored last prices and model confidence do not guarantee profit.'),
            h('p', 'Stop prevents future cycles and pending assessments from filling; committed fills remain saved. Changing the applied pair, quantity, chart interval or mode stops the bot. Refresh/restart requires explicit Start again. Ordinary chart/chat requests remain advisory; no brokerage order is sent.'),
          ]),
          h('p', { 'data-testid': 'bot-account' }, strategyAccount.value
            ? `Strategy account · cash ${formatMoney(strategyAccount.value.cash)} · ${strategyAccount.value.shares} shares`
            : 'The Strategy account will be created when you start the bot or request an assessment.'),
          h('p', { 'data-testid': 'bot-status', role: 'status' }, `${botStatus.value.running ? botToken.value ? 'Running in this tab' : 'Running in another tab' : 'Stopped'}${botNotice.value ? ` · ${botNotice.value}` : ''}`),
          strategyConfig.value?.context !== strategyContext() ? h('p', { class: 'control-caption' }, 'Setup required · apply an SMA pair') : null,
          h('div', { class: 'feature-actions' }, [
          h('button', { 'data-testid': 'bot-start', class: 'secondary-button', type: 'button', onClick: startBot,
            disabled: botBusy.value || botStatus.value.running || decisionLoading.value || chatLoading.value || mode.value !== 'live' || chartContextLoading.value || strategyConfig.value?.context !== strategyContext() }, 'Start paper bot'),
          h('button', { 'data-testid': 'bot-stop', class: 'secondary-button', type: 'button', onClick: stopBot, disabled: !botStatus.value.running }, 'Stop paper bot'),
          ]),
          ...botStatus.value.cycles.map(cycle => {
            const result = cycle.result
            return h('article', { key: cycle.cycle_id, class: 'bot-cycle', 'data-testid': 'bot-cycle' }, [
              h('strong', `${cycle.cutoff} · ${result?.action ?? 'Assessment'} · ${result?.status ?? cycle.state}`),
              result ? h('div', [
                h('p', result.analyst_status === 'not_run' ? 'Skipped before model requests.' : result.explanation.summary),
                h('ul', (result.explanation.evidence ?? []).map(item => h('li', item))),
                h('p', `Assessment ${result.assessment_status} · analyst ${result.analyst_status} · reviewer ${result.reviewer_status}`),
                h('p', `Action: ${result.status} · ${result.blocking_reasons.map(botReason).join(' ') || 'No execution blockers.'}`),
                result.fill ? h('p', `Filled ${result.fill.quantity} shares at ${formatMoney(result.fill.price)} · ${result.fill.execution_time} · ${result.fill.source}`) : null,
                h('p', `Resulting account at cycle time: cash ${formatMoney(result.account_after.cash)} · ${result.account_after.shares} shares · average ${formatMoney(result.account_after.average_cost)}`),
                h('p', `Equity ${formatMoney(result.valuation.equity_cents == null ? null : result.valuation.equity_cents / 100)} · realized ${formatMoney(result.valuation.realized_cents / 100)} · unrealized ${formatMoney(result.valuation.unrealized_cents == null ? null : result.valuation.unrealized_cents / 100)}`),
                h('small', `${result.data_kind === 'test' ? 'TEST DATA · ' : ''}Source ${result.source ?? 'unknown'} · source time ${result.source_time ?? 'unknown'}`),
              ]) : h('p', `${cycle.state}. Processing is not a fill; interrupted work is never automatically replayed.`),
            ])
          }),
      ])

      const decisionPanel = h('section', {
        class: 'decision-panel',
        'aria-labelledby': 'decision-title',
      }, [
        h('div', { class: 'decision-heading' }, [
          h(FeatureHelp, { helpId: 'decision-analysis', title: 'Decision analysis', headingId: 'decision-title' }, () => [
            h('p', 'Click Ask about chart to analyze the selected completed candle. If your selected candle is still forming, analysis uses the latest fully completed candle before it and shows that cutoff. Up to 200 completed candles, the matching frozen image and SMA evidence go to an analyst and a separate reviewer. Python checks the proposal against the crossover, account and evidence.'),
            h('p', 'Ordinary assessments are advisory and never place a trade. The first assessment creates a persistent Strategy paper account at $100,000. Its actual cash and holdings are sent to the model and saved with the evidence; your private manual page account and entry line are excluded.'),
            h('p', `Entry limits: ${strategyAccount.value?.max_order_shares ?? 100} shares per entry and ${strategyAccount.value?.max_position_shares ?? 1000} per position. The applied SMA strategy supplies the entry quantity; otherwise use Decision entry shares. Missing setup and warm-up are explained before model requests.`),
            h('p', 'Reset strategy account restores only that account, stops its bot and retains old evidence. Recover last request checks an uncertain saved request without duplicating model calls. Model confidence is not the probability of profit; stored prices are not executable bid/ask quotes.'),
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
          analysisCandle.value && analysisCandle.value.timestamp !== selected?.timestamp
            ? h('p', `The selected candle is still forming. Analysis uses the latest fully completed candle at ${analysisCandle.value.timestamp} UTC; the forming candle is excluded.`) : null,
          h('p', decisionReady.ready ? decisionReady.message : `Analysis not run. ${decisionReady.message}`),
          !decisionReady.ready ? h('button', { type: 'button', class: 'secondary-button',
            onClick: () => { openWorkspace('indicators','setup');
              nextTick(() => document.querySelector('[data-testid="sma-toggle-10"]')?.focus({preventScroll:true})) } }, 'Open indicator setup') : null,
        ]),
        h('div', { class: 'strategy-account-summary', 'data-testid': 'strategy-account' }, [
          h('p', strategyAccount.value
            ? `${strategyAccount.value.name} · v${strategyAccount.value.version} · cash ${formatMoney(strategyAccount.value.cash)} · ${strategyAccount.value.shares} shares · no pending orders`
            : 'Strategy account will be created when you request an assessment.'),
          h('label', [strategyConfig.value?.context === strategyContext() ? 'Decision entry shares · strategy' : 'Decision entry shares', h('input', { type: 'number', min: '1', max: '1000000', step: '1',
            'aria-label': 'Decision share quantity', value: decisionQuantity.value,
            disabled: decisionLoading.value || chatLoading.value || Boolean(strategyConfig.value?.context === strategyContext()),
            onInput: (event) => { decisionQuantity.value = event.target.value } })]),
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
                  h(FeatureHelp, { helpId: `analyst-${question.name}`, level: 'h4', title: { action: 'Proposed action', crossover: 'Chart signal', evidence: 'Evidence quality' }[question.name] ?? question.name }, () => [
                    h('p', question.instructions), h('p', `Choices: ${question.choices.map((choice) => choice.value).join(', ')}`),
                  ]),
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
              h(FeatureHelp, { helpId: 'decision-reviewer', title: 'Independent reviewer', level: 'h4' }, () => [
                h('p', 'The reviewer checks the analyst’s actual proposal against the same frozen evidence. Python must also pass the account and strategy rules.'),
                h('p', `Review choices: ${decisionResult.value.review_questions?.[0]?.choices.map((choice) => choice.value).join(', ') ?? 'Unavailable'}`),
              ]),
              h('p', `Reviewer model: ${decisionResult.value.reviewer_model ?? 'No valid response'}`),
              h('p', { 'data-testid': 'reviewer-verdict' },
                `Verdict: ${decisionResult.value.reviewer_answers?.find((answer) => answer.name === 'verdict')?.choice ?? (decisionResult.value.reviewer_error ? 'Unavailable' : 'Not run')}`),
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

      const savedVoiceDetails = selectedVoiceDecision ? h('div', { 'data-testid': 'voice-decision-summary' }, [
            h('p', `${selectedVoiceDecision.symbol} ${selectedVoiceDecision.interval} · ${selectedVoiceDecision.cutoff_utc}`),
            h('p', `Analyst: ${selectedVoiceDecision.analyst.action ?? 'no proposal'} · reviewer: ${selectedVoiceDecision.reviewer.verdict ?? 'no verdict'}`),
            h('p', `Paper outcome: ${selectedVoiceDecision.paper_outcome.status}${selectedVoiceDecision.paper_outcome.reason ? ` · ${selectedVoiceDecision.paper_outcome.reason}` : ''}`),
            selectedVoiceDecision.paper_outcome.fill_id
              ? h('p', `Fill ${selectedVoiceDecision.paper_outcome.fill_id}: ${selectedVoiceDecision.paper_outcome.order_quantity} shares at $${selectedVoiceDecision.paper_outcome.fill_price} · cash $${selectedVoiceDecision.paper_outcome.cash_after_fill} · shares ${selectedVoiceDecision.paper_outcome.shares_after_fill}`)
              : h('p', 'No recorded fill for this decision.'),
          ]) : h('p', 'No saved decision selected.')

      const voiceBusy = !['Idle', 'Ended', 'Failed', 'Disconnected'].includes(voiceStatus.value)
      const voicePanelVisible = voicePanelOpen.value || voiceBusy
      const voicePanel = h('section', { class: 'voice-panel', id: 'chat-live-voice', hidden: !voicePanelVisible, 'aria-labelledby': 'voice-title' }, [
          h(FeatureHelp, { helpId: 'saved-decision-voice', title: 'Live voice', level: 'h3', headingId: 'voice-title' }, () => [
            h('p', 'Start voice to discuss workstation data and Strategy activity using your microphone. Optionally choose a saved decision to explain its historical outcome. End voice disconnects the session. Microphone permission and a compatible Live provider are required. Facts are captured at startup; restart voice to refresh them. Sessions end after five minutes or a chart/record context change.'),
            h('p', 'Voice is read only. It cannot place trades or read your private manual page account. The displayed saved outcome is historical; voice does not create a new assessment.'),
            savedVoiceDetails,
          ]),
          h('label', [
            'Selected decision ',
            h('select', {
              'aria-label': 'Selected paper decision',
              value: voiceDecisionId.value,
              disabled: microphoneActive.value,
              onChange: (event) => { voiceDecisionId.value = event.target.value },
            }, [
            h('option', { value: '' }, 'Current workstation (no saved decision)'),
              ...savedDecisions.value.map((item) => h('option', { value: item.decision_id },
                `${item.symbol} · ${item.interval} · ${item.cutoff_utc} · ${item.analyst.action ?? 'assessment'}`)),
            ]),
          ]),
          h('div', { class: 'paper-actions' }, [
            h('button', { type: 'button', disabled: !['Idle', 'Ended', 'Failed', 'Disconnected'].includes(voiceStatus.value),
              onClick: startVoice, 'data-testid': 'start-voice' }, 'Start voice'),
            h('button', { type: 'button', disabled: ['Idle', 'Ended', 'Failed', 'Disconnected', 'Ending…'].includes(voiceStatus.value),
              onClick: endVoice, 'data-testid': 'end-voice' }, 'End voice'),
          ]),
          h('p', { 'data-testid': 'voice-status', 'aria-live': 'polite' },
            `Voice: ${voiceStatus.value} · microphone ${microphoneActive.value ? 'active' : 'off'}`),
          voiceError.value ? h('p', { class: 'error', role: 'alert' }, voiceError.value) : null,
          voiceInputTranscript.value ? h('p', { 'data-testid': 'voice-question' }, `You said: ${voiceInputTranscript.value}`) : null,
          voiceOutputTranscript.value ? h('p', { 'data-testid': 'voice-answer' }, `Voice answer: ${voiceOutputTranscript.value}`) : null,
          !['Idle','Ended','Failed','Disconnected'].includes(voiceStatus.value) ? h('p', {'data-testid':'voice-playback','aria-live':'polite'},voicePlayback.value) : null,
          voiceContextTime.value ? h('p', {'data-testid':'voice-context-time'},`Context captured ${voiceContextTime.value}`) : null,
          h('audio', { ref: voiceAudio, controls: true, autoplay: true, style: {display:['No audio received','Audio stopped'].includes(voicePlayback.value) ? 'none' : null}, 'aria-label': 'Voice answer',onPlaying:()=>{if(voicePeer && !voiceAudio.value.paused)voicePlayback.value='Playing received audio'},onPause:()=>{if(voicePeer && voicePlayback.value==='Playing received audio')voicePlayback.value='Audio paused'} }),
        ])

      const chatPanel = h('section', {
        class: `chat-panel${voicePanelVisible ? ' has-voice' : ''}`,
        'aria-labelledby': 'chat-title',
      }, [
        h('div', { class: 'chat-heading' }, [
          h(FeatureHelp, { helpId: 'chat', title: 'Decision assistant', label: 'Chat', headingId: 'chat-title' }, () => [
            h('p', 'Type a question and Send. Ask about source age/status, Strategy cash and bot outcomes, saved backtests, or strategy rules. Explicit chart assessments use the selected completed chart image, or the latest fully completed candle before a forming selection. The response shows the captured cutoff. General questions remain available without a chart. Only an assessment request calls the analyst/reviewer pipeline.'),
            h('p', 'Responses are advisory and cannot place trades. Tool arguments/results can be expanded in each response. Ask to compare with an earlier assessment in this conversation; New chat starts separate conversation memory. Reload or backend restart also starts fresh conversation memory; saved decisions remain stored.'),
            h('p', 'Your private manual account is excluded from chart captures and provider evidence. Use the microphone button for Live voice options, then choose context and Start voice. Voice explains facts captured at startup and an optional saved decision; it cannot execute or assess a new trade. The question mark offers editable example questions. Enter sends; Shift+Enter adds a line.'),
          ]),
          h('span', { class: chatLoading.value ? 'state-badge state-on' : 'state-badge' },
            chatLoading.value ? 'Working' : 'Ready'),
        ]),
        h('div', { ref: chatTranscript, class: 'chat-messages', 'aria-live': 'polite', 'data-testid': 'chat-messages' },
          chatMessages.value.map((message) => h('article', {
            key: message.id,
            class: `chat-message chat-message-${message.role}`,
            'data-testid': `chat-${message.role}-message`,
          }, [
            h('strong', message.role === 'user' ? 'You' : 'Assistant'),
            h('p', { class: message.role === 'assistant' ? 'chat-answer' : null },
              message.role === 'assistant' ? plainChatText(message.text) : message.text),
            message.context ? h('p', {
              class: 'chat-context',
              'data-testid': 'chat-assessment-meta',
            }, [
              `Ticker ${message.context.ticker} · ${message.context.dataMode} · chart time ${message.context.chartTime}`,
              message.context.usingCompletedCandle ? ' · Latest completed candle; forming candle excluded' : '',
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
        voicePanel,
        h('form', { class: 'chat-form', onSubmit: sendChat }, [
          h('label', [
            h('span', { class: 'visually-hidden' }, 'Message'),
            h('textarea', {
              'aria-label': 'Chat message',
              maxlength: '2000',
              rows: '2',
              placeholder: 'Ask a question…',
              value: chatInput.value,
              disabled: chatLoading.value || decisionLoading.value,
              onInput: (event) => { chatInput.value = event.target.value },
              onKeydown: (event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) sendChat(event)
              },
            }),
          ]),
          h('div', { class: 'chat-composer-actions' }, [
            h('button', { type: 'button', class: `chat-icon-button${voiceBusy ? ' is-recording' : ''}`,
              'data-testid': 'chat-voice-toggle', 'aria-label': voiceBusy ? 'End live voice' : 'Live voice options',
              title: voiceBusy ? 'End live voice' : 'Live voice options',
              'aria-expanded': String(voicePanelVisible), 'aria-controls': 'chat-live-voice',
              onClick: () => { chatSuggestionsOpen.value = false; if (voiceBusy) endVoice(); else voicePanelOpen.value = !voicePanelOpen.value } }, [workspaceIcon('microphone')]),
            h('div', { ref: chatSuggestions, class: 'chat-suggestions',
              onFocusout: event => { if (event.relatedTarget && !chatSuggestions.value?.contains(event.relatedTarget)) chatSuggestionsOpen.value = false },
              onKeydown: event => {
                if (event.key === 'Escape' && chatSuggestionsOpen.value) {
                  event.preventDefault(); event.stopPropagation(); chatSuggestionsOpen.value = false
                  nextTick(() => chatSuggestions.value?.querySelector('button')?.focus())
                }
              } }, [
              h('button', { type: 'button', class: 'chat-icon-button', 'data-testid': 'chat-suggestions-toggle',
                'aria-label': 'Question suggestions', title: 'Question suggestions',
                'aria-expanded': String(chatSuggestionsOpen.value), 'aria-controls': 'chat-question-suggestions',
                disabled: chatLoading.value || decisionLoading.value,
                onClick: () => {
                  chatSuggestionsOpen.value = !chatSuggestionsOpen.value
                  if (chatSuggestionsOpen.value) nextTick(() => chatSuggestions.value?.querySelector('[data-chat-question]')?.focus())
                } }, [workspaceIcon('question')]),
              chatSuggestionsOpen.value ? h('div', { id: 'chat-question-suggestions', class: 'chat-suggestions-panel', role: 'group', 'aria-label': 'Question suggestions' }, [
                h('strong', 'Question suggestions'),
                ...CHAT_SUGGESTIONS.map(([label, question]) => h('button', { type: 'button', 'data-chat-question': question,
                  onClick: () => { chatInput.value = question; chatSuggestionsOpen.value = false; nextTick(() => document.querySelector('[aria-label="Chat message"]')?.focus()) } }, label)),
              ]) : null,
            ]),
          h('button', {
            class: 'chat-icon-button chat-send-button',
            'aria-label': 'Send message', title: 'Send message',
            type: 'submit',
            disabled: chatLoading.value || decisionLoading.value || !chatInput.value.trim(),
            'data-testid': 'chat-send',
          }, [workspaceIcon('send'), h('span', { class: 'visually-hidden' }, 'Send')]),
          ]),
        ]),
        h('p', { class: 'chat-footer-note' }, 'Advisory only · No orders from Chat'),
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

      const workspaceTabs = (menu, tabs, selectedTab) => h('div', { class: 'workspace-tabs', role: 'tablist', 'aria-label': { indicators: 'Indicator tools', paper: 'Paper trading tools', details: 'Market details tools' }[menu],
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
                h(FeatureHelp, { helpId: 'inspect-candle', title: 'Inspect a candle', headingId: 'inspector-title' }, () => [
                  h('p', 'Move the crosshair over a candle or choose a UTC timestamp below to inspect its open, high, low, close, volume and selected SMA values. All dates/times are UTC. Selecting a historical candle does not change the current execution price or reconstruct an account.'),
                  h('p', 'Unknown volume means unavailable data, not zero. Warm-up gap means that SMA does not yet have enough eligible completed history. Replay shows the recorded data available at its current playback position.'),
                ]),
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
                    selectedIndicatorPanel,
                  ])
                : h('p', mode.value === 'replay' ? 'No Replay candle selected.' : 'No candle selected.'),
            ])

      const feedPanel = h('div', [
            mode.value === 'live' && candles.value.length
              ? h('p', { class: 'sample-notice', 'data-testid': 'history-freshness', role: 'status' },
                  liveCandleSource.value
                    ? `Latest candle: ${latestCandleLabel}. Completed minutes reconcile with Yahoo reported OHLCV; provisional volume may be unknown.`
                    : `Yahoo recorded history: latest candle ${latestCandleLabel}. ${marketState.value?.label ?? 'Waiting for feed'}.`)
              : null,
            mode.value === 'live' && marketState.value
              ? h('p', { class: 'market-session-notice', 'data-testid': 'market-session' },
                  `${marketState.value.label} · Regular session · Next open ${marketState.value.next_open}. Prices retain their source timestamps.`) : null,
            historyMessage.value && candles.value.length
              ? h('p', { class: 'sample-notice', 'data-testid': 'history-message', role: 'status' }, historyMessage.value) : null,
h(FeatureHelp, { helpId: 'feed-status', title: 'Feed status' }, () => [
              h('p', 'Source and source age describe the market data. Upstream feed describes Yahoo availability; FastAPI socket describes only this browser’s connection to the backend. A connected local socket does not prove a fresh market observation.'),
              h('p', 'Cached SQLite candles remain visible when Yahoo is unavailable or the market is closed. Live can therefore show recorded or stale data. Candle status distinguishes completed, forming and partial coverage. Replay is read only and reports original observation/receipt times and playback progress.'),
              h('p', 'The history range describes saved/provider coverage for the current interval, not guaranteed availability. Source failures and unknown values remain visible in these fields.'),
            ]),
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
                h('div', { class: 'instrument-title' }, [
                  h('h1', `${symbol.value} ${mode.value === 'replay' ? 'Replay' : 'Chart'}`),
                  mode.value === 'live' && ['open', 'closed'].includes(marketState.value?.status)
                    ? h('span', { class: `market-session-label market-is-${marketState.value.status}`,
                        'data-testid': 'market-session-label', role: 'status' },
                        marketState.value.status === 'open' ? 'Market Open' : 'Market Closed') : null,
                ]),
              ]),
              h('span', { class: completion.value?.interval_ended ? 'state-badge' : 'state-badge state-on' }, candleState),
            ]),
            replayControls,
            historyFetch.value?.message
              ? h('p', { class: 'error', role: 'status', 'data-testid': 'history-fetch-error' }, historyFetch.value.message) : null,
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
          h('aside', { ref: workspacePanel, id: 'workspace-panel', class: `workspace-sidebar workspace-panel${activeWorkspace.value === 'chat' ? ' is-chat' : ''}`,
            hidden: !activeWorkspace.value, 'data-testid': 'workspace-panel',
            'aria-labelledby': 'workspace-panel-title' }, [
            h('div', { class: 'workspace-panel-header' }, [
              h('div', [h('h2', { id: 'workspace-panel-title' }, WORKSPACE_MENUS.find(menu => menu.id === activeWorkspace.value)?.label ?? 'Workspace'),
                h('p', `${symbol.value} · ${timeframe.value} · ${mode.value === 'replay' ? 'Replay' : 'Live / history'}`)]),
              h('div', { class: 'workspace-panel-header-actions' }, [
                activeWorkspace.value === 'chat' ? h('button', { type: 'button', class: 'chat-icon-button', onClick: newChat,
                  'aria-label': 'New chat', title: 'New chat', 'data-testid': 'new-chat' }, [workspaceIcon('compose'), h('span', { class: 'visually-hidden' }, 'New chat')]) : null,
                h('button', { type: 'button', class: 'workspace-close', 'aria-label': 'Close workspace panel',
                  'data-testid': 'workspace-close', onClick: closeWorkspace }, '×'),
              ]),
            ]),
            h('section', { hidden: activeWorkspace.value !== 'watchlist', 'data-workspace-menu': 'watchlist' }, [watchlistPanel]),
            h('section', { hidden: activeWorkspace.value !== 'indicators', 'data-workspace-menu': 'indicators' }, [
              workspaceTabs('indicators', INDICATOR_TABS, indicatorTab.value),
              workspaceView('indicators','setup',indicatorTab.value,
                h('div', { class: 'indicator-setup-content' }, [indicatorPanel, strategyPanel]),'indicator-dock','indicator-dock'),
              workspaceView('indicators','decisions',indicatorTab.value,decisionPanel),
            ]),
            h('section', { hidden: activeWorkspace.value !== 'paper', 'data-workspace-menu': 'paper' }, [
              workspaceTabs('paper', PAPER_TABS, paperTab.value),
              workspaceView('paper','manual',paperTab.value,paperPanel),
              workspaceView('paper','bot',paperTab.value,paperBotPanel),
            ]),
            h('section', { hidden: activeWorkspace.value !== 'details', 'data-workspace-menu': 'details' }, [
              workspaceTabs('details', DETAIL_TABS, detailTab.value),
              workspaceView('details','candle',detailTab.value,inspectorPanel,'candle-inspector-dock'),
              workspaceView('details','feed',detailTab.value,feedPanel),
              workspaceView('details','backtesting',detailTab.value,
                h(BacktestPanel, { key: 'backtest-workspace', embedded: true,
                  active: activeWorkspace.value === 'details' && detailTab.value === 'backtesting', chartContext: {
                  symbol: symbol.value, timeframe: timeframe.value,
                  start: candles.value[0]?.timestamp,
                  end: candles.value.length ? new Date(Math.min(Date.now(),
                    Date.parse(candles.value.at(-1).timestamp) + ({ '1m':60,'5m':300,'15m':900,'1h':3600,'1d':86400 }[timeframe.value]*1000))).toISOString() : null,
                  fast: preview.fastWindow, slow: preview.slowWindow, quantity: preview.quantity,
                } })),
            ]),
            h('section', { hidden: activeWorkspace.value !== 'chat', 'data-workspace-menu': 'chat' }, [chatPanel]),
          ]),

        ]),
      ])
    }
  },
}).mount('#app')
