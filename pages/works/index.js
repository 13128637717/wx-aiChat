const storage = require('../../utils/storage')
const layout = require('../../utils/layout')
const poller = require('../../utils/video-poller')

Page({
  data: {
    kind: 'image',
    title: '生图历史',
    list: [],
    openId: ''
  },

  onLoad(query) {
    const kind = query.kind === 'video' ? 'video' : 'image'
    this.setData({
      kind: kind,
      title: kind === 'video' ? '生视频历史' : '生图历史'
    })
  },

  onShow() {
    this.reload()
  },

  onBack() {
    wx.navigateBack()
  },

  reload() {
    const kind = this.data.kind
    const raw = kind === 'video' ? storage.getVideoJobs() : storage.getImageJobs()
    const list = raw.map(function (j) {
      return {
        id: j.id,
        prompt: j.prompt || '',
        thumb: j.url || j.imagePath || '',
        status: statusText(j.status, j.error, j.pollingCancelled),
        time: layout.formatTime(j.createdAt),
        canRefresh: kind === 'video' && poller.isActiveStatus(j.status) && j.videoId,
        failed: j.status === 'failed'
      }
    })
    this.setData({ list: list, openId: '' })
  },

  onStart(e) {
    this._sx = e.touches[0].clientX
    this._sid = e.currentTarget.dataset.id
  },

  onEnd(e) {
    const dx = e.changedTouches[0].clientX - this._sx
    if (dx < -48) this.setData({ openId: this._sid })
    else if (dx > 24) this.setData({ openId: '' })
  },

  open(e) {
    const id = e.currentTarget.dataset.id
    if (this.data.openId === id) {
      this.setData({ openId: '' })
      return
    }
    const jobs = this.data.kind === 'video' ? storage.getVideoJobs() : storage.getImageJobs()
    let job = null
    for (let i = 0; i < jobs.length; i++) {
      if (jobs[i].id === id) job = jobs[i]
    }
    if (!job) return
    if (this.data.kind === 'video') {
      getApp().globalData.restoreVideoJob = job
      wx.switchTab({ url: '/pages/video/index' })
    } else {
      getApp().globalData.restoreImageJob = job
      wx.switchTab({ url: '/pages/image/index' })
    }
  },

  refresh(e) {
    const id = e.currentTarget.dataset.id
    const job = storage.findVideoJob(id)
    if (!job) return
    const self = this
    poller.refresh(job).then(function () {
      self.reload()
    }).catch(function (err) {
      wx.showToast({ title: err.message || '刷新失败', icon: 'none' })
    })
  },

  remove(e) {
    const id = e.currentTarget.dataset.id
    if (this.data.kind === 'video') {
      const active = poller.currentActive()
      if (active && (active.id === id || active.videoId === id)) {
        poller.cancelLocal()
      }
      storage.removeVideoJob(id)
    } else {
      storage.removeImageJob(id)
    }
    this.reload()
  }
})

function statusText(status, error, pollingCancelled) {
  if (pollingCancelled) return '已停止轮询'
  if (status === 'completed') return '已完成'
  if (status === 'failed') return error || '失败'
  if (status === 'queued') return '排队中'
  if (status === 'in_progress' || status === 'processing') return '生成中'
  return ''
}
