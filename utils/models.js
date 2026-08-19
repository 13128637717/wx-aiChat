const CAPABILITIES = [
  {
    id: 'vision',
    name: '极速轻快',
    model: 'agnes-2.0-flash',
    hint: '快速高效、效率助手、图像理解',
    desc: '极速问答、识图与多步工具任务',
    tags: ['效率助手', '图像理解', '工具调用', '多步任务'],
    suggestions: ['描述这张图', '从截图里提取信息', '把这件事拆成步骤']
  },
  {
    id: 'flash',
    name: '闪速编码',
    model: 'agnes-2.5-flash',
    hint: '编码专项、智能体、多模态',
    desc: '全量升级的编码、智能体与多模态理解',
    tags: ['代码生成', '调试重构', '智能体工作流', '多模态理解'],
    suggestions: ['审查这段 TypeScript', '给函数补测试', '分析这张截图']
  },
  {
    id: 'alpha',
    name: '前沿推理',
    model: 'agnes-2.5-pro-alpha',
    hint: '科学推理、长上下文（打榜预览）',
    desc: '打榜预览版，适合科学推理与长文分析',
    tags: ['科学推理', '长文分析', '智能体编码', '多模态推理'],
    suggestions: ['从这张架构图找故障点', '推导这道题的中间步骤', '把长文档做成可引用结论']
  },
  {
    id: 'pro',
    name: '全能旗舰',
    model: 'agnes-2.5-pro',
    hint: '高级编码、深度推理、长上下文',
    desc: '稳定旗舰，适合高级编码、深度推理与长文',
    tags: ['高级编码', '深度推理', '长文分析', '智能体工作流'],
    suggestions: ['解释乐观锁与悲观锁取舍', '写一份拆服务迁移计划', '审查这段 API 的安全风险']
  }
]

const IMAGE_MODEL = 'agnes-image-2.1-flash'
const VIDEO_MODEL = 'agnes-video-v2.0'

const IMAGE_RATIOS = ['1:1', '3:4', '4:3', '16:9', '9:16', '2:3', '3:2', '21:9']
const IMAGE_SIZES = ['1K', '2K', '3K', '4K']

const VIDEO_RATIOS = [
  { ratio: '16:9', width: 1280, height: 720, hint: '16:9 横版视频' },
  { ratio: '9:16', width: 720, height: 1280, hint: '9:16 竖版短视频' },
  { ratio: '1:1', width: 720, height: 720, hint: '1:1 方形信息流' },
  { ratio: '4:3', width: 960, height: 720, hint: '4:3 传统横版' },
  { ratio: '3:4', width: 720, height: 960, hint: '3:4 竖版肖像' }
]

const VIDEO_DURATIONS = [
  { seconds: 3, numFrames: 81, label: '3秒' },
  { seconds: 5, numFrames: 121, label: '5秒' },
  { seconds: 10, numFrames: 241, label: '10秒' },
  { seconds: 18, numFrames: 441, label: '18秒' }
]

function byModel(model) {
  for (let i = 0; i < CAPABILITIES.length; i++) {
    if (CAPABILITIES[i].model === model) return CAPABILITIES[i]
  }
  return CAPABILITIES[0]
}

function byId(id) {
  for (let i = 0; i < CAPABILITIES.length; i++) {
    if (CAPABILITIES[i].id === id) return CAPABILITIES[i]
  }
  return CAPABILITIES[0]
}

function displayName(model) {
  return byModel(model).name
}

function videoRatioOf(ratio) {
  for (let i = 0; i < VIDEO_RATIOS.length; i++) {
    if (VIDEO_RATIOS[i].ratio === ratio) return VIDEO_RATIOS[i]
  }
  return VIDEO_RATIOS[0]
}

function videoDurationOf(seconds) {
  for (let i = 0; i < VIDEO_DURATIONS.length; i++) {
    if (VIDEO_DURATIONS[i].seconds === seconds) return VIDEO_DURATIONS[i]
  }
  return VIDEO_DURATIONS[1]
}

function videoFormFromJob(job) {
  const frames = job && job.keyframes && job.keyframes.length ? job.keyframes.slice() : []
  if (job && (job.mode === 'keyframes' || frames.length >= 2)) {
    return { mode: 'keyframes', keyframes: frames, firstFrame: '' }
  }
  if (job && (job.mode === 'image' || job.imagePath)) {
    return { mode: 'image', keyframes: [], firstFrame: job.imagePath || '' }
  }
  return { mode: 'text', keyframes: [], firstFrame: '' }
}

function imageRefsFromJob(job) {
  const list = job && job.refs
  if (!Array.isArray(list)) return []
  const refs = []
  for (let i = 0; i < list.length && refs.length < 2; i++) {
    const item = list[i]
    const path = typeof item === 'string' ? item : item && item.path
    if (path) refs.push({ path: path })
  }
  return refs
}

module.exports = {
  CAPABILITIES,
  IMAGE_MODEL,
  VIDEO_MODEL,
  IMAGE_RATIOS,
  IMAGE_SIZES,
  VIDEO_RATIOS,
  VIDEO_DURATIONS,
  byModel,
  byId,
  displayName,
  videoRatioOf,
  videoDurationOf,
  videoFormFromJob,
  imageRefsFromJob
}
