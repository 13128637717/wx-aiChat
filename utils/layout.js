function ratioParts(ratio) {
  const bits = String(ratio || '1:1').split(':')
  const w = Number(bits[0]) || 1
  const h = Number(bits[1]) || 1
  return { w: w, h: h }
}

function fitFrame(ratio, wrapW, wrapH, pad) {
  const p = pad == null ? 16 : pad
  const boxW = Math.max(1, wrapW - p * 2)
  const boxH = Math.max(1, wrapH - p * 2)
  const r = ratioParts(ratio)
  let w
  let h
  if (boxW / boxH > r.w / r.h) {
    h = boxH
    w = (h * r.w) / r.h
  } else {
    w = boxW
    h = (w * r.h) / r.w
  }
  return {
    width: Math.round(w),
    height: Math.round(h)
  }
}

function formatTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const m = d.getMonth() + 1
  const day = d.getDate()
  const hh = pad(d.getHours())
  const mm = pad(d.getMinutes())
  return m + '/' + day + ' ' + hh + ':' + mm
}

function pad(n) {
  return n < 10 ? '0' + n : '' + n
}

function truncate(text, n) {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  if (s.length <= n) return s
  return s.slice(0, n) + '…'
}

function navMetrics(api) {
  const fallback = {
    statusBarHeight: 20,
    innerHeight: 44,
    menuRight: 96
  }
  const wxApi = api || (typeof wx === 'undefined' ? null : wx)
  if (!wxApi) return fallback
  let info = null
  if (wxApi.getWindowInfo) info = wxApi.getWindowInfo()
  else if (wxApi.getSystemInfoSync) info = wxApi.getSystemInfoSync()
  if (!info) return fallback
  const statusBarHeight = info.statusBarHeight || fallback.statusBarHeight
  const windowWidth = info.windowWidth || 375
  const menu =
    wxApi.getMenuButtonBoundingClientRect && wxApi.getMenuButtonBoundingClientRect()
  if (!menu || !menu.width || !menu.left) {
    return {
      statusBarHeight: statusBarHeight,
      innerHeight: fallback.innerHeight,
      menuRight: fallback.menuRight
    }
  }
  const gap = Math.max(4, menu.top - statusBarHeight)
  return {
    statusBarHeight: statusBarHeight,
    innerHeight: Math.round(menu.height + gap * 2),
    menuRight: Math.round(windowWidth - menu.left + gap)
  }
}

function afterKeyboard(ms) {
  return new Promise(function (resolve) {
    if (typeof wx !== 'undefined' && typeof wx.hideKeyboard === 'function') {
      wx.hideKeyboard()
    }
    setTimeout(resolve, ms == null ? 280 : ms)
  })
}

module.exports = {
  fitFrame,
  formatTime,
  truncate,
  navMetrics,
  afterKeyboard
}
