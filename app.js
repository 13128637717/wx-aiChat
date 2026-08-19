const videoPoller = require('./utils/video-poller')

App({
  globalData: {
    restoreImageJob: null,
    restoreVideoJob: null
  },
  onLaunch() {
    videoPoller.resumeIfNeeded()
  },
  onShow() {
    videoPoller.resumeIfNeeded()
  }
})
