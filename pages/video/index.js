const models = require('../../utils/models')
const storage = require('../../utils/storage')
const api = require('../../utils/agnes')
const errors = require('../../utils/errors')
const media = require('../../utils/media')
const layout = require('../../utils/layout')
const poller = require('../../utils/video-poller')

const IDLE_CHIPS = ['文生视频', '图生视频', '关键帧']
const KEYFRAME_MAX = 4
const MODES = [
  { id: 'text', label: '文本' },
  { id: 'image', label: '图片' },
  { id: 'keyframes', label: '关键帧' }
]

Page({
  data: {
    modes: MODES,
    mode: 'text',
    ratios: models.VIDEO_RATIOS,
    durations: models.VIDEO_DURATIONS,
    ratio: '16:9',
    ratioHint: '16:9 横版视频',
    seconds: 5,
    prompt: '',
    promptPlaceholder: '主体 + 动作 + 镜头…',
    firstFrame: '',
    keyframes: [],
    generating: false,
    progress: 0,
    statusText: '',
    resultUrl: '',
    error: '',
    recent: [],
    currentId: '',
    frameW: 280,
    frameH: 158,
    idleChips: IDLE_CHIPS
  },

  offUpdate: null,
  jobId: '',
  createHandle: null,
  generationSeq: 0,

  onLoad() {
    const self = this
    this.offUpdate = poller.onUpdate(function (job) {
      if (self.jobId && self.jobId === job.id) self.applyJob(job, false)
    })
    this.reloadRecent()
  },

  onReady() {
    this.measureFrame()
  },

  onShow() {
    poller.resumeIfNeeded()
    const restore = getApp().globalData.restoreVideoJob
    if (restore) {
      getApp().globalData.restoreVideoJob = null
      this.applyJob(restore, true)
    } else if (!this.data.generating && !this.createHandle) {
      const active = poller.currentActive()
      if (active) this.applyJob(active, true)
    }
    this.reloadRecent()
  },

  onUnload() {
    if (this.offUpdate) this.offUpdate()
  },

  applyJob(job, fillForm) {
    if (!job) return
    const active =
      !job.pollingCancelled &&
      (job.polling || poller.isActiveStatus(job.status))
    const patch = {
      generating: active,
      progress: job.progress || 0,
      statusText: statusLabel(job.status, job.pollingCancelled),
      resultUrl: job.url || '',
      error: job.error || '',
      currentId: job.id || ''
    }
    this.jobId = job.id
    if (fillForm) {
      patch.prompt = job.prompt || this.data.prompt
      patch.ratio = job.ratio || this.data.ratio
      patch.seconds = job.seconds || this.data.seconds
      const form = models.videoFormFromJob(job)
      patch.mode = form.mode
      patch.keyframes = form.keyframes
      patch.firstFrame = form.firstFrame
      patch.promptPlaceholder = placeholderOf(form.mode)
      const spec = models.videoRatioOf(patch.ratio)
      patch.ratioHint = spec.hint
    }
    const self = this
    this.setData(patch, function () {
      if (fillForm) self.measureFrame()
    })
    if (!active) this.reloadRecent()
  },

  reloadRecent() {
    const recent = storage.getVideoJobs().filter(function (j) {
      return j.status === 'completed' && j.url
    }).slice(0, 6)
    const self = this
    this.setData({ recent: recent }, function () {
      self.measureFrame()
    })
  },

  measureFrame() {
    const self = this
    this.createSelectorQuery()
      .select('.stage')
      .boundingClientRect(function (rect) {
        if (!rect) return
        const f = layout.fitFrame(self.data.ratio, rect.width, rect.height, 12)
        self.setData({ frameW: f.width, frameH: f.height })
      })
      .exec()
  },

  openWorks() {
    wx.navigateTo({ url: '/pages/works/index?kind=video' })
  },

  newSession() {
    if (this.data.generating) this.cancelGeneration()
    this.jobId = ''
    const self = this
    this.setData(
      {
        prompt: '',
        firstFrame: '',
        keyframes: [],
        resultUrl: '',
        error: '',
        currentId: '',
        generating: false,
        progress: 0,
        statusText: ''
      },
      function () {
        self.measureFrame()
      }
    )
  },

  setMode(e) {
    const mode = e.currentTarget.dataset.v
    this.setData({ mode: mode, promptPlaceholder: placeholderOf(mode) })
  },

  setRatio(e) {
    const ratio = e.currentTarget.dataset.v
    const spec = models.videoRatioOf(ratio)
    const self = this
    this.setData({ ratio: ratio, ratioHint: spec.hint }, function () {
      self.measureFrame()
    })
  },

  setDuration(e) {
    this.setData({ seconds: Number(e.currentTarget.dataset.v) })
  },

  onPrompt(e) {
    this.setData({ prompt: e.detail.value })
  },

  addFrame() {
    const self = this
    media.chooseImages(1).then(function (files) {
      if (!files[0]) return
      return media.persistLocal(files[0], 'frame').then(function (path) {
        self.setData({
          firstFrame: path,
          mode: 'image',
          promptPlaceholder: placeholderOf('image')
        })
      })
    }).catch(function () {
      wx.showToast({ title: '首帧读取失败', icon: 'none' })
    })
  },

  removeFrame() {
    this.setData({ firstFrame: '' })
  },

  addKeyframe() {
    const self = this
    const remain = KEYFRAME_MAX - this.data.keyframes.length
    if (remain <= 0) {
      wx.showToast({ title: '最多四张关键帧', icon: 'none' })
      return
    }
    media.chooseImages(remain).then(function (files) {
      if (!files.length) return
      const jobs = files.slice(0, remain).map(function (p) {
        return media.persistLocal(p, 'frame')
      })
      return Promise.all(jobs).then(function (paths) {
        const keyframes = self.data.keyframes.concat(paths).slice(0, KEYFRAME_MAX)
        self.setData({
          keyframes: keyframes,
          mode: 'keyframes',
          promptPlaceholder: placeholderOf('keyframes')
        })
      })
    }).catch(function () {
      wx.showToast({ title: '关键帧读取失败', icon: 'none' })
    })
  },

  removeKeyframe(e) {
    const keyframes = this.data.keyframes.slice()
    keyframes.splice(e.currentTarget.dataset.i, 1)
    this.setData({ keyframes: keyframes })
  },

  pickRecent(e) {
    if (poller.isWatching()) {
      wx.showToast({ title: '生成完成后再切换作品', icon: 'none' })
      return
    }
    const id = e.currentTarget.dataset.id
    const jobs = storage.getVideoJobs()
    for (let i = 0; i < jobs.length; i++) {
      if (jobs[i].id === id) {
        this.applyJob(jobs[i], true)
        return
      }
    }
  },

  saveResult() {
    if (!this.data.resultUrl || this.data.generating) return
    media
      .saveRemoteToAlbum(this.data.resultUrl, 'video')
      .then(function () {
        wx.showToast({ title: '已保存', icon: 'none' })
      })
      .catch(function () {
        wx.showToast({ title: '保存失败，请检查相册权限', icon: 'none' })
      })
  },

  enterFullscreen() {
    if (!this.data.resultUrl) return
    wx.createVideoContext('player', this).requestFullScreen({ direction: 0 })
  },

  retry() {
    const job = storage.findVideoJob(this.jobId || this.data.currentId)
    if (job && job.videoId && errors.isRateLimit(job.error)) {
      job.status = 'in_progress'
      job.error = ''
      job.pollingCancelled = false
      this.jobId = job.id
      poller.start(job)
      return
    }
    this.generate()
  },

  action() {
    if (this._actionLock) return
    if (this.data.generating) {
      this.cancelGeneration()
      return
    }
    this.generate()
  },

  cancelGeneration() {
    this.generationSeq += 1
    if (this.createHandle) this.createHandle.abort()
    this.createHandle = null
    const stoppedJob = poller.isWatching() ? poller.cancelLocal() : null
    this.setData({
      generating: false,
      statusText: stoppedJob ? '已停止轮询' : '已取消'
    })
  },

  generate() {
    const prompt = (this.data.prompt || '').trim()
    if (!prompt) {
      wx.showToast({ title: '请写下镜头', icon: 'none' })
      return
    }
    if (this.data.mode === 'image' && !this.data.firstFrame) {
      wx.showToast({ title: '请添加首帧', icon: 'none' })
      return
    }
    if (this.data.mode === 'keyframes' && this.data.keyframes.length < 2) {
      wx.showToast({ title: '请至少添加两张关键帧', icon: 'none' })
      return
    }
    if (poller.isWatching()) {
      wx.showToast({ title: '已有任务进行中', icon: 'none' })
      return
    }

    const spec = models.videoRatioOf(this.data.ratio)
    const dur = models.videoDurationOf(this.data.seconds)
    const self = this
    const seq = ++this.generationSeq
    this._actionLock = true
    this.setData({
      generating: true,
      error: '',
      resultUrl: '',
      progress: 0,
      statusText: '排队中'
    })
    setTimeout(function () {
      self._actionLock = false
    }, 400)

    layout
      .afterKeyboard()
      .then(function () {
        if (seq !== self.generationSeq) throw new Error('cancelled')
        if (self.data.mode === 'keyframes') {
          return Promise.all(
            self.data.keyframes.map(function (path) {
              return media.fileToDataUri(path)
            })
          )
        }
        if (self.data.mode === 'image') {
          return media.fileToDataUri(self.data.firstFrame)
        }
        return ''
      })
      .then(function (mediaValue) {
        if (seq !== self.generationSeq) throw new Error('cancelled')
        const payload = {
          prompt: prompt,
          width: spec.width,
          height: spec.height,
          numFrames: dur.numFrames
        }
        if (self.data.mode === 'keyframes') payload.keyframes = mediaValue
        else if (self.data.mode === 'image') payload.image = mediaValue
        const handle = api.createVideo(payload)
        self.createHandle = handle
        return handle.promise
      })
      .then(function (created) {
        if (seq !== self.generationSeq) return
        self.createHandle = null
        let imagePath = ''
        if (self.data.mode === 'keyframes') imagePath = self.data.keyframes[0] || ''
        else if (self.data.mode === 'image') imagePath = self.data.firstFrame
        const job = {
          id: storage.uid(),
          videoId: created.videoId,
          prompt: prompt,
          ratio: spec.ratio,
          seconds: dur.seconds,
          width: spec.width,
          height: spec.height,
          mode: self.data.mode,
          keyframes: self.data.mode === 'keyframes' ? self.data.keyframes.slice() : [],
          imagePath: imagePath,
          poster: imagePath,
          url: '',
          status: created.status || 'queued',
          progress: 0,
          error: '',
          createdAt: Date.now()
        }
        self.jobId = job.id
        poller.start(job)
      })
      .catch(function (err) {
        if (seq !== self.generationSeq || err.message === 'cancelled') return
        self.createHandle = null
        self.setData({
          generating: false,
          error: err.message,
          statusText: ''
        })
      })
  }
})

function placeholderOf(mode) {
  if (mode === 'keyframes') return '描述关键帧之间的过渡…'
  if (mode === 'image') return '描述动作与镜头运动…'
  return '主体 + 动作 + 镜头…'
}

function statusLabel(status, pollingCancelled) {
  if (pollingCancelled) return '已停止轮询'
  if (status === 'queued') return '排队中'
  if (status === 'in_progress' || status === 'processing') return '生成中'
  if (status === 'completed') return ''
  if (status === 'failed') return '失败'
  return '生成中'
}
