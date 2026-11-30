// Real-source acceptance capture. This script deliberately rejects fixtures and stale replayed quotes.
import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { createServer } from 'node:net'
import { promises as fs, existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const database = path.join(root, 'backend', 'data', 'market.db')
const evidenceRoot = path.join(root, 'docs', 'evidence')
const modeArg = process.argv.find((value) => value.startsWith('--mode='))
const mode = modeArg?.split('=', 2)[1] ?? 'live'
assert.ok(['live', 'stale'].includes(mode), '--mode must be live or stale')
const timeoutArg = process.argv.find((value) => value.startsWith('--timeout-seconds='))
const timeoutMs = Number(timeoutArg?.split('=', 2)[1] ?? 600) * 1000
assert.ok(Number.isFinite(timeoutMs) && timeoutMs >= 10_000, 'timeout must be at least 10 seconds')
const reuseExisting = process.argv.includes('--reuse-existing')
const runId = `part-4-1-${mode}-${Date.now()}`
const evidenceDir = path.join(evidenceRoot, runId)
const execFileAsync = promisify(execFile)
const started = []
let chrome
let browserCdp
let pageCdp
let chromeProfile
let failed = false
let interrupted = false
process.on('SIGINT', () => { interrupted = true })
process.on('SIGTERM', () => { interrupted = true })

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const log = (message) => console.log(`[Part 4.1] ${message}`)
function checkInterrupt() { if (interrupted) throw new Error('Capture interrupted') }

function findPython() {
  if (process.env.PART41_PYTHON) return process.env.PART41_PYTHON
  const installed = 'C:\\Users\\Owner\\AppData\\Local\\Programs\\Python\\Python313\\python.exe'
  return process.platform === 'win32' && existsSync(installed) ? installed : 'python'
}

function findChrome() {
  if (process.env.PART41_CHROME) return process.env.PART41_CHROME
  const candidates = process.platform === 'win32'
    ? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
       'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
       'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']
    : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  const found = candidates.find((candidate) => existsSync(candidate))
  if (!found) throw new Error('No installed Chrome/Edge browser found; set PART41_CHROME.')
  return found
}

async function assertPortFree(port) {
  const server = createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  }).catch((error) => {
    if (error.code === 'EADDRINUSE') throw new Error(`Port ${port} is already in use; stop duplicate local services first.`)
    throw new Error(`Cannot verify local port ${port} (${error.code ?? error.message}).`)
  })
  await new Promise((resolve) => server.close(resolve))
}

function start(command, args, env, name, cwd = root) {
  const child = spawn(command, args, {
    cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env },
  })
  const record = { child, name, output: '' }
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => { record.output = (record.output + chunk.toString()).slice(-16_000) })
  }
  child.on('error', (error) => { record.output += `\nProcess error: ${error.message}` })
  started.push(record)
  return child
}

async function waitFor(check, label, timeout = 30_000) {
  const startedAt = Date.now()
  let last
  while (Date.now() - startedAt < timeout) {
    checkInterrupt()
    try { last = await check(); if (last) return last } catch (error) { last = error.message }
    await sleep(250)
  }
  throw new Error(`Timed out waiting for ${label}; last=${JSON.stringify(last)}`)
}

async function ready(url, name) {
  await waitFor(async () => (await fetch(url, { signal: AbortSignal.timeout(1_500) })).ok, name, 45_000)
  log(`${name} ready`)
}

class CDP {
  constructor(url) { this.socket = new WebSocket(url); this.pending = new Map(); this.nextId = 1 }
  async open() {
    await new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true })
      this.socket.addEventListener('error', reject, { once: true })
    })
    this.socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(String(data))
      if (!message.id) { this.onEvent?.(message); return }
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id); clearTimeout(pending.timer)
      if (message.error) pending.reject(new Error(message.error.message)); else pending.resolve(message.result)
    })
  }
  send(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Browser command timed out: ${method}`)) }, 20_000)
      this.pending.set(id, { resolve, reject, timer })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }
  close() { this.socket.close() }
}

async function evaluate(expression) {
  const result = await pageCdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
  return result.result.value
}
const value = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent?.trim() ?? null`)

async function pointerClickSummary(label) {
  const point = await evaluate(`(() => { const el=[...document.querySelectorAll('summary')]
    .find((item)=>item.textContent.includes(${JSON.stringify(label)})); if(!el)return null;
    el.scrollIntoView({block:'center'}); const r=el.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`)
  assert.ok(point, `summary ${label} exists`)
  await pageCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 })
  await pageCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 })
}

async function captureViewport(name, selector) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'center'})`)
  await sleep(400)
  const shot = await pageCdp.send('Page.captureScreenshot', { format: 'png' })
  await fs.writeFile(path.join(evidenceDir, name), Buffer.from(shot.data, 'base64'))
}

async function runDb(args) {
  const result = await execFileAsync(findPython(), [path.join(root, 'scripts', 'part-4-1-db-evidence.py'),
    '--database', database, ...args], { cwd: root, timeout: 30_000, maxBuffer: 4_000_000,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
  return JSON.parse(result.stdout)
}

async function chromeReady() {
  const portFile = path.join(chromeProfile, 'DevToolsActivePort')
  const content = await waitFor(async () => existsSync(portFile) ? fs.readFile(portFile, 'utf8') : false,
    'Chrome debugging port', 20_000)
  const [port, browserPath] = content.trim().split(/\r?\n/)
  browserCdp = new CDP(`ws://127.0.0.1:${port}${browserPath}`)
  await browserCdp.open()
  return Number(port)
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) return
  child.kill()
  await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(3_000)])
  if (child.exitCode === null && process.platform === 'win32') {
    await execFileAsync('taskkill', ['/PID', String(child.pid), '/T', '/F']).catch(() => {})
  }
}

async function browserSnapshot() {
  const selectors = ['detail-date','detail-time','detail-open','detail-high','detail-low','detail-close','detail-volume',
    'market-status','feed-source','feed-age','feed-status','socket-status','candle-state','history-freshness']
  return evaluate(`Object.fromEntries(${JSON.stringify(selectors)}.map((id)=>[id,
    document.querySelector('[data-testid="'+id+'"]')?.textContent?.trim() ?? null]))`)
}

async function captureStale(before) {
  await waitFor(async () => (await value('[data-testid="socket-status"]')) === 'connected', 'connected FastAPI socket')
  await waitFor(async () => (await value('[data-testid="market-status"]')) === 'Market closed', 'closed market label')
  await waitFor(async () => Boolean(await value('[data-testid="detail-close"]')), 'cached candle')
  const age = await value('[data-testid="feed-age"]')
  assert.ok(age && age !== 'Unknown' && age !== 'Fresh', `source age is visibly stale: ${age}`)
  await pointerClickSummary('Inspect a candle')
  await pointerClickSummary('Feed status')
  const browser = await browserSnapshot()
  assert.equal(browser['socket-status'], 'connected')
  assert.equal(browser['market-status'], 'Market closed')
  assert.ok(browser['detail-close'], 'cached SQLite candle remains visible')
  await captureViewport('cached-chart.png', '[data-testid="market-chart"]')
  await captureViewport('stale-feed-and-candle.png', '[data-testid="feed-status"]')
  const after = await runDb(['summary'])
  const result = {
    evidence_kind: 'actual closed-market/stale-source observation; not a Yahoo outage and not live-stream proof',
    captured_at: new Date().toISOString(), mode, before, after, browser,
    checks: {
      local_socket_connected: browser['socket-status'] === 'connected',
      upstream_not_live: browser['feed-status'] !== 'live',
      source_age_visible_and_not_fresh: Boolean(browser['feed-age']) && browser['feed-age'] !== 'Fresh',
      cached_sqlite_candle_visible: Boolean(browser['detail-close']),
    },
  }
  assert.ok(Object.values(result.checks).every(Boolean))
  await fs.writeFile(path.join(evidenceDir, 'observed.json'), JSON.stringify(result, null, 2) + '\n')
  log(`PASS stale/source-separation evidence: ${evidenceDir}`)
}

async function captureLive(before, frames) {
  await waitFor(async () => (await value('[data-testid="socket-status"]')) === 'connected', 'connected FastAPI socket')
  const marketStatus = await waitFor(async () => value('[data-testid="market-status"]'), 'market status')
  if (marketStatus !== 'Market open') {
    const session = await value('[data-testid="market-session"]')
    throw new Error(`Live acceptance requires an open XNYS regular session; observed ${marketStatus}. ${session ?? ''}`.trim())
  }
  const baselineReceipt = before.latest_receipt?.receipt_id ?? 0
  const message = await waitFor(async () => frames.find((item) => item.type === 'candle' && item.interval === '1m'
    && item.storage?.receipt_id > baselineReceipt && item.storage?.observation_id
    && item.source?.startsWith('Yahoo') && item.feed_status === 'live'
    && Number.isFinite(item.source_age_seconds) && item.source_age_seconds >= 0 && item.source_age_seconds <= 60
    && item.watermark && item.candle?.timestamp), 'fresh regular-session Yahoo candle frame', timeoutMs)
  const receiptId = message.storage.receipt_id
  const observationId = message.storage.observation_id
  const revisionId = message.watermark
  const sqlite = await runDb(['trace', '--receipt-id', String(receiptId), '--revision-id', String(revisionId)])
  assert.equal(sqlite.stored_message.observation_id, observationId)
  assert.equal(sqlite.exact_revision.timestamp, message.candle.timestamp)
  for (const field of ['open','high','low','close','volume']) assert.equal(sqlite.exact_revision[field], message.candle[field])

  const response = await fetch('http://127.0.0.1:5173/api/history?symbol=AAPL&timeframe=1m&recent=true&limit=2000',
    { signal: AbortSignal.timeout(20_000) })
  assert.equal(response.status, 200, 'backend history request succeeds through the frontend proxy')
  const history = await response.json()
  const apiCandle = history.candles.find((candle) => candle.timestamp === message.candle.timestamp)
  assert.deepEqual(apiCandle, message.candle, 'backend HTTP candle equals WebSocket candle')

  await waitFor(async () => Number(await value('[data-testid="detail-close"]')) === message.candle.close,
    'visible chart close matching the WebSocket candle', 30_000)
  await pointerClickSummary('Inspect a candle')
  await pointerClickSummary('Feed status')
  const browser = await browserSnapshot()
  assert.equal(Number(browser['detail-close']), message.candle.close)
  assert.equal(browser['socket-status'], 'connected')
  assert.equal(browser['feed-status'], 'live')
  const displayedVolume = browser['detail-volume'] === 'Unknown' ? null : Number(browser['detail-volume'].split(' ')[0])
  assert.equal(displayedVolume, message.candle.volume)
  await captureViewport('live-chart.png', '[data-testid="market-chart"]')
  await captureViewport('live-feed-and-candle.png', '[data-testid="feed-status"]')
  const result = {
    evidence_kind: 'actual regular-session Yahoo source chain', captured_at: new Date().toISOString(),
    mode, baseline: before, source_message: sqlite.stored_message, sqlite,
    websocket_update: message, backend_http_candle: apiCandle, browser,
    volume_note: message.candle.volume === null
      ? 'Yahoo cumulative day volume did not provide a safe minute-volume delta for this forming candle; the UI explicitly displayed Unknown.'
      : 'Yahoo cumulative day-volume observations produced the displayed minute-volume delta.',
    checks: {
      new_receipt_after_capture_started: receiptId > baselineReceipt,
      exact_observation_id: sqlite.stored_message.observation_id === observationId,
      sqlite_provenance_contains_observation: sqlite.provenance_observation_ids.includes(observationId),
      sqlite_revision_matches_websocket: ['open','high','low','close','volume'].every((field) => sqlite.exact_revision[field] === message.candle[field]),
      backend_http_matches_websocket: JSON.stringify(apiCandle) === JSON.stringify(message.candle),
      browser_close_matches_websocket: Number(browser['detail-close']) === message.candle.close,
      browser_volume_matches_websocket: displayedVolume === message.candle.volume,
      browser_fastapi_socket_connected: browser['socket-status'] === 'connected',
      browser_upstream_feed_live: browser['feed-status'] === 'live',
      bounded_source_age: message.source_age_seconds >= 0 && message.source_age_seconds <= 60,
    },
  }
  assert.ok(Object.values(result.checks).every(Boolean))
  await fs.writeFile(path.join(evidenceDir, 'observed.json'), JSON.stringify(result, null, 2) + '\n')
  log(`PASS actual regular-session source chain: ${evidenceDir}`)
}

async function main() {
  assert.ok(existsSync(database), `production database exists: ${database}`)
  assert.ok(existsSync(path.join(root, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js')),
    'existing Vite installation is available')
  await fs.mkdir(evidenceDir, { recursive: true })
  const before = await runDb(['summary'])
  if (reuseExisting) {
    await ready('http://127.0.0.1:8000/api/health','Existing FastAPI')
    await ready('http://127.0.0.1:5173/','Existing Vue/Vite')
    const response = await fetch('http://127.0.0.1:8000/api/history?symbol=AAPL&timeframe=1m&recent=true&limit=2',
      { signal: AbortSignal.timeout(20_000) })
    assert.equal(response.status, 200, 'existing backend history is available')
    const metadata = await response.json()
    assert.equal(metadata.live_feed_enabled, true, 'existing backend has the live feed enabled')
    assert.equal(metadata.data_kind, 'recorded', 'existing backend serves recorded SQLite market data')
    assert.ok(metadata.source?.startsWith('Yahoo Finance'), 'existing backend identifies Yahoo as its source')
  } else {
    await assertPortFree(8000); await assertPortFree(5173)
    const backendEnv = {
      MARKET_DATABASE: database, MARKET_TEST_FEED: '0', MARKET_MANUAL_TEST_FEED: '0', MARKET_LIVE_FEED: '1',
      MARKET_CANDLE_FILE: '', MARKET_PAPER_FIXTURE: '0', OPENAI_API_KEY: '', OPENAI_BASE_URL: '',
      PYTHONDONTWRITEBYTECODE: '1',
    }
    start(findPython(), ['-m','uvicorn','backend.main:app','--host','127.0.0.1','--port','8000','--workers','1'],
      backendEnv, 'FastAPI')
    start(process.execPath, [path.join(root,'frontend','node_modules','vite','bin','vite.js'),
      '--host','127.0.0.1','--port','5173','--strictPort'], { VITE_BACKEND_URL:'http://127.0.0.1:8000' },
      'Vue/Vite', path.join(root,'frontend'))
    await ready('http://127.0.0.1:8000/api/health','FastAPI')
    await ready('http://127.0.0.1:5173/','Vue/Vite')
  }

  chromeProfile = await fs.mkdtemp(path.join(os.tmpdir(), 'part-4-1-chrome-'))
  chrome = spawn(findChrome(), ['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
    '--remote-debugging-port=0',`--user-data-dir=${chromeProfile}`,'--window-size=1440,1100','about:blank'],
    { cwd:root, windowsHide:true, stdio:'ignore' })
  const debugPort = await chromeReady()
  const targetResponse = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent('http://127.0.0.1:5173/')}`,
    { method:'PUT' })
  assert.ok(targetResponse.ok, 'Chrome target opens')
  const target = await targetResponse.json()
  pageCdp = new CDP(target.webSocketDebuggerUrl); await pageCdp.open()
  const frames = []
  pageCdp.onEvent = ({method,params}) => {
    if (method === 'Network.webSocketFrameReceived') {
      try { const parsed=JSON.parse(params.response.payloadData); if(parsed.symbol==='AAPL') frames.push(parsed) } catch {}
    }
  }
  await pageCdp.send('Page.enable'); await pageCdp.send('Runtime.enable'); await pageCdp.send('Network.enable')
  await pageCdp.send('Page.navigate', { url:'http://127.0.0.1:5173/' })
  await waitFor(async () => Boolean(await value('[data-testid="market-chart"]')), 'Vue market chart', 45_000)
  if (mode === 'stale') await captureStale(before); else await captureLive(before, frames)
}

try { await main() }
catch (error) {
  failed = true
  console.error(`[Part 4.1] FAIL ${error.stack || error}`)
  await fs.mkdir(evidenceDir, { recursive:true }).catch(() => {})
  await fs.writeFile(path.join(evidenceDir,'failure.json'), JSON.stringify({mode,failed_at:new Date().toISOString(),error:String(error.stack||error)},null,2)+'\n').catch(()=>{})
  if (pageCdp) {
    try { const shot=await pageCdp.send('Page.captureScreenshot',{format:'png'}); await fs.writeFile(path.join(evidenceDir,'failure.png'),Buffer.from(shot.data,'base64')) } catch {}
  }
  for (const record of started) console.error(`[Part 4.1] ${record.name} tail:\n${record.output.slice(-2_000)}`)
  process.exitCode = 1
} finally {
  if (pageCdp) pageCdp.close()
  if (browserCdp) { await browserCdp.send('Browser.close').catch(()=>{}); browserCdp.close() }
  await stopChild(chrome)
  for (const record of [...started].reverse()) await stopChild(record.child)
  if (chromeProfile) {
    const relative = path.relative(os.tmpdir(), chromeProfile)
    assert.ok(relative.startsWith('part-4-1-chrome-') && !relative.includes('..') && !path.isAbsolute(relative),
      'Chrome cleanup remains inside the OS temporary directory')
    await fs.rm(chromeProfile,{recursive:true,force:true,maxRetries:8,retryDelay:250})
  }
  if (failed) log(`Failure evidence retained at ${evidenceDir}`)
}
