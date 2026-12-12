// One-command, dependency-free browser SmokeTest using installed Chrome and CDP.
import assert from 'node:assert/strict'
import { spawn, execFile } from 'node:child_process'
import { Agent, createServer, request as httpRequest } from 'node:http'
import { promises as fs, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { inflateSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { paperSessionChecks } from './paper-session-browser-checks.mjs'
import { backtestChecks } from './backtest-browser-checks.mjs'
import { workspaceLayoutChecks } from './workspace-layout-checks.mjs'
import { seedIndicatorFixtures, refreshIndicatorFixtures } from './indicator-fixture-helpers.mjs'
import { indicatorDeletionChecks } from './indicator-delete-browser-checks.mjs'
import { decisionApiChecks } from './decision-api-browser-checks.mjs'
import { sqliteDecisionChecks } from './sqlite-decision-browser-checks.mjs'
import { chartScaleChecks } from './chart-scale-browser-checks.mjs'
import { runningChartChecks } from './running-chart-browser-checks.mjs'
import { botChecks } from './bot-browser-checks.mjs'
import { featureHelpChecks } from './feature-help-browser-checks.mjs'
import { marketNoticeChecks } from './market-notice-browser-checks.mjs'
import { voiceChecks } from './voice-browser-checks.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const evidenceRoot = process.env.SMOKE_EVIDENCE_DIR || path.join(root, 'docs', 'evidence')
const runsRoot = path.join(root, 'backend', 'data', 'smoke-runs')
const runDir = path.join(runsRoot, `smoke-${Date.now()}-${process.pid}`)
const database = path.join(runDir, 'market.sqlite3')
const candlesFile = path.join(runDir, 'candles.csv')
const captures = path.join(runDir, 'captures')
const chromeProfile = path.join(runDir, 'chrome-profile')
const execFileAsync = promisify(execFile)
const decisionsOnly = process.argv.includes('--decisions-only')
const formingAnalysisOnly = process.argv.includes('--forming-analysis-only')
const botOnly = process.argv.includes('--bot-only')
const voiceOnly = process.argv.includes('--voice-only')
const liveVoice = voiceOnly && process.argv.includes('--live-voice')
const indicatorsOnly = process.argv.includes('--indicators-only')
const sqliteDecisionsOnly = process.argv.includes('--sqlite-decisions-only')
const recordedSqlite = process.argv.includes('--recorded-sqlite')
assert.ok(!recordedSqlite || sqliteDecisionsOnly, '--recorded-sqlite requires --sqlite-decisions-only')
const intervalsOnly = process.argv.includes('--intervals-only')
const chatOnly = process.argv.includes('--chat-only')
const chatComparisonOnly = process.argv.includes('--chat-comparison-only')
const strategyOnly = process.argv.includes('--strategy-only')
const backtestsOnly = process.argv.includes('--backtests-only')
const layoutOnly = process.argv.includes('--layout-only')
const chartOnly = process.argv.includes('--chart-only')
const runningChart = process.argv.includes('--running-chart')
const historyOnly = process.argv.includes('--history-only')
const paperOnly = process.argv.includes('--paper-only')
const focused = formingAnalysisOnly || voiceOnly || botOnly || indicatorsOnly || runningChart || chartOnly || sqliteDecisionsOnly || historyOnly || paperOnly || decisionsOnly || intervalsOnly || chatOnly || chatComparisonOnly || strategyOnly || backtestsOnly || layoutOnly
const liveModel = (decisionsOnly || sqliteDecisionsOnly) && process.argv.includes('--live-model')
const started = []
// Preserve the fixture's declared arrival order under concurrent stress sends.
// A single collector's receipts must not be reordered by a browser HTTP pool.
const fixtureAgent = new Agent({ keepAlive: true, maxSockets: 1 })
let chrome
let browserCdp
let pageCdp
let provider
let failed = false
let interrupted = false
process.on('SIGINT', () => { interrupted = true })
process.on('SIGTERM', () => { interrupted = true })

function checkInterrupt() { if (interrupted) throw new Error('SmokeTest interrupted') }
function log(message) { console.log(`[SmokeTest] ${message}`) }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function freePort() {
  const server = createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await new Promise((resolve) => server.close(resolve))
  return port
}

function findPython() {
  if (process.env.SMOKE_PYTHON) return process.env.SMOKE_PYTHON
  const local = 'C:\\Users\\Owner\\AppData\\Local\\Programs\\Python\\Python313\\python.exe'
  return process.platform === 'win32' && existsSync(local) ? local : 'python'
}

function findChrome() {
  if (process.env.SMOKE_CHROME) return process.env.SMOKE_CHROME
  const candidates = process.platform === 'win32'
    ? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
       'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
       'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']
    : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  const found = candidates.find((candidate) => existsSync(candidate))
  if (!found) throw new Error('No installed Chrome/Edge browser found; set SMOKE_CHROME to its path.')
  return found
}

function start(command, args, env, name, cwd = root) {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'] })
  const record = { child, name, output: '' }
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => { record.output = (record.output + chunk.toString()).slice(-12000) })
  }
  child.on('error', (error) => { record.output += `\nProcess error: ${error.message}` })
  started.push(record)
  return child
}

async function runPython(args, timeout = focused ? 15000 : 0) {
  const { stdout } = await execFileAsync(findPython(), args, { cwd: root, maxBuffer: 2_000_000,
    timeout,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
  return stdout.trim()
}

async function waitFor(check, label, timeout = 20000) {
  const startAt = Date.now()
  let last
  while (Date.now() - startAt < timeout) {
    checkInterrupt()
    try { last = await check(); if (last) return last } catch (error) { last = error.message }
    await sleep(200)
  }
  throw new Error(`Timed out waiting for ${label}; last=${JSON.stringify(last)}`)
}

async function ready(url, name) {
  await waitFor(async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(1000) })
    return response.ok
  }, name, 30000)
  log(`${name} ready: ${url}`)
}

function decodePixels(dataUrl) {
  assert.ok(dataUrl.startsWith('data:image/png;base64,'), 'provider received PNG data URL')
  const png = Buffer.from(dataUrl.split(',', 2)[1], 'base64')
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG signature')
  let offset = 8
  let width = 0; let height = 0; let depth = 0; let color = 0
  const imageData = []
  while (offset + 12 <= png.length) {
    const length = png.readUInt32BE(offset)
    const type = png.toString('ascii', offset + 4, offset + 8)
    const chunk = png.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = chunk.readUInt32BE(0); height = chunk.readUInt32BE(4)
      depth = chunk[8]; color = chunk[9]
    }
    if (type === 'IDAT') imageData.push(chunk)
    offset += length + 12
    if (type === 'IEND') break
  }
  assert.ok(width >= 320 && height >= 200, 'chart pixels have readable dimensions')
  assert.equal(depth, 8, 'chart PNG has 8-bit pixels')
  assert.ok(color === 6 || color === 2, `chart PNG color type ${color} is RGB/RGBA`)
  const pixels = inflateSync(Buffer.concat(imageData))
  const channels = color === 6 ? 4 : 3
  assert.equal(pixels.length, height * (1 + width * channels), 'decoded pixel rows')
  assert.ok(new Set(pixels.subarray(0, Math.min(pixels.length, 20000))).size > 8,
    'chart image has varied decoded pixel data')
  return { width, height, decodedBytes: pixels.length, sha256: createHash('sha256').update(png).digest('hex') }
}

function startProvider() {
  const requests = []
  const state = { failNextAnalyst: false }
  const actions = {
    '14:32': ['wait', 'downward', 'accept'],
    '14:33': ['buy', 'upward', 'accept'],
    '14:34': ['sell', 'downward', 'accept'],
    '14:35': ['buy', 'upward', 'reject_unsupported_signal'],
    '14:36': ['close', 'downward', 'accept'],
    '20:59': ['wait', 'downward', 'accept'],
  }
  const server = createServer(async (request, response) => {
    const reply = (status, body, type='application/json') => {
      response.writeHead(status, {'Content-Type':type,'Content-Length':Buffer.byteLength(body),Connection:'keep-alive'}).end(body)
    }
    state.stage = 'received headers'
    if (request.method !== 'POST' || request.url !== '/v1/decisions') {
      reply(404,''); return
    }
    try {
      const chunks = []
      for await (const chunk of request) chunks.push(chunk)
      state.stage = `received ${Buffer.concat(chunks).length} bytes`
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      const parts = Object.fromEntries(payload.input[0].content.map((part) => [part.type, part]))
      const pixels = decodePixels(parts.input_image.image_url)
      state.stage = 'decoded PNG'
      const data = parts.input_json.data
      const count = (v) => 1 + (v && typeof v === 'object' ? Object.values(v).reduce((n,x) => n+count(x),0) : 0)
      assert.ok(count(data) <= 10000, 'provider JSON stays within 10,000 values')
      assert.ok(Buffer.byteLength(JSON.stringify(data)) <= 256*1024, 'provider JSON stays within byte limit')
      const snapshot = data.snapshot ?? data
      assert.ok(snapshot.candles.length <= 200, 'analysis contains at most 200 frozen candles')
      assert.equal(snapshot.symbol, 'AAPL')
      assert.equal(snapshot.cutoff, snapshot.candles.at(-1).timestamp)
      const minute = snapshot.cutoff.slice(11, 16)
      const signal = snapshot.python_crossover.signal
      const held = snapshot.paper_position.shares > 0
      const expected = sqliteDecisionsOnly || botOnly
        ? [signal === 'upward' && !held ? 'buy' : signal === 'downward' && held ? 'close' : held ? 'hold' : 'wait', signal, 'accept']
        : actions[minute]
      assert.ok(expected, `known cutoff ${minute}`)
      const reviewer = payload.questions.length === 1 && payload.questions[0].name === 'verdict'
      assert.deepEqual(payload.questions.map((item) => item.name), reviewer
        ? ['verdict'] : ['action', 'crossover', 'evidence'])
      if (reviewer) {
        assert.equal(data.analyst_answers.find((item) => item.name === 'action').choice, expected[0])
      }
      requests.push({ minute, reviewer, symbol: snapshot.symbol, cutoff: snapshot.cutoff,
        snapshot_id: snapshot.snapshot_id, candleCount:snapshot.candles.length, pixels })
      if (!reviewer && state.failNextAnalyst) {
        state.failNextAnalyst = false
        reply(503,'Offline provider failure fixture','text/plain')
        return
      }
      const answers = reviewer
        ? [{ type: 'choice', name: 'verdict', choice: expected[2] }]
        : [{ type: 'choice', name: 'action', choice: expected[0], probability: minute === '14:33' ? 0.91 : 0.82 },
           { type: 'choice', name: 'crossover', choice: expected[1] },
           { type: 'choice', name: 'evidence', choice: 'sufficient' }]
      reply(200,JSON.stringify({ model: 'smoke-model', answers }))
      state.stage = 'returned answers'
    } catch (error) {
      state.error = error.message
      reply(500,'Smoke provider assertion failed','text/plain')
    }
  })
  server.on('clientError',(error,socket)=> {
    if (error.code==='ECONNRESET') state.clientResets=(state.clientResets ?? 0)+1
    else state.error=`HTTP parser: ${error.code}`
    socket.destroy()
  })
  server.smokeState = state
  return { server, requests, state }
}

class CDP {
  constructor(url) {
    this.socket = new WebSocket(url)
    this.pending = new Map()
    this.nextId = 1
  }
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
      this.pending.delete(message.id)
      clearTimeout(pending.timer)
      if (message.error) pending.reject(new Error(message.error.message))
      else pending.resolve(message.result)
    })
  }
  send(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`Browser command timed out: ${method}`))
      }, 15000)
      this.pending.set(id, { resolve, reject, timer })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }
  close() { this.socket.close() }
}

async function evaluate(expression) {
  const result = await pageCdp.send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true,
  })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
  return result.result.value
}

async function value(selector) {
  return evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent?.trim() ?? null`)
}

async function fill(selector, text) {
  await revealWorkspace(`document.querySelector(${JSON.stringify(selector)})`)
  const found = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    for(let parent=el.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
    el.value = ${JSON.stringify(String(text))};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true })); return true })()`)
  assert.ok(found, `field ${selector} exists`)
}

async function clickButton(label) {
  const expression = `[...document.querySelectorAll('button')].find(item=>item.textContent.trim() === ${JSON.stringify(label)})`
  await revealWorkspace(expression)
  if (label === 'Apply strategy preview') {
    const info = `document.querySelector('[data-feature-help="sma-strategy"] .feature-info-toggle')`
    if (await evaluate(`${info}?.getAttribute('aria-expanded')==='true'`)) {
      await clickVisible(info, 'close strategy information before Apply')
      await waitFor(()=>evaluate(`!document.querySelector('#feature-help-sma-strategy')`),'strategy information closed before Apply')
    }
  }
  await clickVisible(expression, `enabled button ${label}`)
}

// Route through the visible five-menu bar and sub-tabs before operating a mounted tool.
async function revealWorkspace(expression) {
  const route = await evaluate(`(()=>{const el=${expression}; const view=el?.closest('[data-workspace-menu]');
    return view ? {menu:view.dataset.workspaceMenu,tab:view.dataset.workspaceTab} : null})()`)
  if (!route) return
  const trigger = `document.querySelector('[data-testid="workspace-menu-${route.menu}"]')`
  if (!await evaluate(`${trigger}?.getAttribute('aria-expanded') === 'true'`)) await clickVisible(trigger,'workspace menu')
  if (route.tab) {
    const tab = `document.querySelector('[data-testid="workspace-tab-${route.menu}-${route.tab}"]')`
    if (!await evaluate(`${tab}?.getAttribute('aria-selected') === 'true'`)) await clickVisible(tab,'workspace tab')
  }
  if (await evaluate(`Boolean((${expression})?.closest('.voice-panel[hidden]'))`)) {
    await clickVisible(`document.querySelector('[data-testid="chat-voice-toggle"]')`,'live voice options')
  }
}

async function clickVisible(expression, label) {
  const point = await evaluate(`(async() => { const el = ${expression};
    if (!el || el.disabled) return null;
    for(let parent=el.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
    el.scrollIntoView({ block: 'center' });
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const r = el.getBoundingClientRect(), x=r.x+r.width/2,y=r.y+r.height/2;
    return r.width>0 && r.height>0 && el.contains(document.elementFromPoint(x,y)) ? {x,y} : null; })()`)
  assert.ok(point, `${label} is visible and receives the pointer`)
  await pageCdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x,
    y: point.y, button: 'left', clickCount: 1 })
  await pageCdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x,
    y: point.y, button: 'left', clickCount: 1 })
}

async function waitText(selector, expected, timeout = 15000) {
  // Preview details now live in the existing user-operated information control.
  if (/^\[data-testid="strategy-(pair|signal|action|markers)"\]$/.test(selector)) {
    const toggle = `document.querySelector('[data-feature-help="sma-strategy"] .feature-info-toggle')`
    await revealWorkspace(toggle)
    if (!await evaluate(`${toggle}.getAttribute('aria-expanded')==='true'`)) {
      await clickVisible(toggle, 'strategy information')
    }
  }
  return waitFor(async () => {
    const seen = await value(selector)
    return seen?.includes(expected) ? seen : false
  }, `${selector} contains ${expected}`, timeout)
}

async function waitExactText(selector,expected,timeout=15000) {
  return waitFor(async()=>(await value(selector))===expected,`${selector} equals ${expected}`,timeout)
}

async function state() {
  return JSON.parse(await runPython(['-m', 'backend.smoke_state', '--database', database]))
}

async function appendCandle(minute, close) {
  const previous = { 33: 9, 34: 13, 35: 8, 36: 14, 37: 7 }[minute]
  const high = Math.max(previous, close) + 1
  const low = Math.min(previous, close) - 1
  await fs.appendFile(candlesFile,
    `2026-11-09T14:${minute}:00Z,${previous},${high},${low},${close},100\n`)
  log(`Delivered completed TEST DATA candle 14:${minute} close ${close}`)
}

async function chromeReady() {
  const portFile = path.join(chromeProfile, 'DevToolsActivePort')
  const content = await waitFor(async () => existsSync(portFile)
    ? fs.readFile(portFile, 'utf8') : false, 'Chrome debugging port', 15000)
  const [port, browserPath] = content.trim().split(/\r?\n/)
  browserCdp = new CDP(`ws://127.0.0.1:${port}${browserPath}`)
  await browserCdp.open()
  return Number(port)
}

async function stopChild(record) {
  const child = record.child
  if (!child || child.exitCode !== null) return
  child.kill()
  await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(3000)])
  if (child.exitCode === null && process.platform === 'win32') {
    await execFileAsync('taskkill', ['/PID', String(child.pid), '/T', '/F']).catch(() => {})
  }
}

async function cleanup() {
  log('Cleaning up owned test services, browser and disposable files')
  fixtureAgent.destroy()
  if (pageCdp) pageCdp.close()
  if (browserCdp) {
    await browserCdp.send('Browser.close').catch(() => {})
    browserCdp.close()
  }
  if (chrome && chrome.exitCode === null) {
    await stopChild({ child: chrome })
  }
  for (const record of [...started].reverse()) await stopChild(record)
  if (provider) await new Promise((resolve) => provider.close(resolve))
  if (!failed) {
    const relative = path.relative(runsRoot, runDir)
    assert.ok(relative.startsWith('smoke-') && !relative.includes('..') && !path.isAbsolute(relative),
      'temporary cleanup stays inside backend/data/smoke-runs')
    await fs.rm(runDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 })
  } else {
    log(`Failure artifacts retained at ${runDir}`)
  }
  log('Test cleanup complete')
}

async function openBrowser(frontendUrl,onEvent=null) {
  const chromePath=findChrome()
  chrome = spawn(chromePath, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0', '--autoplay-policy=no-user-gesture-required',
    `--user-data-dir=${chromeProfile}`, '--window-size=1400,1000', 'about:blank'],
  { cwd: root, windowsHide: true, stdio: 'ignore' })
  const debugPort = await chromeReady()
  const targetResponse = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent('about:blank')}`,
    { method: 'PUT' })
  assert.ok(targetResponse.ok, 'Chrome target opens')
  const target = await targetResponse.json()
  pageCdp = new CDP(target.webSocketDebuggerUrl)
  await pageCdp.open()
  pageCdp.onEvent=onEvent
  await pageCdp.send('Page.enable')
  await pageCdp.send('Runtime.enable')
  await pageCdp.send('Page.navigate',{url:frontendUrl})
  await waitText('[data-testid="paper-cash"]', '$100000.00', 30000)
  log('Real Chrome opened the Vue dashboard with a page-only $100,000 account')
}

async function main() {
  if (runningChart) {
    await fs.mkdir(runDir,{recursive:true})
    const url='http://127.0.0.1:5173/'
    await ready(url,'Existing Vue/Vite')
    await ready(url+'api/health','Existing proxied FastAPI')
    const exceptions=[]
    await openBrowser(url,({method,params})=>{
      if(method==='Runtime.exceptionThrown') exceptions.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text)
    })
    await runningChartChecks({evaluate,pageCdp,fill,clickButton,waitFor,waitText,value,runPython,
      database:path.join(root,'backend','data','market.db'),evidenceRoot,log,exceptions})
    return
  }
  if (!focused) {
    log(await runPython(['-B','-m','backend.check_stream_lifecycle']))
    log(await runPython(['-m', 'backend.check_continuous']))
    log(await runPython(['-m', 'backend.check_recent_history']))
    log(await runPython(['-m', 'backend.check_provider_failures']))
  }
  assert.ok(existsSync(path.join(root, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js')),
    'Vite is installed from the existing frontend lockfile')
  await fs.mkdir(runDir, { recursive: true })
  await fs.writeFile(candlesFile, [
    'timestamp,open,high,low,close,volume',
    '2026-11-09T14:30:00Z,9,11,9,10,100',
    '2026-11-09T14:31:00Z,10,13,10,12,100',
    '2026-11-09T14:32:00Z,12,12,8,9,100',
    '',
  ].join('\n'))
  if (decisionsOnly) {
    const rows = ['timestamp,open,high,low,close,volume']
    for (let day=9;day<=13;day++) for (let minute=0;minute<390;minute++) {
      const timestamp = new Date(Date.UTC(2026,10,day,14,30+minute)).toISOString().replace('.000Z','Z')
      rows.push(`${timestamp},10,13,8,${minute%2 ? 9 : 12},100`)
    }
    await fs.writeFile(candlesFile,rows.join('\n')+'\n')
  }
  if (botOnly) log(await runPython(['-B','-m','backend.bot_fixture','--database',database]))
  else if (sqliteDecisionsOnly || indicatorsOnly) log(await runPython(['-m','backend.decision_sqlite_fixture','--database',database,...(recordedSqlite ? ['--recorded'] : [])], recordedSqlite ? 60000 : 15000))
  else await runPython(['-m', 'backend.smoke_fixture', '--database', database, ...((paperOnly || !focused) ? ['--paper-ticker'] : [])])
  if (voiceOnly) log(await runPython(['-B','-m','backend.voice_fixture','--database',database]))
  if (backtestsOnly || !focused) {
    await runPython(['-c', `from backend.check_backtests import fixture; from backend.yahoo_history import save_bars; from pathlib import Path; from datetime import timedelta; from backend.check_backtests import START; config,dataset=fixture(); bars=[{k:b[k] for k in ('timestamp','open','high','low','close','volume')} for b in dataset['bars']]; bars.extend(dict(timestamp=(START+timedelta(minutes=i)).isoformat().replace('+00:00','Z'),open=8,high=8,low=8,close=8,volume=100) for i in range(7,57)); save_bars(Path(${JSON.stringify(database)}),'BTST',bars,START+timedelta(days=1))`])
  }
  const initial = await state().catch(() => null)
  if (!sqliteDecisionsOnly) assert.equal(initial, null, 'account is initialized only by the backend')
  const backendPort = await freePort()
  const frontendPort = await freePort()
  const providerHarness = startProvider()
  provider = providerHarness.server
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve))
  const providerPort = provider.address().port
  const backendEnv = {
    MARKET_DATABASE: database, MARKET_CANDLE_FILE: candlesFile,
    DECISION_CAPTURE_DIR: captures, MARKET_LIVE_FEED: '0', MARKET_PAPER_FIXTURE: '1',
    PAPER_STARTING_CASH: '1000', DECISION_PROVIDER: 'test',
    CHAT_PROVIDER: 'test',
    OPENAI_BASE_URL: `http://127.0.0.1:${providerPort}/v1`, OPENAI_API_KEY: '',
    PYTHONDONTWRITEBYTECODE: '1',
  }
  if (liveModel) {
    assert.ok(process.env.OPENAI_API_KEY,'live model requires a privately loaded OPENAI_API_KEY')
    Object.assign(backendEnv,{DECISION_PROVIDER:'openai',OPENAI_BASE_URL:'https://api.openai.com/v1',OPENAI_API_KEY:process.env.OPENAI_API_KEY})
  }
  if(liveVoice) {
    assert.ok(process.env.OPENAI_API_KEY,'Real voice test requires a privately loaded OPENAI_API_KEY')
    Object.assign(backendEnv,{OPENAI_API_KEY:process.env.OPENAI_API_KEY,VOICE_BASE_URL:'https://api.openai.com/v1',VOICE_MODEL:process.env.VOICE_MODEL||'gpt-live-1'})
  }
  if (sqliteDecisionsOnly || indicatorsOnly) Object.assign(backendEnv,{MARKET_CANDLE_FILE:'',MARKET_PAPER_FIXTURE:'0',MARKET_MANUAL_TEST_FEED:'1',MARKET_TEST_FEED:'0'})
  if (botOnly) Object.assign(backendEnv,{MARKET_CANDLE_FILE:'',MARKET_PAPER_FIXTURE:'1',MARKET_MANUAL_TEST_FEED:'1',MARKET_TEST_FEED:'0',MARKET_BOT_FIXTURE:'1'})
  const launchBackend = () => start(findPython(), ['-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1',
    '--port', String(backendPort)], backendEnv, 'FastAPI')
  let appBackend = launchBackend()
  const restartBackend = async () => {
    await stopChild({ child: appBackend })
    appBackend = launchBackend()
    await ready(`http://127.0.0.1:${backendPort}/api/health`, 'Restarted backtest FastAPI')
  }
  start(process.execPath, [path.join(root, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js'),
    '--host', '127.0.0.1', '--port', String(frontendPort), '--strictPort'],
  { VITE_BACKEND_URL: `http://127.0.0.1:${backendPort}` }, 'Vue/Vite', path.join(root, 'frontend'))
  const frontendUrl = `http://127.0.0.1:${frontendPort}/`
  await ready(`http://127.0.0.1:${backendPort}/api/health`, 'FastAPI')
  await ready(frontendUrl, 'Vue/Vite')

  await openBrowser(frontendUrl)
  if (voiceOnly) {
    let speech=[]
    if(liveVoice) {
      const generated=await execFileAsync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(root,'scripts','make-voice-audio.ps1'),'-OutputDirectory',runDir],{cwd:root,windowsHide:true,timeout:20000})
      log(generated.stdout.trim())
      speech=await Promise.all([0,1].map(async i=>(await fs.readFile(path.join(runDir,`question-${i}.wav`))).toString('base64')))
    }
    await voiceChecks({evaluate,pageCdp,clickButton,fill,waitFor,waitText,runPython,database,evidenceRoot,log,liveVoice,speech})
    return
  }
  if (botOnly) {
    await botChecks({evaluate,fill,clickButton,waitFor,waitText,value,pageCdp,runPython,database,evidenceRoot,restartBackend,harness:providerHarness,log})
    return
  }
  if (chartOnly) {
    await chartScaleChecks({evaluate,pageCdp,clickButton,waitFor,evidenceRoot,log})
    return
  }
  if (sqliteDecisionsOnly || indicatorsOnly) {
    if (indicatorsOnly) await indicatorDeletionChecks({evaluate,fill,clickButton,waitFor,waitText,pageCdp,state,runPython,database,evidenceRoot,log})
    if (indicatorsOnly) return
    await sqliteDecisionChecks({evaluate,fill,clickButton,waitFor,waitText,value,pageCdp,
      runPython,database,evidenceRoot,log,liveModel,recordedSqlite,decodePixels,harness:providerHarness})
    log(`PASS SQLite-backed Decision API through Chrome; model=${liveModel ? 'real' : 'offline stub'}; production unchanged`)
    return
  }
  if (paperOnly) {
    await paperSessionChecks({ evaluate, fill, clickButton, waitFor, waitText, value, pageCdp,
      state, appendCandle, evidenceRoot, database, runPython, log })
    return
  }
  if (layoutOnly || !focused) {
    await workspaceLayoutChecks({ evaluate, pageCdp, fill, clickButton, waitFor, waitText, value, state, evidenceRoot, log, exerciseIndicators: layoutOnly })
    await chartScaleChecks({evaluate,pageCdp,clickButton,waitFor,evidenceRoot,log})
    await featureHelpChecks({evaluate,pageCdp,fill,clickButton,waitFor,waitText,state,evidenceRoot,log,harness:providerHarness})
    await marketNoticeChecks({evaluate,pageCdp,clickButton,waitFor,waitText,evidenceRoot,log})
    if (layoutOnly) { log('PASS focused Draft A workspace and indicator controls'); return }
  }
  if (backtestsOnly || !focused) {
    await backtestChecks({ evaluate, fill, clickButton, waitFor, waitText, value, pageCdp, runPython, database, root, evidenceRoot, restartBackend, log })
    if (backtestsOnly) { log('PASS focused backtest performance workspace'); return }
  }
  if (intervalsOnly) {
    await continuousSessionChecks()
    log('PASS focused interval loading and live continuity; no model calls, benchmark or automation regression')
    return
  }
  if (formingAnalysisOnly) {
    await formingAnalysisChecks(providerHarness)
    return
  }
  if (decisionsOnly) {
    await chartAnalysisChecks(providerHarness)
    log(`PASS focused ${liveModel ? 'LIVE model' : 'offline'} chart analysis; unrelated replay, automation and scale regressions not run`)
    return
  }
  if (chatOnly) {
    await chatChecks(providerHarness)
    log('PASS focused SDK chat: rule explanation, unclear-request clarification, stale-response rejection, chart assessment, tool failure, and synchronized chart result')
    return
  }
  if (chatComparisonOnly) {
    await chatComparisonChecks(providerHarness)
    log('PASS conversation comparison and New chat isolation through the running interface')
    return
  }
  if (strategyOnly) {
    await strategyChecks(providerHarness)
    log('PASS shared Python SMA/crossover: chart, strategy preview and frozen assessment agree; stale response rejected; zero orders')
    return
  }
  if (historyOnly) {
    await continuousSessionChecks()
    log('PASS focused company-history browser checks; decision/paper regression not run in this mode')
    return
  }

  await evaluate(`window.__fullChartCanvas=document.querySelector('[data-testid="market-chart"] canvas')`)
  await fill('[aria-label="Select dashboard mode"]', 'replay')
  await waitFor(async () => value('[aria-label="Select saved symbol"]'), 'recorded-session selector')
  await waitFor(async()=>evaluate(`Boolean(document.querySelector('[aria-label="Replay start UTC"]')?.value && document.querySelector('[aria-label="Replay end UTC"]')?.value)`),'loaded recorded-session range')
  await waitFor(async()=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Start Replay' && !b.disabled)`),'ready Replay control')
  await clickButton('Start Replay')
  await waitText('[data-testid="replay-progress"]', 'Complete', 30000)
  await fill('[aria-label="Inspect candle by UTC timestamp"]', '2026-11-09T14:32:00Z')
  await waitText('[data-testid="detail-close"]', '9')
  await seedIndicatorFixtures({evaluate,clickButton,waitFor,waitText},[['Smoke SMA',3]])
  await evaluate(`(async()=>{const list=await fetch('/api/indicators?symbol=AAPL&timeframe=1m').then(r=>r.json());
    const id=list.instances.find(i=>i.name==='Smoke SMA').indicator_id;
    const r=await fetch('/api/indicators/'+id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({settings:{window:2}})});
    if(!r.ok)throw new Error(await r.text());})()`)
  await refreshIndicatorFixtures({evaluate,clickButton,waitFor,waitText})
  await waitText('[aria-label="Indicator values"]', '10.5 price')
  assert.equal((await state()).indicators.find((item) => item.name === 'Smoke SMA').settings.window, 2)
  log('Legacy Replay API fixture changed 3→2; inspector displays (12+9)/2 = 10.5')

  await fill('[aria-label="Select dashboard mode"]', 'live')
  await waitText('[data-testid="paper-cash"]', '$100000.00')
  await waitFor(()=>evaluate(`!document.querySelector('[data-testid="sma-toggle-10"]').disabled`),'ready live SMA grid')
  assert.ok(await evaluate(`document.querySelector('[data-testid="market-chart"] canvas')===window.__fullChartCanvas`),'full Replay/Live retains original chart canvas')
  await seedIndicatorFixtures({evaluate,clickButton,waitFor,waitText},[['Fast SMA',1]])
  await clickButton('Ask about chart')
  await waitText('[data-testid="decision-answer-action"]', 'wait', 30000)
  await waitText('[data-testid="reviewer-verdict"]', 'accept')
  assert.equal((await state()).fills, 0, 'manual chart question creates no fill')
  assert.ok(providerHarness.requests.find((item) => item.minute === '14:32' && !item.reviewer))
  log('Manual chart capture sent decoded PNG and matching AAPL/14:32 snapshot; no fill')

  providerHarness.state.failNextAnalyst = true
  await clickButton('Ask about chart')
  await waitText('[data-testid="decision-eligibility"]', 'Analyst call failed', 30000)
  assert.equal((await state()).fills, 0, 'provider failure creates no fill')
  log('Provider HTTP 503 produced visible ineligible analysis; no fill')

  await paperSessionChecks({ evaluate, fill, clickButton, waitFor, waitText, value, pageCdp,
    state, appendCandle, evidenceRoot, database, runPython, log })
  await decisionApiChecks({evaluate,fill,clickButton,waitText,waitFor,pageCdp,restartBackend,evidenceRoot,log})
  await continuousSessionChecks()
  // The new twenty-preset UI suite has its own bounded child. Retain the
  // existing SQLite Decision timeout rather than folding extra work into it.
  for (const [option, timeout] of [['--indicators-only',180000],['--sqlite-decisions-only',120000],['--bot-only',180000],['--voice-only',180000]]) {
    const result = await execFileAsync(process.execPath,[path.join(root,'scripts','smoke-test.mjs'),option],
      {cwd:root,env:{...process.env,OPENAI_API_KEY:''},timeout,maxBuffer:2_000_000,windowsHide:true})
    log(result.stdout.trim())
  }
  log(`PASS browser=Chrome backend=FastAPI UI=Vue SQLite=isolated provider=stubbed calls=${providerHarness.requests.length}`)
}

async function strategyChecks(harness) {
  // Retain the actual native socket so a labeled constructed update can exercise
  // the normal candle listener without a real market feed or provider request.
  await evaluate(`window.__strategyListen=WebSocket.prototype.addEventListener;
    WebSocket.prototype.addEventListener=function(type,...args){
      if(type==='message' && this.url.includes('/ws/candles'))window.__strategySocket=this;
      return window.__strategyListen.call(this,type,...args);
    }`)
  await evaluate(`window.__signalFetch=window.fetch;window.fetch=async(...args)=>{
    const response=await window.__signalFetch(...args);
    // CSV fixtures disable live transport. Enable only the frontend connection
    // branch so its real listener can receive our explicitly constructed event.
    // The backend remains offline and closes the native connection normally.
    if(String(args[0]).includes('/api/history?')){
      const history=await response.clone().json();
      return new Response(JSON.stringify({...history,live_feed_enabled:true}),{status:response.status,headers:response.headers});
    }
    if(String(args[0]).includes('/api/strategy-signals') && response.ok){
      window.__signalBody=JSON.parse(args[1].body);window.__signalResult=await response.clone().json();
    }
    return response;
  }`)
  await evaluate(`window.__strategyLabels=[]; const draw=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
      if(String(text).startsWith('SMA '))window.__strategyLabels.push(String(text));
      return draw.call(this,text,...args)
    }`)
  await seedIndicatorFixtures({evaluate,clickButton,waitFor,waitText},[['Strategy fast',1],['Strategy slow',2],['Unselected SMA',3]])
  const ids=await evaluate(`Object.fromEntries([...document.querySelector('[aria-label="Fast SMA"]').options].filter(o=>o.value).map(o=>[o.textContent.split(' · ')[0],o.value]))`)
  await fill('[aria-label="Fast SMA"]',ids['Strategy fast'])
  await fill('[aria-label="Slow SMA"]',ids['Strategy slow'])
  await fill('[aria-label="Strategy order size"]','2')
  await clickButton('Apply strategy preview')
  await waitText('[data-testid="strategy-pair"]','Strategy fast (1) / Strategy slow (2)')
  await waitText('[data-testid="strategy-signal"]','crossover downward')
  await waitText('[data-testid="strategy-action"]','Strategy preview: wait')
  await waitText('[data-testid="strategy-markers"]','markers: 1')
  await waitFor(async()=>evaluate(`window.__strategyLabels.includes('SMA downward')`),'painted downward chart marker')
  const strategyInfo = `document.querySelector('[data-feature-help="sma-strategy"] .feature-info-toggle')`
  await clickVisible(strategyInfo, 'close strategy information')
  await waitFor(()=>evaluate(`!document.querySelector('#feature-help-sma-strategy')`),'strategy information closed before compact measurement')
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const compactHeight = await evaluate(`document.querySelector('.strategy-panel').getBoundingClientRect().height`)
  assert.equal(await evaluate(`document.querySelector('.strategy-panel').lastElementChild.matches('.strategy-form') && !document.querySelector('[data-testid="strategy-pair"]')`),true,'preview details are absent from the normal panel')
  await fill('[aria-label="Fast SMA"]',ids['Strategy slow'])
  await fill('[aria-label="Slow SMA"]',ids['Strategy fast'])
  await clickButton('Apply strategy preview')
  await waitText('[data-testid="strategy-error"]','Fast SMA length must be smaller')
  assert.equal(await evaluate(`Boolean(document.querySelector('.strategy-form [data-testid="strategy-error"]')) && document.querySelector('.strategy-form').lastElementChild.textContent==='Apply strategy preview'`),true,'invalid setup stays visible above Apply')
  await waitText('[data-testid="strategy-pair"]','Strategy fast (1) / Strategy slow (2)')
  await fill('[aria-label="Fast SMA"]',ids['Strategy fast'])
  await fill('[aria-label="Slow SMA"]',ids['Strategy slow'])
  await clickButton('Apply strategy preview')
  await appendCandle(33,13)
  await clickButton('Latest · UTC')
  await waitText('[data-testid="detail-close"]','13')
  await waitFor(()=>evaluate(`window.__signalResult?.points?.at(-1)?.signal==='upward'`),'updated completed-candle crossover')
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
  const updatedCompactHeight = await evaluate(`document.querySelector('.strategy-panel').getBoundingClientRect().height`)
  assert.ok(Math.abs(updatedCompactHeight-compactHeight)<1,`new candle/signal does not change compact strategy panel height (${compactHeight} → ${updatedCompactHeight})`)
  await waitText('[data-testid="strategy-signal"]','crossover upward')
  await waitText('[data-testid="strategy-action"]','buy 2 shares')
  const agreement=await evaluate(`(async()=>{
    const request=window.__signalBody;const points=window.__signalResult.points;
    const listed=await (await fetch('/api/indicators?symbol=AAPL&timeframe=1m')).json();
    const last=points.at(-1);
    const response=await fetch('/api/decision-snapshots',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      symbol:'AAPL',timeframe:'1m',cutoff:request.candles.at(-1).timestamp,candles:request.candles,fast_id:request.fast_id,slow_id:request.slow_id
    })});
    if(!response.ok)throw new Error(await response.text());
    const snapshot=await response.json();
    return {shared:[last.signal,last.fastValue,last.slowValue],
      chart: [listed.instances.find(i=>i.indicator_id===Number(request.fast_id)).values.at(-1).value,listed.instances.find(i=>i.indicator_id===Number(request.slow_id)).values.at(-1).value],
      frozen:[snapshot.python_crossover.signal,snapshot.python_crossover.current.fast,snapshot.python_crossover.current.slow],pair:snapshot.sma_pair};
  })()`)
  assert.deepEqual(agreement.shared,['upward',13,11])
  assert.deepEqual(agreement.chart,[13,11])
  assert.deepEqual(agreement.frozen,agreement.shared,'chart, preview, and frozen assessment share Python math and the explicit 1/2 pair')
  assert.deepEqual(agreement.pair,{fast_id:Number(ids['Strategy fast']),slow_id:Number(ids['Strategy slow'])})
  await waitText('[data-testid="strategy-markers"]','markers: 2')
  await waitFor(async()=>evaluate(`window.__strategyLabels.includes('SMA upward')`),'painted upward chart marker')
  await fill('[aria-label="Strategy order size"]','1000000')
  await clickButton('Apply strategy preview')
  await waitText('[data-testid="strategy-action"]','cash does not cover')
  await fill('[aria-label="Strategy order size"]','2')
  await clickButton('Apply strategy preview')
  await waitText('[data-testid="strategy-action"]','buy 2 shares')
  const evidence=path.join(evidenceRoot,`sma-strategy-step2-${Date.now()}`)
  await fs.mkdir(evidence,{recursive:true})
  await clickVisible(strategyInfo, 'close strategy information for compact view')
  await waitFor(()=>evaluate(`!document.querySelector('#feature-help-sma-strategy')`),'strategy information closed for screenshot')
  assert.equal(await evaluate(`Boolean(document.querySelector('[data-testid="strategy-pair"]'))`),false)
  await evaluate(`document.querySelector('.strategy-panel').scrollIntoView({block:'start'});window.scrollTo(0,0)`)
  const shot=await pageCdp.send('Page.captureScreenshot',{format:'png'})
  await fs.writeFile(path.join(evidence,'strategy-preview.png'),Buffer.from(shot.data,'base64'))
  await evaluate(`window.__refreshFetch=window.fetch;window.__refreshReleases=[];
    window.fetch=async(...args)=>{
      const response=await window.__refreshFetch(...args);
      if(String(args[0]).includes('/api/strategy-signals'))await new Promise(resolve=>window.__refreshReleases.push(resolve));
      return response;
    };
    window.__markerCounts=[];
    window.__markerObserver=new MutationObserver(records=>{
      for(const record of records)window.__markerCounts.push(Number(record.oldValue));
      window.__markerCounts.push(Number(document.querySelector('[data-testid="market-chart"]').dataset.strategyMarkerCount));
    });
    window.__markerObserver.observe(document.querySelector('[data-testid="market-chart"]'),{
      attributes:true,attributeFilter:['data-strategy-marker-count'],attributeOldValue:true
    });
    window.__refreshLines=document.querySelector('[data-testid="market-chart"]').dataset.indicatorIds;
    window.__dispatchStrategyUpdate=()=>window.__strategySocket.dispatchEvent(new MessageEvent('message',{
      data:JSON.stringify({type:'candle',symbol:'AAPL',interval:'1m',source:'TEST DATA: constructed CSV candle update',
        feed_status:'disabled',candle:window.__signalBody.candles.at(-1),completion:window.__signalBody.status.at(-1)})
    }));
    window.__dispatchStrategyUpdate()`)
  await waitFor(()=>evaluate(`window.__refreshReleases.length>0`),'same-chart refresh response held')
  await waitText('[data-testid="strategy-action"]','Waiting for shared Python signals')
  await waitText('[data-testid="strategy-markers"]','Last verified markers')
  assert.equal(await evaluate(`document.querySelector('[data-testid="market-chart"]').dataset.strategyMarkerCount`),'2','last verified arrows remain rendered while fresh signals are pending')
  assert.equal(await evaluate(`document.querySelector('[data-testid="market-chart"]').dataset.indicatorIds===window.__refreshLines`),true,'SMA lines remain selected through the update')
  await evaluate(`window.fetch=window.__refreshFetch;window.__refreshReleases.forEach(resolve=>resolve())`)
  await waitText('[data-testid="strategy-action"]','buy 2 shares')
  assert.equal(await evaluate(`window.__markerCounts.includes(0)`),false,'no intermediate frame clears the marker renderer during a same-chart refresh')
  await evaluate(`window.fetch=async(...args)=>{
    if(String(args[0]).includes('/api/strategy-signals'))return new Response(JSON.stringify({detail:'Constructed signal outage'}),{status:503,headers:{'Content-Type':'application/json'}});
    return window.__refreshFetch(...args);
  };window.__dispatchStrategyUpdate()`)
  await waitText('[data-testid="strategy-action"]','Constructed signal outage')
  assert.equal(await evaluate(`document.querySelector('[data-testid="market-chart"]').dataset.strategyMarkerCount`),'2','failed refresh preserves historical arrows, not an action')
  await evaluate(`window.fetch=window.__refreshFetch;window.__dispatchStrategyUpdate()`)
  await waitText('[data-testid="strategy-action"]','buy 2 shares')
  const continuity=await evaluate(`({counts:window.__markerCounts,rendered:Number(document.querySelector('[data-testid="market-chart"]').dataset.strategyMarkerCount),lines:window.__refreshLines,source:'Constructed native WebSocket candle event from CSV fixture; not Yahoo evidence'})`)
  assert.equal(continuity.counts.includes(0),false)
  await fs.writeFile(path.join(evidence,'marker-refresh.json'),JSON.stringify(continuity,null,2))
  await evaluate(`window.__markerObserver.disconnect();WebSocket.prototype.addEventListener=window.__strategyListen`)
  await evaluate(`window.__lateSignalFetch=window.fetch;window.fetch=async(...args)=>{
    const response=await window.__lateSignalFetch(...args);
    if(String(args[0]).includes('/api/strategy-signals'))await new Promise(resolve=>window.__releaseSignal=resolve);
    return response;
  }`)
  await fill('[aria-label="Strategy order size"]','3')
  await clickButton('Apply strategy preview')
  await waitFor(async()=>evaluate(`typeof window.__releaseSignal==='function'`),'delayed shared signal response')
  await fill('[aria-label="Select chart timeframe"]','5m')
  await evaluate(`window.fetch=window.__lateSignalFetch;window.__releaseSignal()`)
  await waitText('[data-testid="strategy-pair"]','No valid strategy pair')
  await waitText('[data-testid="strategy-markers"]','markers: 0')
  assert.equal(await evaluate(`document.querySelector('[data-testid="market-chart"]').dataset.strategyMarkerCount`),'0','switching intervals clears the renderer and discards late old responses')
  await evaluate(`window.__strategyCanvas=document.querySelector('[data-testid="market-chart"] canvas')`)
  await fill('[aria-label="Select dashboard mode"]','replay')
  await waitFor(async()=>evaluate(`Boolean(document.querySelector('[aria-label="Replay start UTC"]')?.value)`),'Replay selection loaded')
  await fill('[aria-label="Select dashboard mode"]','live')
  await fill('[aria-label="Select chart timeframe"]','1m')
  await waitText('[data-testid="strategy-action"]','buy 3 shares')
  const chartState=await evaluate(`(()=>{const el=document.querySelector('[data-testid="market-chart"]');const r=el.getBoundingClientRect();return {same:el.querySelector('canvas')===window.__strategyCanvas,width:r.width,height:r.height}})()`)
  assert.equal(chartState.same,true,'Replay/Live preserves the chart canvas DOM')
  assert.ok(chartState.width>600 && chartState.height>=460 && chartState.height<=760,'chart remains within the layout bounds')
  const account=await state()
  assert.deepEqual([account.cash,account.shares,account.orders,account.fills],[null,0,0,0])
  assert.equal(harness.requests.length,0,'preview makes no model calls')
  log(`Shared Python: explicit 1/2 pair ignores third SMA; chart and frozen assessment both return upward/13/11; UI shows buy 2. Invalid reverse pair/cash/stale response guards pass. Arrows painted; no trades. Evidence: ${evidence}`)
}

async function chatComparisonChecks(harness) {
  const evidence = path.join(evidenceRoot, `chat-comparison-${Date.now()}`)
  await fs.mkdir(evidence, {recursive:true})
  const observations = []
  const lastText = () => evaluate(`[...document.querySelectorAll('[data-testid="chat-assistant-message"]')].at(-1).textContent`)
  const lastResult = () => evaluate(`JSON.parse([...document.querySelectorAll('[data-testid="chat-assistant-message"]')].at(-1).querySelector('.chat-tool-record p:last-child code').textContent)`)
  const screenshot = async (name, target='.chat-panel') => {
    await revealWorkspace(`document.querySelector(${JSON.stringify(target)})`)
    await evaluate(`document.querySelector('[data-testid="chat-messages"]').scrollTop=100000; document.querySelector(${JSON.stringify(target)}).scrollIntoView({block:'start'})`)
    await evaluate(`window.scrollTo(0,0)`)
    const shot = await pageCdp.send('Page.captureScreenshot', {format:'png'})
    await fs.writeFile(path.join(evidence, `${name}.png`), Buffer.from(shot.data, 'base64'))
  }
  const send = async (question, count) => {
    await fill('[aria-label="Chat message"]', question)
    await waitFor(async()=>evaluate(`!document.querySelector('[data-testid="chat-send"]').disabled`),'Send ready')
    await clickButton('Send')
    await waitFor(async()=>evaluate(`document.querySelectorAll('[data-testid="chat-assistant-message"]').length===${count}`),'assistant response',30000)
    observations.push({question,text:await lastText(),result:await lastResult()})
  }
  await seedIndicatorFixtures({evaluate,clickButton,waitFor,waitText},[['Fast SMA',1],['Slow SMA',2]])
  await send('What does WAIT mean in this app?',1)
  assert.equal(harness.requests.length,0)
  assert.match(await lastText(), /wait.*no shares.*no upward crossover/i)
  await screenshot('01-wait-rule')

  await send("Run the decision on the chart I'm looking at. What do you recommend?",2)
  const first = await lastResult()
  assert.deepEqual([first.choice,first.probability,first.chart_time,first.data_mode],['wait',0.82,'2026-11-09T14:32:00Z','live'])
  assert.ok((await lastText()).includes('wait with probability 82%'))
  await waitText('[data-testid="decision-answer-action"]','wait')
  await screenshot('02-first-assessment')
  const firstPreview = await evaluate(`document.querySelector('[data-testid="decision-preview"]').src`)

  await appendCandle(33,13)
  await clickButton('Latest · UTC')
  await waitText('[data-testid="detail-close"]','13',30000)
  const comparisonQuestion='Run a new decision for this chart and compare it with the earlier assessment.'
  await send(comparisonQuestion,3)
  const second=await lastResult()
  assert.deepEqual([second.choice,second.probability,second.chart_time],['buy',0.91,'2026-11-09T14:33:00Z'])
  assert.equal(second.previous_assessment.snapshot_id,first.snapshot_id)
  assert.deepEqual(second.previous_assessment.decision,first.decision,'the full earlier tool result is retained')
  const text=await lastText()
  for (const expected of [first.chart_time,second.chart_time,'wait with probability 82%','buy with probability 91%']) assert.ok(text.includes(expected),expected)
  await waitText('[data-testid="decision-answer-action"]','buy')
  await waitText('[data-testid="decision-cutoff"]',second.chart_time)
  const preview=await evaluate(`document.querySelector('[data-testid="decision-preview"]').src`)
  assert.notEqual(preview,firstPreview,'new capture replaces old chart preview')
  assert.equal(decodePixels(preview).sha256,harness.requests.at(-1).pixels.sha256)
  await screenshot('03-comparison')
  await screenshot('03-new-decision-preview','.decision-capture')
  await evaluate(`[...document.querySelectorAll('[data-testid="chat-assistant-message"]')].at(-1).querySelector('details').open=true`)
  await screenshot('04-comparison-tool')
  assert.equal(harness.requests.length,4,'exactly analyst/reviewer for each of two assessments')

  await clickButton('New chat')
  assert.equal(await evaluate(`document.querySelectorAll('[data-testid="chat-user-message"]').length`),0)
  await send(comparisonQuestion,1)
  assert.equal((await lastResult()).previous_assessment,null)
  assert.ok((await lastText()).includes('No earlier assessment exists for this ticker and data mode in this conversation.'))
  await screenshot('05-new-chat-no-earlier')
  const account=await state()
  assert.deepEqual([account.cash,account.shares,account.orders,account.fills],[null,0,0,0])
  await fs.writeFile(path.join(evidence,'observations.json'),JSON.stringify(observations,null,2))
  log(`Three exact questions in one conversation: rule only; wait/82% at 14:32; buy/91% at 14:33 compared to wait/82% at 14:32; new preview hash matches provider. New chat reports no earlier assessment. Evidence: ${evidence}`)
}

async function chatChecks(harness) {
  await seedIndicatorFixtures({evaluate,clickButton,waitFor,waitText},[['Fast SMA', 1], ['Slow SMA', 2]])
  await waitFor(async () => evaluate(`Boolean(document.querySelector('[aria-label="Chat message"]:not(:disabled)'))`), 'ready assistant chat')

  const assistantCount = () => evaluate(`document.querySelectorAll('[data-testid="chat-assistant-message"]').length`)
  const lastAssistant = () => evaluate(`[...document.querySelectorAll('[data-testid="chat-assistant-message"]')].at(-1)?.textContent ?? ''`)
  const lastTools = () => evaluate(`[...document.querySelectorAll('[data-testid="chat-assistant-message"]')].at(-1)?.querySelector('.chat-tool-record')?.textContent ?? ''`)
  const decisionCount = async () => Number(await runPython(['-c',
    `import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); print(c.execute('SELECT COUNT(*) FROM decision_records').fetchone()[0])`, database]))
  const send = async (message, expectedCount) => {
    await fill('[aria-label="Chat message"]', message)
    await waitFor(async () => evaluate(`!document.querySelector('[data-testid="chat-send"]').disabled`), 'enabled Send control')
    await clickButton('Send')
    await waitFor(async () => (await assistantCount()) === expectedCount, `assistant message ${expectedCount}`, 30000)
  }

  await revealWorkspace(`document.querySelector('[data-testid="chat-suggestions-toggle"]')`)
  await clickVisible(`document.querySelector('[data-testid="chat-suggestions-toggle"]')`,'question suggestions')
  await clickVisible(`document.querySelector('[data-chat-question="Explain the SMA crossover rules."]')`,'suggested SMA rules question')
  assert.equal(await assistantCount(),0,'choosing a suggestion does not send it')
  await clickButton('Send')
  await waitFor(async()=>(await assistantCount())===1,'manually sent suggested question',30000)
  assert.match(await evaluate(`[...document.querySelectorAll('[data-testid="chat-assistant-message"]')].at(-1).querySelector('p').textContent`), /crossover.*checks/i, 'relevant strategy explanation is visible')
  assert.ok((await lastTools()).includes('explain_decision_rules'), 'rule tool and returned result are expandable')
  assert.ok(!(await lastTools()).includes('assess_current_chart'), 'rule question does not assess the chart')
  assert.equal(harness.requests.length, 0, 'rule explanation makes no decision-provider call')
  assert.equal(await decisionCount(), 0, 'rule explanation creates no assessment record')
  assert.ok((await lastAssistant()).includes('Ticker AAPL') && (await lastAssistant()).includes('2026-11-09T14:32:00Z'),
    'captured ticker and chart time accompany the rule response')
  log('Rule question captured AAPL 14:32, called explain_decision_rules only, returned expandable rules, and created no assessment')

  await send('Should I wait?', 2)
  assert.ok((await lastAssistant()).includes('Would you like the wait rule explained, or should I assess the captured chart?'))
  assert.equal(await lastTools(), '', 'unclear request calls no tool')
  assert.equal(await decisionCount(), 0, 'unclear request creates no assessment')
  log('Unclear “Should I wait?” request asks the required clarification and calls no tool')

  const beforeStaleMessages = await assistantCount()
  await evaluate(`window.__chatOriginalFetch=window.fetch; window.fetch=async(...args)=>{
    const response=await window.__chatOriginalFetch(...args);
    if(String(args[0]).includes('/api/chat')) await new Promise(resolve=>{window.__releaseChatResponse=resolve});
    return response;
  }`)
  await fill('[aria-label="Chat message"]', 'Assess the chart currently on screen.')
  await clickButton('Send')
  await waitFor(async () => evaluate(`typeof window.__releaseChatResponse==='function'`), 'delayed assistant response', 30000)
  assert.equal(harness.requests.length, 2, 'delayed assessment completed one analyst and one reviewer call')
  await fill('[aria-label="Select chart timeframe"]', '5m')
  await evaluate(`window.fetch=window.__chatOriginalFetch; window.__releaseChatResponse()`)
  await waitText('[data-testid="chat-error"]', 'visible chart changed')
  assert.equal(await assistantCount(), beforeStaleMessages, 'stale assessment is not shown in chat')
  assert.equal(await evaluate(`Boolean(document.querySelector('[data-testid="decision-preview"]'))`), false,
    'stale assessment does not update the chart preview')
  log('A completed 1m response released after switching to 5m was discarded before chat or chart display')

  await fill('[aria-label="Select chart timeframe"]', '1m')
  await waitText('[data-testid="detail-close"]', '9')
  await waitFor(async () => evaluate(`Boolean(document.querySelector('[aria-label="Chat message"]:not(:disabled)')) && document.querySelector('[data-testid="ask-about-chart"]')?.disabled===false`), 'completed chart and indicators ready for assessment after returning to 1m',30000)
  await send('Assess the chart currently on screen.', beforeStaleMessages + 1)
  const assessmentText = await lastAssistant()
  assert.ok(assessmentText.includes('AAPL at 2026-11-09T14:32:00Z'))
  assert.ok(assessmentText.includes('wait with probability 82%'))
  assert.ok((await lastTools()).includes('assess_current_chart') && (await lastTools()).includes('"probability": 0.82'))
  assert.ok(assessmentText.includes('choice wait') && assessmentText.includes('probability 82%'))
  await waitText('[data-testid="decision-answer-action"]', 'wait')
  await waitText('[data-testid="decision-cutoff"]', '2026-11-09T14:32:00Z')
  const preview = await evaluate(`document.querySelector('[data-testid="decision-preview"]').src`)
  const latest = JSON.parse(await runPython(['-c',
    `import sqlite3,json,sys; c=sqlite3.connect(sys.argv[1]); c.row_factory=sqlite3.Row; r=c.execute('SELECT image_sha256,answers_json,snapshot_id FROM decision_records ORDER BY rowid DESC LIMIT 1').fetchone(); print(json.dumps(dict(r)))`, database]))
  assert.equal(decodePixels(preview).sha256, latest.image_sha256, 'visible captured preview matches the saved tool result')
  assert.equal(latest.image_sha256, harness.requests.at(-1).pixels.sha256, 'provider, tool record, SQLite, and visible preview use one capture')
  assert.equal(JSON.parse(latest.answers_json).find((item) => item.name === 'action').probability, 0.82)
  log('Assessment displayed AAPL / 14:32 / wait / 82%; tool result, provider image, SQLite record, preview, and decision panel agree')

  const callsBeforeFailure = harness.requests.length
  const previewBeforeFailure = decodePixels(preview).sha256
  await send('Assess the chart tool failure.', beforeStaleMessages + 2)
  assert.ok((await lastAssistant()).includes('I could not assess the captured chart'))
  assert.ok((await lastTools()).includes('assess_current_chart') && (await lastTools()).includes('"status": "error"'))
  assert.equal(harness.requests.length, callsBeforeFailure, 'tool failure is returned without a provider call')
  assert.equal(decodePixels(await evaluate(`document.querySelector('[data-testid="decision-preview"]').src`)).sha256,
    previewBeforeFailure, 'tool failure does not replace the successful chart result')
  await waitText('[data-testid="decision-answer-action"]', 'wait')
  const account = await state()
  assert.deepEqual([account.cash, account.shares, account.orders, account.fills], [null, 0, 0, 0])
  assert.equal(harness.state.error, undefined)
  log('Tool failure is visible in chat/tool trace, leaves the synchronized wait result intact, and performs no trade')
  const modelCalls=harness.requests.length
  // Seed only the disposable fixture audit; the current account remains distinct.
  await runPython(['-c',`import sqlite3,json,sys;c=sqlite3.connect(sys.argv[1]);a=c.execute('SELECT account_id FROM strategy_accounts LIMIT 1').fetchone()[0];o=dict(status='skipped',action='buy',blocking_reasons=['source_time_stale_or_future'],account_after=dict(cash=100000,shares=0,average_cost=None),explanation=dict(summary='Verified source receipt was stale.',evidence=[]),analyst_status='not_run',reviewer_status='not_run',assessment_status='blocked',valuation=dict(equity_cents=None,realized_cents=0,unrealized_cents=None),data_kind='test');c.execute('INSERT INTO strategy_bot_cycles VALUES (?,?,?,?,?,?,?,?,?,?,?)',('chat-grounding',a,'AAPL','1m','2026-11-09T14:33:00Z','fixture','chat-grounding','fixture','complete',json.dumps(o),'2026-11-09T14:33:00Z'));c.commit()`,database])
  await send('What is the source age and why did the bot skip?',(await assistantCount())+1)
  assert.match(await lastTools(),/inspect_workstation/)
  assert.match(await lastTools(),/source_time_stale_or_future/,'exact backend reason remains inspectable')
  assert.match(await lastAssistant(),/source.*stale/i,'normal answer explains the reason in readable words')
  assert.match(await lastAssistant(),/cash \$100000.00/)
  const grounding=await evaluate(`[...document.querySelectorAll('[data-testid="chat-assistant-message"]')].at(-1).textContent`)
  await evaluate(`window.__groundedFetch=window.fetch;window.fetch=async(...args)=>{const response=await window.__groundedFetch(...args);if(!String(args[0]).includes('/api/history?'))return response;const b=await response.json();b.candles=[];b.status=[];return new Response(JSON.stringify(b),{status:response.status,headers:response.headers})}`)
  await clickButton('Latest · UTC')
  await waitFor(()=>evaluate(`document.querySelectorAll('[aria-label="Inspect candle by UTC timestamp"] option').length===0`),'empty chart fixture')
  await send('Explain the wait rule.',(await assistantCount())+1)
  assert.match(await lastTools(),/explain_decision_rules/)
  assert.equal(harness.requests.length,modelCalls,'activity and empty-chart rules never call vision')
  await evaluate('window.fetch=window.__groundedFetch')
  await clickButton('Latest · UTC')
  await waitFor(()=>evaluate(`document.querySelectorAll('[aria-label="Inspect candle by UTC timestamp"] option').length>0`),'restored chart')
  const decisionsBeforeQuestions = await decisionCount()
  await send('What is the difference between holding and waiting?',(await assistantCount())+1)
  const answerOnly = () => evaluate(`[...document.querySelectorAll('[data-testid="chat-assistant-message"]')].at(-1).querySelector('p').textContent`)
  const holdWait = await answerOnly()
  assert.match(holdWait,/hold.*already own shares/i)
  assert.match(holdWait,/wait.*flat/i)
  assert.ok(!holdWait.includes('Buy requires') && !holdWait.startsWith('Decision rules:'),'answer addresses the question without dumping the full rule block')
  assert.ok(holdWait.includes('\n\n• Hold') && holdWait.includes('\n• Wait'),'beginner comparison uses plain bullet lines')
  assert.equal(await evaluate(`[...document.querySelectorAll('[data-testid="chat-assistant-message"]')].at(-1).querySelector('.chat-answer') && getComputedStyle([...document.querySelectorAll('[data-testid="chat-assistant-message"]')].at(-1).querySelector('.chat-answer')).whiteSpace`),'pre-wrap','visible paragraphs and bullet line breaks are preserved')
  await evaluate(`window.scrollTo(0,0);document.querySelector('#workspace-panel').scrollTop=0;document.querySelector('.chat-messages').scrollTop=document.querySelector('.chat-messages').scrollHeight`)
  const plainBulletScreenshot=(await pageCdp.send('Page.captureScreenshot',{format:'png'})).data
  assert.match(await lastTools(),/explain_decision_rules/)
  // A constructed provider ignores the plain-text instruction. Clean only its
  // displayed answer while keeping user input and tool evidence unchanged.
  await evaluate(`window.__plainChatFetch=window.fetch;window.fetch=async(...args)=>{
    const response=await window.__plainChatFetch(...args);if(String(args[0])!=='/api/chat')return response;
    const payload=await response.json();payload.response='**Hold** means keeping shares.\\n\\n- **Wait** means owning no shares.\\n\\nExample: -$0.68; record dec_ab_cd. <img src=x onerror="window.__chatMarkupExecuted=true">';
    return new Response(JSON.stringify(payload),{status:response.status,headers:response.headers});}`)
  await send('Explain holding and waiting in **simple** language.',(await assistantCount())+1)
  const cleanedAnswer=await answerOnly()
  assert.ok(!cleanedAnswer.includes('**') && cleanedAnswer.includes('\n\n• Wait'),'legacy/provider emphasis is removed and Markdown bullets become plain bullets')
  assert.ok(cleanedAnswer.includes('-$0.68') && cleanedAnswer.includes('dec_ab_cd'),'money and record identifiers are unchanged')
  assert.equal(await evaluate(`Boolean(window.__chatMarkupExecuted || document.querySelector('.chat-answer img'))`),false,'assistant output stays escaped text')
  assert.ok(await evaluate(`[...document.querySelectorAll('[data-testid="chat-user-message"]')].at(-1).textContent.includes('**simple**')`),'user wording remains untouched')
  assert.match(await lastTools(),/explain_decision_rules/)
  await evaluate('window.fetch=window.__plainChatFetch')
  await send('Why does the fast average react faster than the slow average?',(await assistantCount())+1)
  const fastSlow = await answerOnly()
  assert.match(fastSlow,/fewer completed candles/i)
  assert.notEqual(fastSlow,holdWait,'different questions receive different explanations')
  assert.equal(await decisionCount(),decisionsBeforeQuestions,'educational questions do not create decisions')
  assert.equal(harness.requests.length,modelCalls,'educational wording does not trigger vision calls')
  const folder=path.join(evidenceRoot,`chat-grounding-${Date.now()}`)
  await fs.mkdir(folder,{recursive:true})
  await fs.writeFile(path.join(folder,'plain-bullets.png'),Buffer.from(plainBulletScreenshot,'base64'))
  await fs.writeFile(path.join(folder,'observed.json'),JSON.stringify({provenance:'Isolated constructed bot skip and deterministic SDK model including tool-free response writer; constructed Markdown/HTML reply tests display cleanup only; no real-provider language-quality claim',response:grounding,hold_wait:holdWait,fast_slow:fastSlow,cleaned_answer:cleanedAnswer,user_text_preserved:true,html_escaped:true,empty_chart_rule_passed:true,vision_calls:0},null,2))
  log(`PASS grounded Chat: SQLite bot skip/current cash/source age, no-chart rules, no vision or trades. Evidence ${folder}`)
}

async function formingAnalysisChecks(harness) {
  await seedIndicatorFixtures({evaluate,clickButton,waitFor,waitText},[['Fast SMA',1],['Slow SMA',2]])
  // Frontend-only constructed forming bar; backend retains completed CSV history.
  await evaluate(`window.__formingFetch=window.fetch;window.fetch=async(...args)=>{
    const response=await window.__formingFetch(...args);
    if(String(args[0]).includes('/api/history?') && new URL(args[0],location.href).searchParams.get('timeframe')==='1m'){
      const history=await response.clone().json();
      const timestamp='2026-11-09T14:33:00Z';
      history.candles.push({timestamp,open:9,high:14,low:8,close:13,volume:100});
      history.status.push({timestamp,interval_ended:false,coverage_complete:true});
      return new Response(JSON.stringify(history),{status:response.status,headers:response.headers});
    }
    return response;
  }`)
  await clickButton('Latest · UTC')
  await waitText('[data-testid="detail-close"]','13')
  await waitText('[data-testid="decision-readiness"]','2026-11-09T14:32:00Z')
  await waitFor(()=>evaluate(`!document.querySelector('[data-testid="ask-about-chart"]').disabled`),'analysis enabled during forming candle')
  assert.equal(await evaluate(`document.querySelector('[aria-label="Inspect candle by UTC timestamp"]').value`),'2026-11-09T14:33:00Z')
  await clickButton('Ask about chart')
  await waitText('[data-testid="decision-answer-action"]','wait',30000)
  await waitText('[data-testid="decision-cutoff"]','2026-11-09T14:32:00Z')
  assert.equal(harness.requests.length,2)
  assert.ok(harness.requests.every(r=>r.cutoff==='2026-11-09T14:32:00Z' && r.candleCount===3),'forming bar excluded from both role requests')
  await fill('[aria-label="Chat message"]','Assess the chart currently on screen.')
  await clickButton('Send')
  await waitFor(()=>evaluate(`document.querySelectorAll('[data-testid="chat-assistant-message"]').length===1`),'chat assessment during forming candle',30000)
  await waitText('[data-testid="chat-assessment-meta"]','Latest completed candle; forming candle excluded')
  assert.equal(harness.requests.length,4,'Chat assessment completes both roles without stale-selection rejection')
  assert.ok(harness.requests.every(r=>r.cutoff==='2026-11-09T14:32:00Z'))
  const stored=JSON.parse(await runPython(['-c',`import sqlite3,json,sys; c=sqlite3.connect(sys.argv[1]); print(json.dumps([json.loads(r[0]) for r in c.execute('SELECT s.snapshot_json FROM decision_records d JOIN decision_snapshots s USING(snapshot_id)')]))`,database]))
  assert.equal(stored.length,2)
  assert.ok(stored.every(s=>s.cutoff==='2026-11-09T14:32:00Z' && s.candles.length===3 && s.candles.every(c=>c.timestamp<=s.cutoff)))
  const account=await state()
  assert.deepEqual([account.shares,account.orders,account.fills],[0,0,0])
  const bot=await evaluate(`fetch('/api/strategy-bot').then(r=>r.json())`)
  assert.equal(bot.running,false)
  const directory=path.join(evidenceRoot,`forming-analysis-${Date.now()}`)
  await fs.mkdir(directory,{recursive:true})
  await fs.writeFile(path.join(directory,'observed.json'),JSON.stringify({provenance:'Constructed forming-bar frontend history response over isolated CSV/SQLite and deterministic providers; not live Yahoo evidence',selected:'2026-11-09T14:33:00Z',cutoff:stored[0].cutoff,assessments:stored.length,roleCalls:harness.requests.length,orders:account.orders,fills:account.fills,botRunning:bot.running},null,2))
  log(`PASS forming-candle analysis: Ask about chart and Chat use completed 14:32 evidence while 14:33 remains selected; persisted cutoffs match, four role calls, zero orders/fills and stopped bot. Evidence: ${directory}`)
}

async function chartAnalysisChecks(harness) {
  await waitFor(async()=>evaluate(`document.querySelectorAll('[aria-label="Inspect candle by UTC timestamp"] option').length===500`),'500 recent bars from 1,950 fixture candles')
  await seedIndicatorFixtures({evaluate,clickButton,waitFor,waitText},[['Fast SMA',1],['Slow SMA',2]])
  await waitFor(async()=>evaluate(`!document.querySelector('[data-testid="ask-about-chart"]').disabled`),'ready chart analysis')
  const saved = async () => JSON.parse(await runPython(['-c',
    `import sqlite3,json,sys; c=sqlite3.connect(sys.argv[1]); c.row_factory=sqlite3.Row; print(json.dumps([dict(r) for r in c.execute('SELECT d.decision_id,d.model,d.reviewer_model,d.image_sha256,d.answers_json,d.reviewer_answers_json,d.analyst_error,d.reviewer_error,s.snapshot_json FROM decision_records d JOIN decision_snapshots s USING(snapshot_id) ORDER BY d.rowid')]))`,database]))
  await clickButton('Ask about chart')
  if (liveModel) {
    await waitFor(async()=>value('[data-testid="decision-response"]'),'one live model result',75000)
    const rows = await saved()
    assert.equal(rows.length,1,'one live analysis request, without retry')
    const row=rows[0]
    assert.equal(row.analyst_error,null,'live analyst request succeeded')
    assert.equal(row.reviewer_error,null,'reviewer has no transport error')
    const answers=JSON.parse(row.answers_json)
    for (const answer of answers) await waitText(`[data-testid="decision-answer-${answer.name}"]`,String(answer.choice))
    const preview=await evaluate(`document.querySelector('[data-testid="decision-preview"]').src`)
    assert.equal(decodePixels(preview).sha256,row.image_sha256)
    assert.equal(JSON.parse(row.snapshot_json).candles.length,200)
    const account=await state()
    assert.deepEqual([account.cash,account.shares,account.orders,account.fills],[null,0,0,0])
    log(`LIVE model against labeled synthetic candles: ${JSON.stringify({decision:row.decision_id,model:row.model,reviewer_model:row.reviewer_model,answers,review:JSON.parse(row.reviewer_answers_json),python:JSON.parse(row.snapshot_json).python_crossover.signal})}`)
    log('Live answers match SQLite; decodable preview hash matches saved PNG; account unchanged')
    return
  }
  await waitText('[data-testid="decision-answer-action"]','wait',30000)
  await waitText('[data-testid="reviewer-verdict"]','accept')
  await waitText('[data-testid="decision-cutoff"]','2026-11-13T20:59:00Z')
  assert.equal(harness.requests.length,2,'one call per role')
  assert.ok(harness.requests.every(r=>r.candleCount===200 && r.cutoff==='2026-11-13T20:59:00Z'))
  assert.equal(harness.requests[0].snapshot_id,harness.requests[1].snapshot_id)
  assert.equal(harness.requests[0].pixels.sha256,harness.requests[1].pixels.sha256)
  const rows = await saved()
  assert.equal(rows[0].image_sha256,harness.requests[0].pixels.sha256,'SQLite capture hash matches actual decoded provider PNG')
  const preview = await evaluate(`document.querySelector('[data-testid="decision-preview"]').src`)
  assert.equal(decodePixels(preview).sha256,rows[0].image_sha256,'visible preview matches saved PNG')
  const snapshot = JSON.parse(rows[0].snapshot_json)
  assert.equal(snapshot.candles.length,200)
  assert.equal(snapshot.python_crossover.signal,'downward')
  assert.equal(JSON.parse(rows[0].answers_json).find(a=>a.name==='action').choice,'wait')
  assert.equal(JSON.parse(rows[0].reviewer_answers_json)[0].choice,'accept')
  log('1,950 source candles → 500 recent bars → 200 frozen candles; decoded PNG/preview/SQLite hashes match; wait/downward/accept displayed')

  harness.state.failNextAnalyst = true
  await clickButton('Ask about chart')
  await waitText('[data-testid="decision-eligibility"]','Analyst call failed',30000)
  assert.equal(harness.requests.length,3,'failed analyst not retried and reviewer skipped')
  assert.ok((await saved())[1].analyst_error.includes('503'))
  await clickButton('Ask about chart')
  await waitText('[data-testid="reviewer-verdict"]','accept',30000)
  assert.equal(harness.requests.length,5,'manual recovery makes exactly two fresh role calls')
  log('Provider 503 is visible and saved; a manual retry recovers without automatic retries')

  await evaluate(`window.__chartOriginalFetch=window.fetch; window.fetch=async(...args)=>{
    const response=await window.__chartOriginalFetch(...args);
    if(String(args[0]).includes('/api/decision-snapshots')) await new Promise(resolve=>{window.__releaseChartSnapshot=resolve});
    return response;
  }`)
  await clickButton('Ask about chart')
  await waitFor(async()=>evaluate(`typeof window.__releaseChartSnapshot==='function'`),'delayed snapshot ready')
  assert.equal(await evaluate(`Boolean(document.querySelector('[data-testid="decision-preview"]'))`),false,'old preview cleared at request start')
  await fill('[aria-label="Select chart timeframe"]','5m')
  await evaluate(`window.fetch=window.__chartOriginalFetch; window.__releaseChartSnapshot()`)
  await waitText('[data-testid="decision-error"]','chart changed',15000)
  assert.equal(harness.requests.length,5,'changed chart is not sent to provider')
  const account = await state()
  assert.deepEqual([account.cash,account.shares,account.orders,account.fills],[null,0,0,0])
  assert.equal(harness.state.error,undefined)
  log('Switch during snapshot rejects stale capture; no stored account; page starts $100,000 / 0 shares / 0 orders / 0 fills')
  const captureIsolation = await evaluate(`(async()=>{
    const {createCandleChart}=await import('/src/chartAdapter.js');
    const container=document.createElement('div');
    container.style.cssText='position:fixed;left:-10000px;top:0;width:640px;height:500px';
    document.body.append(container);
    const original=[12,13,9].map((close,i)=>({timestamp:'2026-11-13T20:'+String(57+i)+':00Z',open:close,high:close+1,low:close-1,close,volume:100}));
    const revised=original.map(c=>({...c,open:c.open+100,high:c.high+100,low:c.low+100,close:c.close+100}));
    const adapter=createCandleChart(container,original,()=>{});
    try {
      const baseline=await adapter.captureThrough(original[2].timestamp,[],original);
      const olderIndicator={name:'TEST older-only SMA',values:[{timestamp:'2026-11-09T14:30:00Z',value:500}]};
      const bounded=await adapter.captureThrough(original[2].timestamp,[olderIndicator],original);
      const pending=adapter.captureThrough(original[2].timestamp,[],original);
      adapter.setCandles(revised);
      const frozen=await pending;
      const latest=await adapter.captureThrough(original[2].timestamp,[],revised);
      return {frozenUnchanged:baseline===frozen,revisionVisibleAfterCapture:latest!==frozen,olderIndicatorsDoNotExtendRange:bounded===baseline};
    } finally {adapter.destroy();container.remove()}
  })()`)
  assert.deepEqual(captureIsolation,{frozenUnchanged:true,revisionVisibleAfterCapture:true,olderIndicatorsDoNotExtendRange:true})
  log('Concurrent bulk refresh preserves frozen PNG pixels and applies revised prices after capture')
}

async function intervalLoadingChecks(apiUrl,db,traffic) {
  await waitFor(async()=>['5m','15m','1h','1d'].every(interval=>traffic.requests.some(r=>{
    const q=new URL(r.url).searchParams
    return q.get('timeframe')===interval && q.get('recent')==='false' && traffic.finished.has(r.id)
  })),'four bounded SQLite prefetches')
  assert.ok(traffic.requests.every(r=>new URL(r.url).searchParams.get('limit')==='500'))
  await evaluate(`window.__intervalCanvas=document.querySelector('[data-testid="market-chart"] canvas');
    window.__intervalFetch=window.fetch;
    window.fetch=(...args)=>{
      const q=new URL(args[0],location.href).searchParams;
      if(String(args[0]).includes('/api/history?') && q.get('recent')==='true' && q.get('timeframe')==='5m')
        return new Promise(resolve=>{window.__releaseInterval=()=>resolve(window.__intervalFetch(...args))});
      return window.__intervalFetch(...args);
    };`)
  const began=Date.now()
  await fill('[aria-label="Select chart timeframe"]','5m')
  await waitText('[data-testid="detail-close"]','100')
  const cachedMilliseconds=Date.now()-began
  assert.ok(cachedMilliseconds<1500,`cached switch under 1.5s while HTTP is held: ${cachedMilliseconds}ms`)
  assert.ok(await evaluate(`Boolean(window.__releaseInterval) && document.querySelectorAll('[aria-label="Inspect candle by UTC timestamp"] option').length===390`))
  assert.equal(await evaluate(`window.__intervalCanvas===document.querySelector('[data-testid="market-chart"] canvas')`),true,'one chart instance reused')
  await evaluate(`window.fetch=window.__intervalFetch;window.__releaseInterval()`)
  await waitExactText('[data-testid="socket-status"]','connected')
  for (const interval of ['15m','1h','1d','1m']) {
    await fill('[aria-label="Select chart timeframe"]',interval)
    await waitText('[data-testid="feed-interval"]',interval)
    await waitText('[data-testid="detail-close"]','100')
    await waitExactText('[data-testid="socket-status"]','connected')
    assert.equal(await evaluate(`window.__intervalCanvas===document.querySelector('[data-testid="market-chart"] canvas')`),true)
  }
  assert.equal(traffic.frames.filter(m=>m.type==='history').length,0,'valid HTTP cursors avoid duplicate socket history snapshots')
  log(`All intervals use bounded prefetch; cached 5m renders in ${cachedMilliseconds}ms with foreground HTTP held; one chart canvas reused; no duplicate socket snapshot`)

  const point=await evaluate(`(()=>{const el=document.querySelector('[data-testid="market-chart"]');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:-3000,modifiers:8})
  await waitFor(async()=>evaluate(`document.querySelectorAll('[aria-label="Inspect candle by UTC timestamp"] option').length===1950`),'older pages remain accessible')
  assert.ok(traffic.requests.some(r=>new URL(r.url).searchParams.has('before')))
  for (const [seconds,price,total] of [[5,101,4],[20,103,9]]) {
    const response=await fetch(`${apiUrl}/api/market-fixture`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      source_time:`2026-11-16T14:30:${String(seconds).padStart(2,'0')}Z`,receipt_time:`2026-11-16T14:30:${String(seconds+1).padStart(2,'0')}Z`,price,volume:total})})
    assert.equal(response.status,200)
    await waitText('[data-testid="detail-close"]',String(price))
  }
  await fill('[aria-label="Select chart timeframe"]','5m')
  await waitText('[data-testid="detail-close"]','103')
  await waitExactText('[data-testid="socket-status"]','connected')
  await evaluate(`window.__intervalFetch=window.fetch;window.fetch=(...args)=>{
    const q=new URL(args[0],location.href).searchParams;
    if(String(args[0]).includes('/api/history?') && q.get('recent')==='true' && q.get('timeframe')==='1m')
      return new Promise(resolve=>{window.__releaseInterval=()=>resolve(window.__intervalFetch(...args))});
    return window.__intervalFetch(...args);
  }`)
  await fill('[aria-label="Select chart timeframe"]','1m')
  await waitText('[data-testid="detail-close"]','103')
  assert.ok(await evaluate(`Boolean(window.__releaseInterval)`),'live value is restored from cache before HTTP')
  await evaluate(`window.fetch=window.__intervalFetch;window.__releaseInterval()`)
  await waitExactText('[data-testid="socket-status"]','connected')
  const record=JSON.parse(await runPython(['-c',`import sqlite3,json,sys; c=sqlite3.connect(sys.argv[1]); r=c.execute('SELECT close,volume FROM candles_1m ORDER BY minute_start DESC LIMIT 1').fetchone(); print(json.dumps(dict(close=r[0],volume=r[1],orders=c.execute('SELECT COUNT(*) FROM paper_orders').fetchone()[0])))`,db]))
  assert.deepEqual(record,{close:103,volume:null,orders:0})
  log('Older 1,950 bars remain accessible; live 101→103 update and Unknown opening volume match SQLite, survive switches and create no orders')
}

async function continuousSessionChecks() {
  const continuousDb = path.join(runDir, 'market.db')
  await runPython(['-m','backend.continuous_fixture','--database',continuousDb])
  const apiPort = await freePort()
  const uiPort = await freePort()
  const apiUrl = `http://127.0.0.1:${apiPort}`
  const env = { MARKET_DATABASE:continuousDb, MARKET_LIVE_FEED:'0', MARKET_CANDLE_FILE:'',
    MARKET_TEST_FEED:'0', MARKET_MANUAL_TEST_FEED:'1', MARKET_PAPER_FIXTURE:'1', PAPER_STARTING_CASH:'1000',
    OPENAI_API_KEY:'', PYTHONDONTWRITEBYTECODE:'1' }
  const launch = () => start(findPython(),['-m','uvicorn','backend.main:app','--host','127.0.0.1','--port',String(apiPort)],env,'Continuous FastAPI')
  let backend = launch()
  start(process.execPath,[path.join(root,'frontend','node_modules','vite','bin','vite.js'),'--host','127.0.0.1','--port',String(uiPort),'--strictPort'],
    {VITE_BACKEND_URL:apiUrl},'Continuous Vue',path.join(root,'frontend'))
  await ready(`${apiUrl}/api/health`,'Continuous FastAPI')
  await ready(`http://127.0.0.1:${uiPort}/`,'Continuous Vue')
  await pageCdp.send('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.__axisLabels = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text,...args) {
      if (/\\d{2}\\/\\d{2}\\/\\d{4} \\d{2}:\\d{2}/.test(String(text))) {
        window.__axisLabels.push(String(text)); if (window.__axisLabels.length>500) window.__axisLabels.shift();
      }
      return original.call(this,text,...args);
    };`})
  const intervalTraffic = {requests:[],finished:new Set(),frames:[]}
  if (intervalsOnly) {
    await pageCdp.send('Network.enable')
    pageCdp.onEvent = ({method,params}) => {
      if (method==='Network.requestWillBeSent' && params.request.url.includes('/api/history?')) {
        intervalTraffic.requests.push({id:params.requestId,url:params.request.url})
      }
      if (method==='Network.loadingFinished') intervalTraffic.finished.add(params.requestId)
      if (method==='Network.webSocketFrameReceived') {
        try { intervalTraffic.frames.push(JSON.parse(params.response.payloadData)) } catch {}
      }
    }
  }
  await pageCdp.send('Page.navigate',{url:`http://127.0.0.1:${uiPort}/`})
  await waitText('[data-testid="market-status"]','Market closed')
  await waitText('[data-testid="detail-close"]','100')
  await waitExactText('[data-testid="socket-status"]','connected')
  if (intervalsOnly) {
    await intervalLoadingChecks(apiUrl,continuousDb,intervalTraffic)
    return
  }
  const fullHistory=await fetch(`http://127.0.0.1:${uiPort}/api/history?symbol=AAPL&timeframe=1m&recent=true`,{signal:AbortSignal.timeout(10000)})
  assert.equal(fullHistory.status,200,'full history passes through Vue proxy')
  assert.equal((await fullHistory.json()).candles.length,1950,'all five saved sessions are available while closed')
  await pageCdp.send('Network.enable')
  await pageCdp.send('Network.setBlockedURLs',{urls:['*/api/indicator-types','*/api/indicators?*']})
  const selectCompany=async()=>{
    await revealWorkspace(`document.querySelector('[data-testid="watchlist-AAPL"]')`)
    const point=await evaluate(`(()=>{const el=document.querySelector('[data-testid="watchlist-AAPL"]');
      for(let parent=el.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
      el.scrollIntoView();const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`)
    await pageCdp.send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1})
    await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1})
  }
  await selectCompany()
  await waitText('[data-testid="indicator-error"]','could not be loaded')
  await waitText('[data-testid="detail-close"]','100')
  await waitText('[data-testid="market-status"]','Market closed')
  await waitExactText('[data-testid="socket-status"]','connected')
  await pageCdp.send('Network.setBlockedURLs',{urls:[]})
  await selectCompany()
  await waitFor(async()=>evaluate(`!document.querySelector('[data-testid="sma-toggle-10"]').disabled`),'replacement company chart and supporting load complete')
  await waitText('[data-testid="decision-readiness"]','Add two SMAs')
  assert.equal(await evaluate(`document.querySelector('[data-testid="ask-about-chart"]').disabled`),true,
    'loaded chart without an SMA pair still blocks model analysis')
  await waitExactText('[data-testid="socket-status"]','connected')
  await waitText('[data-testid="detail-close"]','100')
  log('Closed-market company selection loaded 1,950 saved candles through Vue proxy, including with indicator requests unavailable')
  const deliver = async (source,receipt,price,volume) => {
    const body=JSON.stringify({source_time:source,receipt_time:receipt,price,volume})
    return new Promise((resolve,reject)=>{
      const outgoing=httpRequest(`${apiUrl}/api/market-fixture`,{method:'POST',agent:fixtureAgent,
        headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},response=>{
        let text=''
        response.setEncoding('utf8')
        response.on('data',chunk=>{text+=chunk})
        response.on('error',reject)
        response.on('end',()=>{
          try { assert.equal(response.statusCode,200,'fixture accepted');resolve(JSON.parse(text)) }
          catch(error){reject(error)}
        })
      })
      outgoing.on('error',reject)
      outgoing.setTimeout(20000,()=>outgoing.destroy(new Error('Fixture request timed out')))
      outgoing.end(body)
    })
  }
  await deliver('2026-11-16T14:30:05Z','2026-11-16T14:30:06Z',101,4)
  await waitText('[data-testid="market-status"]','Market open')
  await waitText('[data-testid="detail-close"]','101')
  let h=await (await fetch(`${apiUrl}/api/history`)).json()
  assert.deepEqual(h.candles.slice(-2).map(c=>c.timestamp),['2026-11-13T20:59:00Z','2026-11-16T14:30:00Z'])
  // Leave room for the first new-session date label at the chart's right edge.
  const panForLabels=async()=>{
    const p=await evaluate(`(()=>{const el=document.querySelector('[data-testid="market-chart"]');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width*.7,y:r.y+r.height*.45,dx:Math.min(220,r.width*.35)}})()`)
    await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y})
    await pageCdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1})
    for(let i=1;i<=8;i++) await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x-p.dx*i/8,y:p.y,button:'left',buttons:1})
    await pageCdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x-p.dx,y:p.y,button:'left',clickCount:1})
  }
  await panForLabels()
  await waitFor(async()=>evaluate(`window.__axisLabels.some(x=>x.includes('11/13/2026')) && window.__axisLabels.some(x=>x.includes('11/16/2026'))`),'dated axis labels on both days')
  await evaluate('window.__axisLabels = []')
  await pageCdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false})
  await panForLabels()
  await waitFor(async()=>evaluate(`window.__axisLabels.some(x=>x.includes('11/16/2026 14:30'))`),'mobile dated axis')
  await pageCdp.send('Emulation.clearDeviceMetricsOverride')
  // Inspect the live candle through the new visible tool route. Panning above leaves
  // the crosshair over an older candle; it must not drive this live-update assertion.
  await fill('[aria-label="Inspect candle by UTC timestamp"]','2026-11-16T14:30:00Z')
  assert.equal(await evaluate(`Boolean(document.querySelector('[data-testid="detail-close"]').getClientRects().length)`),true,
    'stream latency is measured in the visible candle inspector')
  await deliver('2026-11-16T14:30:20Z','2026-11-16T14:30:21Z',103,9)
  await waitText('[data-testid="detail-close"]','103')
  await deliver('2026-11-16T14:30:20Z','2026-11-16T14:30:22Z',103,9)
  h=await (await fetch(`${apiUrl}/api/history`)).json()
  assert.equal(h.candles.length,1951)
  await new Promise((resolve)=>{ backend.once('exit',resolve); backend.kill() })
  await waitExactText('[data-testid="socket-status"]','disconnected')
  backend=launch()
  await ready(`${apiUrl}/api/health`,'Restarted continuous FastAPI')
  await waitExactText('[data-testid="socket-status"]','connected',30000)
  await deliver('2026-11-16T14:30:40Z','2026-11-16T14:30:41Z',104,11)
  await waitText('[data-testid="detail-close"]','104')
  const latency=[]
  await evaluate(`window.__visibleTicks = []; new MutationObserver(() => {
    const value=Number(document.querySelector('[data-testid="detail-close"]')?.textContent);
    if (value>=105) window.__visibleTicks.push({value,at:Date.now()});
  }).observe(document.querySelector('[data-testid="detail-close"]'),{childList:true,subtree:true,characterData:true})`)
  const sent=new Map()
  const pending=[]
  for (let i=0;i<100;i++) {
    const fraction=String(i).padStart(3,'0')
    const price=105+i/1000
    pending.push(deliver(`2026-11-16T14:30:42.${fraction}Z`,`2026-11-16T14:30:43.${fraction}Z`,price,12+i)
      .then(result=>sent.set(price,result.committed_at_ms)))
    await sleep(10)
  }
  await Promise.all(pending)
  await waitText('[data-testid="detail-close"]','105.099')
  for (const tick of await evaluate('window.__visibleTicks')) {
    if (sent.has(tick.value)) latency.push(tick.at-sent.get(tick.value))
  }
  assert.ok(latency.length>=2,'browser observed coalesced stress updates')
  latency.sort((a,b)=>a-b)
  const p95=latency[Math.floor(latency.length*.95)]
  assert.ok(p95<=1000,`browser tick p95 ${p95}ms <=1000`)
  log(`Browser stream stress: 100 observations at 100/s; visible p95=${p95}ms`)
  const account=await (await fetch(`${apiUrl}/api/paper-account`)).json()
  assert.equal(account.orders.length,0)
  log('Continuous browser: Friday/Monday adjacent, dated desktop/mobile axis, in-place update, duplicate, backend restart/reconnect, zero orders')
}

try {
  await main()
} catch (error) {
  failed = true
  console.error(`[SmokeTest] FAIL ${error.stack || error}`)
  if (provider?.smokeState) console.error(`[SmokeTest] Provider boundary state: ${JSON.stringify(provider.smokeState)}`)
  for (const record of started) console.error(`[SmokeTest] ${record.name} tail:\n${record.output.slice(-3000)}`)
  if (pageCdp) {
    try {
      const shot = await pageCdp.send('Page.captureScreenshot', { format: 'png' })
      await fs.writeFile(path.join(runDir, 'failure.png'), Buffer.from(shot.data, 'base64'))
    } catch { /* screenshot is best effort */ }
  }
  process.exitCode = 1
} finally {
  await cleanup()
}
