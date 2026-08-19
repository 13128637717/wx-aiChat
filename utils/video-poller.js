const agnes = require('./agnes')
const storage = require('./storage')
const errors = require('./errors')

const POLL_MS = 6000

let timer = null
let stopped = false
let activeJob = null
const listeners = []

function onUpdate(fn) {
  listeners.push(fn)
  return function () {
    const i = listeners.indexOf(fn)
    if (i >= 0) listeners.splice(i, 1)
  }
}

function notify(job) {
  for (let i = 0; i < listeners.length; i++) {
    try {
      listeners[i](job)
    } catch (e) {}
  }
}

function stopTimer() {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
}

function cancelLocal() {
  const job = activeJob
  stopped = true
  stopTimer()
  if (job) {
    job.polling = false
    job.pollingCancelled = true
    storage.upsertVideoJob(job)
    notify(Object.assign({}, job))
  }
  activeJob = null
  return job ? Object.assign({}, job) : null
}

function isActiveStatus(status) {
  const s = agnes.normalizeVideoStatus(status)
  return s !== 'completed' && s !== 'failed'
}

function applyPoll(job, data) {
  const url = agnes.extractVideoUrl(data)
  const status =
    agnes.normalizeVideoStatus(agnes.nestedVideoStatus(data)) ||
    job.status ||
    'queued'
  const progressSource =
    (data && data.data && data.data.progress != null ? data.data : data) || {}
  job.status = status
  job.progress = agnes.normalizeProgress(
    progressSource.progress != null ? progressSource.progress : job.progress
  )
  job.pollingCancelled = false
  job.polling = isActiveStatus(status)
  const poster = agnes.extractVideoPoster(data)
  if (poster) job.poster = poster
  if (url) {
    job.polling = false
    job.status = 'completed'
    job.url = url
    job.error = ''
  } else if (status === 'completed') {
    job.polling = false
    job.status = 'failed'
    job.error = '未返回视频地址'
    job.url = ''
  } else if (status === 'failed') {
    job.polling = false
    job.error = agnes.mapError(data.error || data.message || '生成失败')
  }
  storage.upsertVideoJob(job)
  notify(Object.assign({}, job))
  return job
}

function schedule(job) {
  stopTimer()
  timer = setTimeout(function () {
    loop(job)
  }, POLL_MS)
}

function loop(job) {
  if (stopped) return
  activeJob = job
  agnes
    .pollVideo(job.videoId)
    .then(function (data) {
      if (stopped) return
      if (errors.isRateLimit(data)) {
        schedule(job)
        return
      }
      const next = applyPoll(job, data)
      if (next.status === 'completed' || next.status === 'failed') {
        stopTimer()
        activeJob = null
        return
      }
      schedule(next)
    })
    .catch(function (err) {
      if (stopped) return
      if (errors.isRateLimit(err) || errors.isTransientNetwork(err)) {
        schedule(job)
        return
      }
      job.status = 'failed'
      job.error = agnes.mapError(err.message || err)
      storage.upsertVideoJob(job)
      notify(Object.assign({}, job))
      stopTimer()
      activeJob = null
    })
}

function start(job) {
  stopped = false
  stopTimer()
  activeJob = job
  job.polling = true
  job.pollingCancelled = false
  storage.upsertVideoJob(job)
  notify(Object.assign({}, job))
  loop(job)
}

function refresh(job) {
  if (!job || !job.videoId) return Promise.reject(new Error('没有任务编号'))
  return agnes.pollVideo(job.videoId).then(function (data) {
    if (errors.isRateLimit(data)) return job
    const next = applyPoll(job, data)
    if (isActiveStatus(next.status) && !isWatching()) {
      stopped = false
      loop(next)
    } else if (
      isActiveStatus(next.status) &&
      activeJob &&
      activeJob.id !== next.id
    ) {
      next.polling = false
      next.pollingCancelled = true
      storage.upsertVideoJob(next)
      notify(Object.assign({}, next))
    } else if (!isActiveStatus(next.status)) {
      activeJob = null
    }
    return next
  }).catch(function (err) {
    if (errors.isRateLimit(err) || errors.isTransientNetwork(err)) return job
    throw err
  })
}

function resumeIfNeeded() {
  if (timer || activeJob) return
  const jobs = storage.getVideoJobs()
  let active = null
  for (let i = 0; i < jobs.length; i++) {
    if (
      isActiveStatus(jobs[i].status) &&
      jobs[i].videoId &&
      !jobs[i].pollingCancelled
    ) {
      active = jobs[i]
      break
    }
  }
  if (!active) return
  stopped = false
  activeJob = active
  loop(active)
}

function currentActive() {
  if (activeJob && !stopped) return Object.assign({}, activeJob)
  const jobs = storage.getVideoJobs()
  for (let i = 0; i < jobs.length; i++) {
    if (
      isActiveStatus(jobs[i].status) &&
      jobs[i].videoId &&
      !jobs[i].pollingCancelled
    ) {
      return jobs[i]
    }
  }
  return null
}

function isWatching() {
  return !!activeJob && !stopped
}

module.exports = {
  onUpdate,
  start,
  cancelLocal,
  resumeIfNeeded,
  refresh,
  currentActive,
  isWatching,
  isActiveStatus
}
