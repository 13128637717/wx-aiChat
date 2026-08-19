function isRateLimit(input) {
  const lower = stringifyErr(input).toLowerCase()
  return (
    lower.indexOf('rate limit') >= 0 ||
    lower.indexOf('rate_limit') >= 0 ||
    lower.indexOf('too many requests') >= 0 ||
    lower.indexOf('过于频繁') >= 0
  )
}

function isProtocolNetwork(input) {
  const lower = stringifyErr(input).toLowerCase()
  return (
    lower.indexOf('http2') >= 0 ||
    lower.indexOf('http/2') >= 0 ||
    lower.indexOf('err_http2') >= 0 ||
    lower.indexOf('protocol error') >= 0 ||
    lower.indexOf('protocol_error') >= 0 ||
    lower.indexOf('network error') >= 0 ||
    /net::err/.test(lower)
  )
}

function isTransientNetwork(input) {
  const raw = stringifyErr(input)
  const lower = raw.toLowerCase()
  if (lower === 'cancelled') return false
  if (/abort/i.test(lower) && lower.indexOf('cancel') < 0) return false
  return (
    lower.indexOf('canceled') >= 0 ||
    lower.indexOf('cancelled') >= 0 ||
    /timeout|timed out|time\s*out/.test(lower) ||
    lower.indexOf('interrupted') >= 0 ||
    lower.indexOf('network change') >= 0 ||
    lower.indexOf('请求被中断') >= 0 ||
    lower.indexOf('请求超时') >= 0 ||
    lower.indexOf('网络连接异常') >= 0 ||
    isProtocolNetwork(input)
  )
}

function mapError(input) {
  const raw = stringifyErr(input)
  const lower = raw.toLowerCase()
  if (lower === 'cancelled') return 'cancelled'
  if (isRateLimit(input)) {
    return '状态查询过于频繁，请稍后再试。'
  }
  if (lower.indexOf('unable to generate this content') >= 0) {
    return '当前内容无法生成，请修改提示词后再试。'
  }
  if (lower.indexOf('video queue is full') >= 0) {
    return '视频队列已满，请稍后再试。'
  }
  if (lower.indexOf('url not in domain list') >= 0 || lower.indexOf('not in domain list') >= 0) {
    return '服务域名未通过微信校验。请添加已备案的 request 合法域名后重新预览；手机上请先删除小程序再打开。'
  }
  if (/timeout|timed out|time\s*out/.test(lower)) {
    return '请求超时，请稍后重试。'
  }
  if (
    lower.indexOf('canceled') >= 0 ||
    lower.indexOf('cancelled') >= 0 ||
    lower.indexOf('interrupted') >= 0
  ) {
    return '请求被中断，请重试。'
  }
  if (isProtocolNetwork(input)) {
    return '网络连接异常，请稍后重试。'
  }
  if (
    /image_url|accessible url|must be a valid url|invalid image|download.*image/i.test(raw)
  ) {
    return '该模型需要可访问图片地址'
  }
  return hideModelIds(raw) || '请求失败，请稍后重试'
}

function stringifyErr(input) {
  if (input == null) return ''
  if (typeof input === 'string') return input
  if (input instanceof Error) return input.message || ''
  if (typeof input === 'object') {
    if (typeof input.errMsg === 'string' && /request:fail/i.test(input.errMsg)) {
      return /abort/i.test(input.errMsg) ? 'cancelled' : input.errMsg
    }
    const nested =
      (input.error && (input.error.message || input.error)) ||
      input.message ||
      input.detail ||
      input.msg ||
      input.errMsg
    if (typeof nested === 'string') return nested
    if (Array.isArray(input.detail) && input.detail[0]) {
      return stringifyErr(input.detail[0].msg || input.detail[0])
    }
    try {
      return JSON.stringify(input)
    } catch (e) {
      return ''
    }
  }
  return String(input)
}

function hideModelIds(text) {
  return String(text || '').replace(/agnes-(?:\d[\w.-]*|image-[\w.-]+|video-[\w.-]+)/gi, '当前能力')
}

function extractErr(data, fallback) {
  if (data == null || data === '') return fallback || '请求失败，请稍后重试'
  return mapError(data)
}

module.exports = {
  mapError,
  extractErr,
  isRateLimit,
  isTransientNetwork,
  isProtocolNetwork,
  hideModelIds
}
