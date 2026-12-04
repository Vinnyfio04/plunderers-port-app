import { h } from 'vue'

export const WORKSPACE_MENUS = [
  { id: 'watchlist', label: 'Watchlist', icon: 'eye' },
  { id: 'indicators', label: 'Indicators', icon: 'chart' },
  { id: 'paper', label: 'Paper trading', icon: 'wallet' },
  { id: 'details', label: 'Market details', icon: 'info' },
  { id: 'chat', label: 'Chat', icon: 'chat' },
]
export const INDICATOR_TABS = [
  ['setup', 'Indicator setup'], ['strategy', 'SMA strategy'],
  ['decisions', 'Decision analysis'], ['backtesting', 'Backtesting'],
]
export const DETAIL_TABS = [['candle', 'Inspect candle'], ['feed', 'Feed status']]

// Small inline vectors keep the temporary icons replaceable without a package dependency.
export function workspaceIcon(name) {
  const paths = {
    eye: [h('path', { d: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z' }), h('circle', { cx: 12, cy: 12, r: 3 })],
    chart: [h('path', { d: 'M3 3v18h18M6 16l5-6 4 3 6-8M16 5h5v5' })],
    wallet: [h('path', { d: 'M20 8V5H5a2 2 0 0 1 0-4h13v4M4 5v16h18V8H5M22 12h-6v5h6' }), h('circle', { cx: 18, cy: 14.5, r: .6 })],
    info: [h('circle', { cx: 12, cy: 12, r: 9 }), h('path', { d: 'M12 11v6M12 7v.5' })],
    chat: [h('path', { d: 'M21 4H3v13h5v5l6-5h7V4Z' })],
  }
  return h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'aria-hidden': 'true', focusable: 'false' }, paths[name])
}
