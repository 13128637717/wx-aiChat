const models = require('../../utils/models')
const storage = require('../../utils/storage')
const api = require('../../utils/agnes')
const media = require('../../utils/media')
const layout = require('../../utils/layout')

const IDLE_CHIPS = ['文生图', '图生图', '多图合成']

Page({
  data: {
    ratios: models.IMAGE_RATIOS,
    sizes: models.IMAGE_SIZES,
    ratio: '1:1',
    size: '1K',
    prompt: '',
    refs: [],
    generating: false,
    resultUrl: '',
    error: '',
    recent: [],
    currentId: '',
    frameW: 280,
    frameH: 280,
    idleChips: IDLE_CHIPS
  },

  genHandle: null,
  generationSeq: 0,

  onLoad() {
    this.reloadRecent()
  },

  onReady() {
    this.measureFrame()
  },

  onShow() {
    const job = getApp().globalData.restoreImageJob
    if (job) {
      getApp().globalData.restoreImageJob = null
      this.applyJob(job)
    }
    this.reloadRecent()
  },

  applyJob(job) {
    const self = this
    this.setData(
      {
        prompt: job.prompt || '',
        ratio: job.ratio || '1:1',
        size: job.size || '1K',
        refs: models.imageRefsFromJob(job),
        resultUrl: job.url || '',
        error: job.error || '',
        currentId: job.id || '',
        generating: false
      },
      function () {
        self.measureFrame()
      }
    )
  },

  reloadRecent() {
    const recent = storage.getImageJobs().filter(function (j) {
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
    wx.navigateTo({ url: '/pages/works/index?kind=image' })
  },

  newSession() {
    if (this.data.generating) this.cancel()
    const self = this
    this.setData(
      {
        prompt: '',
        refs: [],
        resultUrl: '',
        error: '',
        currentId: '',
        generating: false
      },
      function () {
        self.measureFrame()
      }
    )
  },

  setRatio(e) {
    const self = this
    this.setData({ ratio: e.currentTarget.dataset.v }, function () {
      self.measureFrame()
    })
  },

  setSize(e) {
    this.setData({ size: e.currentTarget.dataset.v })
  },

  onPrompt(e) {
    this.setData({ prompt: e.detail.value })
  },

  addRef() {
    const self = this
    if (this.data.refs.length >= 2) {
      wx.showToast({ title: '最多两张参考图', icon: 'none' })
      return
    }
    media.chooseImages(2 - this.data.refs.length).then(function (files) {
      if (!files.length) return
      const jobs = files.slice(0, 2 - self.data.refs.length).map(function (p) {
        return media.persistLocal(p, 'ref')
      })
      return Promise.all(jobs).then(function (paths) {
        const refs = self.data.refs.concat(
          paths.map(function (path) {
            return { path: path }
          })
        )
        self.setData({ refs: refs.slice(0, 2) })
      })
    }).catch(function () {
      wx.showToast({ title: '参考图读取失败', icon: 'none' })
    })
  },

  removeRef(e) {
    const refs = this.data.refs.slice()
    refs.splice(e.currentTarget.dataset.i, 1)
    this.setData({ refs: refs })
  },

  pickRecent(e) {
    if (this.data.generating) {
      wx.showToast({ title: '生成完成后再切换作品', icon: 'none' })
      return
    }
    const id = e.currentTarget.dataset.id
    const jobs = storage.getImageJobs()
    for (let i = 0; i < jobs.length; i++) {
      if (jobs[i].id === id) {
        this.applyJob(jobs[i])
        return
      }
    }
  },

  preview() {
    if (!this.data.resultUrl) return
    wx.previewImage({ current: this.data.resultUrl, urls: [this.data.resultUrl] })
  },

  saveResult() {
    if (!this.data.resultUrl || this.data.generating) return
    media
      .saveRemoteToAlbum(this.data.resultUrl, 'image')
      .then(function () {
        wx.showToast({ title: '已保存', icon: 'none' })
      })
      .catch(function () {
        wx.showToast({ title: '保存失败，请检查相册权限', icon: 'none' })
      })
  },

  retry() {
    this.generate()
  },

  action() {
    if (this._actionLock) return
    if (this.data.generating) {
      this.cancel()
      return
    }
    this.generate()
  },

  cancel() {
    this.generationSeq += 1
    if (this.genHandle) this.genHandle.abort()
    this.genHandle = null
    this.setData({ generating: false })
  },

  generate() {
    const prompt = (this.data.prompt || '').trim()
    if (!prompt) {
      wx.showToast({ title: '请描述画面', icon: 'none' })
      return
    }
    const self = this
    const seq = ++this.generationSeq
    this._actionLock = true
    this.setData({ generating: true, error: '' })
    setTimeout(function () {
      self._actionLock = false
    }, 400)
    layout
      .afterKeyboard()
      .then(function () {
        if (seq !== self.generationSeq) throw new Error('cancelled')
        return Promise.all(
          self.data.refs.map(function (r) {
            return media.fileToDataUri(r.path)
          })
        )
      })
      .then(function (images) {
        if (seq !== self.generationSeq) throw new Error('cancelled')
        const handle = api.generateImage({
          prompt: prompt,
          size: self.data.size,
          ratio: self.data.ratio,
          images: images
        })
        self.genHandle = handle
        return handle.promise
      })
      .then(function (res) {
        if (seq !== self.generationSeq) return
        const job = {
          id: storage.uid(),
          prompt: prompt,
          size: self.data.size,
          ratio: self.data.ratio,
          refs: snapshotRefs(self.data.refs),
          url: res.url,
          status: 'completed',
          createdAt: Date.now()
        }
        storage.upsertImageJob(job)
        self.genHandle = null
        self.setData({
          generating: false,
          resultUrl: res.url,
          error: '',
          currentId: job.id
        })
        self.reloadRecent()
      })
      .catch(function (err) {
        if (seq !== self.generationSeq) return
        self.genHandle = null
        if (err.message === 'cancelled') {
          self.setData({ generating: false })
          return
        }
        const job = {
          id: storage.uid(),
          prompt: prompt,
          size: self.data.size,
          ratio: self.data.ratio,
          refs: snapshotRefs(self.data.refs),
          url: '',
          status: 'failed',
          error: err.message,
          createdAt: Date.now()
        }
        storage.upsertImageJob(job)
        self.setData({ generating: false, error: err.message, currentId: job.id })
      })
  }
})

function snapshotRefs(refs) {
  return (refs || []).map(function (r) {
    return { path: r.path }
  })
}
