const assert = require('assert')
const fs = require('fs')
const path = require('path')

const api = require('./utils/agnes')
const errors = require('./utils/errors')
const layout = require('./utils/layout')
const markdown = require('./utils/markdown')
const models = require('./utils/models')
const sse = require('./utils/sse')

assert.strictEqual(
  errors.mapError('Unable to generate this content. Please modify your prompt and try again.'),
  '当前内容无法生成，请修改提示词后再试。'
)
assert.strictEqual(
  errors.mapError('VIDEO QUEUE IS FULL, please retry later'),
  '视频队列已满，请稍后再试。'
)
assert.strictEqual(
  errors.mapError('video status query rate limit exceeded'),
  '状态查询过于频繁，请稍后再试。'
)
assert.ok(errors.isRateLimit({ error: 'video status query rate limit exceeded' }))
assert.ok(errors.isRateLimit('状态查询过于频繁，请稍后再试。'))
assert.ok(!errors.isRateLimit('video queue is full'))
assert.ok(errors.mapError('model agnes-2.5-flash failed').indexOf('agnes') < 0)
assert.ok(
  errors
    .mapError('request:fail url not in domain list:https://apihub.agnes-ai.com/v1/chat/completions')
    .indexOf('domain') < 0
)
assert.ok(
  errors
    .mapError('request:fail url not in domain list:https://apihub.agnes-ai.com/v1/chat/completions')
    .indexOf('agnes') < 0
)
assert.strictEqual(
  errors.mapError({ errMsg: 'request:fail canceled' }),
  '请求被中断，请重试。'
)
assert.strictEqual(
  errors.mapError({ errMsg: 'request:fail timeout' }),
  '请求超时，请稍后重试。'
)
assert.strictEqual(
  errors.mapError({ errMsg: 'request:fail fail:time out' }),
  '请求超时，请稍后重试。'
)
assert.ok(errors.isTransientNetwork({ errMsg: 'request:fail fail:time out' }))
assert.ok(errors.isTransientNetwork({ errMsg: 'request:fail canceled' }))
assert.ok(errors.isTransientNetwork('请求被中断，请重试。'))
assert.ok(!errors.isTransientNetwork({ errMsg: 'request:fail abort' }))
assert.ok(!errors.isTransientNetwork('cancelled'))
assert.ok(
  errors.isProtocolNetwork({ errMsg: 'request:fail net::ERR_HTTP2_PROTOCOL_ERROR 200' })
)
assert.ok(errors.isTransientNetwork({ errMsg: 'request:fail net::ERR_HTTP2_PROTOCOL_ERROR 200' }))
assert.ok(errors.isProtocolNetwork(new TypeError('network error')))
assert.strictEqual(
  errors.mapError({ errMsg: 'request:fail net::ERR_HTTP2_PROTOCOL_ERROR 200' }),
  '网络连接异常，请稍后重试。'
)
assert.strictEqual(errors.mapError(new TypeError('network error')), '网络连接异常，请稍后重试。')
assert.ok(errors.hideModelIds('https://apihub.agnes-ai.com').indexOf('agnes-ai.com') >= 0)
assert.ok(errors.hideModelIds('https://apihub.agnes-ai.cn').indexOf('agnes-ai.cn') >= 0)

assert.strictEqual(
  api.extractVideoUrl({ url: 'https://a/v.mp4', metadata: { url: 'https://b' } }),
  'https://a/v.mp4'
)
assert.strictEqual(
  api.extractVideoUrl({ metadata: { url: 'https://b/v.mp4' } }),
  'https://b/v.mp4'
)
assert.strictEqual(api.extractVideoUrl({ status: 'completed' }), '')
assert.strictEqual(api.extractVideoId({ video_id: 'abc' }), 'abc')
assert.strictEqual(api.normalizeProgress(0.37), 37)
assert.strictEqual(api.normalizeProgress(37), 37)
assert.strictEqual(api.normalizeVideoStatus(200), '')
assert.strictEqual(api.normalizeVideoStatus('pending'), 'queued')
assert.strictEqual(api.normalizeVideoStatus('running'), 'in_progress')
assert.strictEqual(api.normalizeVideoStatus('success'), '')
assert.strictEqual(
  api.nestedVideoStatus({ status: 200, data: { status: 'queued' } }),
  'queued'
)
assert.strictEqual(
  api.extractVideoUrl({ status: 200, data: { url: 'https://c/v.mp4' } }),
  'https://c/v.mp4'
)
assert.strictEqual(api.extractVideoPoster({ poster: 'https://a/cover.jpg' }), 'https://a/cover.jpg')
assert.strictEqual(
  api.extractVideoPoster({ metadata: { thumbnail: 'https://b/t.jpg' } }),
  'https://b/t.jpg'
)
assert.strictEqual(
  api.extractVideoPoster({ status: 200, data: { cover: 'https://c/c.jpg', url: 'https://c/v.mp4' } }),
  'https://c/c.jpg'
)
assert.strictEqual(api.extractVideoPoster({ url: 'https://c/v.mp4' }), '')

const events = []
const parser = sse.createSseParser(function (event) {
  events.push(event)
})
parser.feed('data: {"choices":[{"delta":{"content":"你","reasoning_content":"想"}}]}\r')
parser.feed('\ndata: [DONE]\n')
assert.strictEqual(sse.takeDelta(events[0].data).content, '你')
assert.strictEqual(sse.takeDelta(events[0].data).reasoning, '想')
assert.ok(events[1].done)

const utf8 = Buffer.from('data: {"text":"你好"}\n', 'utf8')
const splitAt = utf8.indexOf(Buffer.from('你')) + 1
const decoder = sse.createUtf8Decoder()
const decoded =
  decoder.decode(utf8.subarray(0, splitAt), false) +
  decoder.decode(utf8.subarray(splitAt), true)
assert.strictEqual(decoded, utf8.toString('utf8'))

const think = sse.createThinkParser()
let split = think.push('hello <think>reason')
assert.strictEqual(split.content, 'hello ')
assert.strictEqual(split.reasoning, 'reason')
split = think.push('ing</think> world')
assert.strictEqual(split.content, 'hello  world')
assert.strictEqual(split.reasoning, 'reasoning')

const nodes = markdown.toNodes('# 标题\n\n**加粗** 和 `代码`\n\n- 一\n- 二')
assert.ok(nodes.length >= 3)
assert.strictEqual(models.displayName('agnes-2.5-pro'), '全能旗舰')
assert.strictEqual(models.videoRatioOf('9:16').height, 1280)
assert.strictEqual(models.videoDurationOf(18).numFrames, 441)
assert.deepStrictEqual(models.IMAGE_SIZES, ['1K', '2K', '3K', '4K'])
assert.strictEqual(models.IMAGE_RATIOS.length, 8)
assert.strictEqual(models.VIDEO_RATIOS.length, 5)
assert.strictEqual(models.VIDEO_DURATIONS.length, 4)
assert.deepStrictEqual(models.videoFormFromJob({ prompt: 'old text' }), {
  mode: 'text',
  keyframes: [],
  firstFrame: ''
})
assert.deepStrictEqual(
  models.videoFormFromJob({ mode: 'image', imagePath: '/tmp/a.jpg' }),
  { mode: 'image', keyframes: [], firstFrame: '/tmp/a.jpg' }
)
assert.deepStrictEqual(
  models.videoFormFromJob({
    mode: 'keyframes',
    keyframes: ['/a.jpg', '/b.jpg']
  }),
  { mode: 'keyframes', keyframes: ['/a.jpg', '/b.jpg'], firstFrame: '' }
)
assert.deepStrictEqual(models.imageRefsFromJob({ prompt: 'no refs' }), [])
assert.deepStrictEqual(models.imageRefsFromJob({ refs: [{ path: '/r.jpg' }] }), [
  { path: '/r.jpg' }
])
assert.deepStrictEqual(models.imageRefsFromJob({ refs: ['/a.jpg', '/b.jpg', '/c.jpg'] }), [
  { path: '/a.jpg' },
  { path: '/b.jpg' }
])
assert.deepStrictEqual(layout.fitFrame('16:9', 320, 240, 0), {
  width: 320,
  height: 180
})
assert.deepStrictEqual(layout.navMetrics(), {
  statusBarHeight: 20,
  innerHeight: 44,
  menuRight: 96
})
assert.deepStrictEqual(
  layout.navMetrics({
    getWindowInfo: function () {
      return { statusBarHeight: 47, windowWidth: 390 }
    },
    getMenuButtonBoundingClientRect: function () {
      return { top: 51, height: 32, left: 297, right: 382, width: 85 }
    }
  }),
  {
    statusBarHeight: 47,
    innerHeight: 40,
    menuRight: 97
  }
)

const appConfig = readJson('app.json')
assert.ok(appConfig.pages.indexOf('pages/chat/room') >= 0)
assert.strictEqual(appConfig.window.navigationBarTitleText, '造映AI')
assert.deepStrictEqual(
  appConfig.tabBar.list.map(function (item) {
    return item.text
  }),
  ['对话', '生图', '生视频']
)

const required = [
  'assets/hero-bot.png',
  'components/composer/composer.js',
  'components/md-rich/md-rich.js',
  'components/thinking-block/thinking-block.js',
  'pages/chat/index.js',
  'pages/chat/room.js',
  'pages/image/index.js',
  'pages/video/index.js',
  'utils/agnes.js',
  'utils/sse.js',
  'utils/storage.js'
]
required.forEach(function (file) {
  assert.ok(fs.existsSync(path.join(__dirname, file)), 'missing ' + file)
})

walk(__dirname)
  .filter(function (file) {
    return /\.(json|wxml|wxss)$/.test(file) && /[\\\/](pages|components)[\\\/]/.test(file)
  })
  .forEach(function (file) {
    const source = fs.readFileSync(file, 'utf8')
    assert.ok(!/agnes/i.test(source), 'internal model name leaked to UI: ' + file)
  })

const gitignore = fs.readFileSync(path.join(__dirname, '.gitignore'), 'utf8')
assert.ok(/^config\.js$/m.test(gitignore))
assert.ok(fs.existsSync(path.join(__dirname, 'config.example.js')))

const memory = {}
const requests = []
global.wx = {
  getStorageSync: function (key) {
    return memory[key] == null ? '' : memory[key]
  },
  setStorageSync: function (key, value) {
    memory[key] = value
  },
  request: function (options) {
    requests.push(options)
    if (options.enableChunked && options.data && options.data.stream && options.fail) {
      options.fail({ errMsg: 'request:fail net::ERR_HTTP2_PROTOCOL_ERROR 200' })
    } else if (options.data && options.data.stream === false && options.success) {
      options.success({
        statusCode: 200,
        data: { choices: [{ message: { content: 'hello from fallback' } }] }
      })
    }
    return {
      abort: function () {}
    }
  }
}
const config = require('./config')
const previousKey = config.API_KEY
config.API_KEY = 'test-key'
const imageTask = api.generateImage({
  prompt: 'test image',
  size: '4K',
  ratio: '21:9',
  images: ['data:image/jpeg;base64,AA==']
})
assert.strictEqual(requests[0].data.size, '4K')
assert.strictEqual(requests[0].data.ratio, '21:9')
assert.strictEqual(requests[0].data.extra_body.response_format, 'url')
assert.strictEqual(requests[0].enableHttp2, false)
assert.strictEqual(requests[0].useHighPerformanceMode, false)
assert.deepStrictEqual(requests[0].data.extra_body.image, ['data:image/jpeg;base64,AA=='])
imageTask.abort()

const videoTask = api.createVideo({
  prompt: 'test video',
  width: 720,
  height: 1280,
  numFrames: 441,
  image: 'data:image/jpeg;base64,AA=='
})
assert.strictEqual(requests[1].data.frame_rate, 24)
assert.strictEqual(requests[1].data.num_frames, 441)
assert.strictEqual(requests[1].data.image, 'data:image/jpeg;base64,AA==')
assert.ok(!requests[1].data.extra_body)
videoTask.abort()

const keyframeTask = api.createVideo({
  prompt: 'keyframe video',
  width: 1280,
  height: 720,
  numFrames: 121,
  keyframes: ['data:image/jpeg;base64,AA==', 'data:image/jpeg;base64,BB==']
})
assert.ok(!requests[2].data.image)
assert.strictEqual(requests[2].data.extra_body.mode, 'keyframes')
assert.deepStrictEqual(requests[2].data.extra_body.image, [
  'data:image/jpeg;base64,AA==',
  'data:image/jpeg;base64,BB=='
])
keyframeTask.abort()

let fallbackContent = ''
const chatTask = api.chatStream({
  model: 'agnes-2.0-flash',
  messages: [{ role: 'user', content: 'hi' }],
  onDelta: function (delta) {
    fallbackContent = delta.content
  }
})
assert.ok(requests[3].url.indexOf('/v1/chat/completions') >= 0)
assert.strictEqual(requests[3].enableChunked, true)
assert.strictEqual(requests[3].dataType, 'text')
assert.strictEqual(requests[3].enableHttp2, false)
assert.strictEqual(requests[3].useHighPerformanceMode, false)
assert.strictEqual(requests[3].data.stream, true)
assert.strictEqual(requests[4].enableChunked, false)
assert.strictEqual(requests[4].dataType, 'json')
assert.strictEqual(requests[4].data.stream, false)
assert.strictEqual(requests[4].enableHttp2, false)
assert.strictEqual(fallbackContent, 'hello from fallback')
chatTask.abort()

const poller = require('./utils/video-poller')
assert.ok(poller.isActiveStatus('queued'))
assert.ok(poller.isActiveStatus('pending'))
assert.ok(poller.isActiveStatus(200))
assert.ok(poller.isActiveStatus(''))
assert.ok(!poller.isActiveStatus('completed'))
assert.ok(!poller.isActiveStatus('failed'))
poller.start({
  id: 'cancel-test',
  videoId: 'remote-test',
  status: 'queued',
  progress: 0,
  createdAt: Date.now()
})
assert.ok(poller.isWatching())
poller.cancelLocal()
assert.ok(!poller.isWatching())
assert.ok(memory['agnes:video-jobs'][0].pollingCancelled)
poller.resumeIfNeeded()
assert.ok(!poller.isWatching())
config.API_KEY = previousKey
delete global.wx

walk(__dirname)
  .filter(function (file) {
    return /\.json$/.test(file) && file.indexOf(path.join('.cursor', 'plans')) < 0
  })
  .forEach(function (file) {
    JSON.parse(fs.readFileSync(file, 'utf8'))
  })

walk(__dirname)
  .filter(function (file) {
    return /\.js$/.test(file)
  })
  .forEach(function (file) {
    const source = fs.readFileSync(file, 'utf8')
    assert.doesNotThrow(function () {
      new Function(source)
    }, 'invalid JavaScript: ' + file)
    if (path.basename(file) === 'smoke.test.js') return
    assert.ok(
      !/(?:^|[{,])\s*\[[^\n]+?\]\s*:/.test(source),
      'computed object keys crash WeChat babel helpers: ' + file
    )
  })

walk(__dirname)
  .filter(function (file) {
    return /\.wxml$/.test(file)
  })
  .forEach(function (file) {
    validateWxml(fs.readFileSync(file, 'utf8'), file)
  })

console.log('all smoke checks passed')

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, file), 'utf8'))
}

function walk(directory) {
  const result = []
  fs.readdirSync(directory, { withFileTypes: true }).forEach(function (entry) {
    if (entry.name === '.cursor') return
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) result.push.apply(result, walk(full))
    else result.push(full)
  })
  return result
}

function validateWxml(source, file) {
  const stack = []
  const tags = source.replace(/<!--[\s\S]*?-->/g, '').match(/<\/?[\w-]+(?:\s[^<>]*?)?\/?>/g) || []
  tags.forEach(function (tag) {
    const match = /^<\/?([\w-]+)/.exec(tag)
    if (!match || /\/>$/.test(tag)) return
    if (tag.indexOf('</') === 0) {
      assert.strictEqual(stack.pop(), match[1], 'unbalanced WXML: ' + file)
    } else {
      stack.push(match[1])
    }
  })
  assert.deepStrictEqual(stack, [], 'unclosed WXML tag: ' + file)
}
