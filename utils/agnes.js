const config = require('../config')
const sse = require('./sse')
const errors = require('./errors')
const models = require('./models')

function chatStream(options) {
  ensureKey()

  let task = null
  let aborted = false
  let settled = false
  let receivedChunks = false
  let usedFallback = false
  const think = sse.createThinkParser()
  const chunkDecoder = sse.createUtf8Decoder()
  let reasoningExtra = ''

  const promise = new Promise(function (resolve, reject) {
    const parser = sse.createSseParser(function (evt) {
      if (settled) return
      if (evt.done) {
        finish()
        return
      }
      if (!evt.data) return
      if (evt.data.error) {
        fail(errors.mapError(evt.data.error))
        return
      }
      applyDelta(sse.takeDelta(evt.data))
    })

    start(true)

    function start(streaming) {
      const body = {
        model: options.model,
        messages: options.messages,
        stream: !!streaming
      }
      if (options.thinking) {
        body.chat_template_kwargs = { enable_thinking: true }
      }

      task = wxRequest({
        url: config.BASE_URL + '/v1/chat/completions',
        method: 'POST',
        enableChunked: !!streaming,
        dataType: streaming ? 'text' : 'json',
        timeout: 180000,
        header: authHeader(),
        data: body,
        success: function (res) {
          if (settled) return
          if (res.statusCode >= 400) {
            fail(errors.extractErr(res.data, '对话失败'))
            return
          }
          if (!receivedChunks && typeof res.data === 'string' && res.data.indexOf('data:') >= 0) {
            parser.feed(res.data)
          } else if (!receivedChunks && res.data && res.data.choices) {
            applyDelta(sse.takeDelta(res.data))
          }
          complete()
        },
        fail: function (err) {
          if (aborted || isAbort(err)) {
            finish('aborted')
            return
          }
          if (streamHasData() && errors.isTransientNetwork(err)) {
            complete()
            return
          }
          if (streaming && !usedFallback && !streamHasData() && errors.isProtocolNetwork(err)) {
            usedFallback = true
            start(false)
            return
          }
          fail(errors.mapError(err))
        }
      })

      if (streaming && task && typeof task.onChunkReceived === 'function') {
        task.onChunkReceived(function (res) {
          if (settled) return
          receivedChunks = true
          parser.feed(chunkDecoder.decode(res.data, false))
        })
      }
    }

    function applyDelta(delta) {
      if (delta.reasoning) reasoningExtra += delta.reasoning
      const split = think.push(delta.content)
      if (options.onDelta) {
        options.onDelta({
          content: split.content,
          thinking: joinThink(reasoningExtra, split.reasoning)
        })
      }
    }

    function complete() {
      parser.feed(chunkDecoder.flush())
      parser.flush()
      finish()
    }

    function streamHasData() {
      if (receivedChunks) return true
      const split = think.value()
      return !!(split.content || split.reasoning || reasoningExtra)
    }

    function finish(reason) {
      if (settled) return
      settled = true
      const split = think.value()
      resolve({
        content: split.content,
        thinking: joinThink(reasoningExtra, split.reasoning),
        aborted: reason === 'aborted'
      })
    }

    function fail(message) {
      if (settled) return
      settled = true
      reject(new Error(message))
    }
  })

  return {
    promise: promise,
    abort: function () {
      aborted = true
      if (task && !settled) task.abort()
    }
  }
}

function generateImage(payload) {
  ensureKey()
  const body = {
    model: models.IMAGE_MODEL,
    prompt: payload.prompt,
    size: payload.size || '1K',
    extra_body: {
      response_format: 'url'
    }
  }
  if (payload.ratio) body.ratio = payload.ratio
  if (payload.images && payload.images.length) {
    body.extra_body.image = payload.images
  }

  let task = null
  let aborted = false
  const promise = new Promise(function (resolve, reject) {
    task = wxRequest({
      url: config.BASE_URL + '/v1/images/generations',
      method: 'POST',
      timeout: 180000,
      header: authHeader(),
      data: body,
      success: function (res) {
        if (res.statusCode >= 400) {
          reject(new Error(errors.extractErr(res.data, '生图失败')))
          return
        }
        const url = extractImageUrl(res.data)
        if (!url) {
          reject(new Error(errors.extractErr(res.data, '未返回图片地址')))
          return
        }
        resolve({ url: url, raw: res.data })
      },
      fail: function (err) {
        if (aborted || isAbort(err)) {
          reject(new Error('cancelled'))
          return
        }
        reject(new Error(errors.mapError(err)))
      }
    })
  })

  return {
    promise: promise,
    abort: function () {
      aborted = true
      if (task) task.abort()
    }
  }
}

function createVideo(payload) {
  ensureKey()
  const body = {
    model: models.VIDEO_MODEL,
    prompt: payload.prompt,
    width: payload.width,
    height: payload.height,
    frame_rate: 24,
    num_frames: payload.numFrames
  }
  const keyframes = payload.keyframes || []
  if (keyframes.length) {
    body.extra_body = {
      image: keyframes,
      mode: 'keyframes'
    }
  } else if (payload.image) {
    body.image = payload.image
  }

  let task = null
  let aborted = false
  const promise = new Promise(function (resolve, reject) {
    task = wxRequest({
      url: config.BASE_URL + '/v1/videos',
      method: 'POST',
      data: body,
      timeout: 180000,
      header: authHeader(),
      success: function (res) {
        if (res.statusCode >= 400) {
          reject(new Error(errors.extractErr(res.data, '视频创建失败')))
          return
        }
        const data = res.data || {}
        const id = extractVideoId(data)
        if (!id) {
          reject(new Error(errors.extractErr(data, '未返回任务编号')))
          return
        }
        resolve({
          videoId: id,
          status:
            normalizeVideoStatus(nestedVideoStatus(data)) ||
            'queued',
          raw: data
        })
      },
      fail: function (err) {
        if (aborted || isAbort(err)) {
          reject(new Error('cancelled'))
          return
        }
        reject(new Error(errors.mapError(err)))
      }
    })
  })

  return {
    promise: promise,
    abort: function () {
      aborted = true
      if (task) task.abort()
    }
  }
}

function pollVideo(videoId) {
  ensureKey()
  return requestJson({
    url: config.BASE_URL + '/agnesapi?video_id=' + encodeURIComponent(videoId),
    method: 'GET',
    timeout: 30000
  })
}

function extractVideoUrl(data) {
  const nodes = [data]
  if (data && data.data && typeof data.data === 'object' && data.data !== data) {
    nodes.push(data.data)
  }
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if (!node || typeof node !== 'object') continue
    if (typeof node.url === 'string' && node.url.trim()) return node.url.trim()
    if (node.metadata && typeof node.metadata.url === 'string' && node.metadata.url.trim()) {
      return node.metadata.url.trim()
    }
  }
  return ''
}

function nestedVideoStatus(data) {
  if (!data || typeof data !== 'object') return ''
  const inner = data.data && typeof data.data === 'object' ? data.data.status : ''
  return inner || data.status || ''
}

function normalizeVideoStatus(status) {
  if (status == null || status === '') return ''
  if (typeof status === 'number') return ''
  const s = String(status).toLowerCase()
  if (s === 'queued' || s === 'pending' || s === 'created' || s === 'waiting') return 'queued'
  if (s === 'in_progress' || s === 'processing' || s === 'running' || s === 'generating') {
    return 'in_progress'
  }
  if (s === 'completed' || s === 'complete' || s === 'succeeded') return 'completed'
  if (s === 'failed' || s === 'fail' || s === 'error' || s === 'cancelled' || s === 'canceled') {
    return 'failed'
  }
  if (s === 'ok' || s === 'success' || s === '200') return ''
  return s
}

function extractVideoPoster(data) {
  const nodes = videoPosterNodes(data)
  const keys = ['poster', 'thumbnail', 'thumbnail_url', 'cover', 'cover_url', 'image']
  for (let n = 0; n < nodes.length; n++) {
    const node = nodes[n]
    for (let i = 0; i < keys.length; i++) {
      const value = node[keys[i]]
      if (isPosterUrl(value)) return value.trim()
    }
  }
  return ''
}

function videoPosterNodes(data) {
  const nodes = []
  pushPosterNode(nodes, data)
  if (data && typeof data === 'object') {
    pushPosterNode(nodes, data.data)
    pushPosterNode(nodes, data.metadata)
    if (data.data && typeof data.data === 'object') {
      pushPosterNode(nodes, data.data.metadata)
    }
  }
  return nodes
}

function pushPosterNode(nodes, node) {
  if (node && typeof node === 'object' && nodes.indexOf(node) < 0) nodes.push(node)
}

function isPosterUrl(value) {
  if (typeof value !== 'string') return false
  const url = value.trim()
  if (!url || url.indexOf('data:') === 0) return false
  return !/\.mp4(\?|$)/i.test(url)
}

function extractVideoId(data) {
  if (!data || typeof data !== 'object') return ''
  return data.id || data.video_id || (data.data && (data.data.id || data.data.video_id)) || ''
}

function extractImageUrl(data) {
  if (!data || typeof data !== 'object') return ''
  const list = data.data || data.images || []
  if (list[0]) {
    if (list[0].url) return list[0].url
    if (list[0].b64_json) return 'data:image/png;base64,' + list[0].b64_json
  }
  if (typeof data.url === 'string') return data.url
  return ''
}

function normalizeProgress(value) {
  if (value == null || value === '') return 0
  const n = Number(value)
  if (isNaN(n)) return 0
  if (n <= 1) return Math.round(n * 100)
  return Math.max(0, Math.min(100, Math.round(n)))
}

function requestJson(opts) {
  return new Promise(function (resolve, reject) {
    wxRequest({
      url: opts.url,
      method: opts.method || 'GET',
      data: opts.data,
      timeout: opts.timeout || 60000,
      header: authHeader(),
      success: function (res) {
        if (res.statusCode === 429) {
          reject(new Error(errors.extractErr(res.data, 'video status query rate limit exceeded')))
          return
        }
        if (res.statusCode >= 400) {
          reject(new Error(errors.extractErr(res.data, '请求失败')))
          return
        }
        resolve(res.data || {})
      },
      fail: function (err) {
        reject(new Error(errors.mapError(err)))
      }
    })
  })
}

function wxRequest(opts) {
  const req = {
    enableHttp2: false,
    enableQuic: false,
    enableCache: false,
    useHighPerformanceMode: false
  }
  for (const key in opts) {
    if (Object.prototype.hasOwnProperty.call(opts, key)) req[key] = opts[key]
  }
  return wx.request(req)
}

function authHeader() {
  return {
    Authorization: 'Bearer ' + config.API_KEY,
    'Content-Type': 'application/json'
  }
}

function ensureKey() {
  if (!config.API_KEY || config.API_KEY === 'YOUR_API_KEY') {
    throw new Error('请先在 config.js 填写 API Key')
  }
}

function isAbort(err) {
  const msg = (err && (err.errMsg || err.message)) || ''
  return /abort/i.test(msg)
}

function joinThink(a, b) {
  const x = (a || '').trim()
  const y = (b || '').trim()
  if (x && y && y.indexOf(x) >= 0) return y
  if (x && y && x.indexOf(y) >= 0) return x
  if (x && y) return x + (x.charAt(x.length - 1) === '\n' ? '' : '\n') + y
  return x || y
}

module.exports = {
  chatStream,
  generateImage,
  createVideo,
  pollVideo,
  extractVideoUrl,
  extractVideoPoster,
  extractVideoId,
  extractImageUrl,
  normalizeProgress,
  normalizeVideoStatus,
  nestedVideoStatus,
  mapError: errors.mapError
}
