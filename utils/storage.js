function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

const KEY = {
  settings: 'agnes:settings',
  conversations: 'agnes:conversations',
  imageJobs: 'agnes:image-jobs',
  videoJobs: 'agnes:video-jobs'
}

function convKey(id) {
  return 'agnes:conv:' + id
}

function readJson(key, fallback) {
  try {
    const v = wx.getStorageSync(key)
    if (v === '' || v == null) return fallback
    return v
  } catch (e) {
    return fallback
  }
}

function writeJson(key, value) {
  wx.setStorageSync(key, value)
}

function getSettings() {
  const s = readJson(KEY.settings, {})
  return {
    model: s.model || 'agnes-2.5-flash',
    thinking: !!s.thinking
  }
}

function saveSettings(partial) {
  const next = Object.assign({}, getSettings(), partial)
  writeJson(KEY.settings, next)
  return next
}

function getConversations() {
  const list = readJson(KEY.conversations, [])
  return Array.isArray(list) ? list : []
}

function saveConversations(list) {
  writeJson(KEY.conversations, list || [])
}

function getMessages(id) {
  if (!id) return []
  const list = readJson(convKey(id), [])
  return Array.isArray(list) ? list : []
}

function saveMessages(id, messages) {
  if (!id) return
  writeJson(convKey(id), messages || [])
}

function upsertConversation(meta) {
  let previous = null
  const current = getConversations()
  for (let i = 0; i < current.length; i++) {
    if (current[i].id === meta.id) {
      previous = current[i]
      break
    }
  }
  const list = current.filter(function (c) {
    return c.id !== meta.id
  })
  list.unshift({
    id: meta.id,
    title: meta.title || (previous && previous.title) || '新对话',
    summary:
      meta.summary != null ? meta.summary : (previous && previous.summary) || '',
    model: meta.model || (previous && previous.model),
    createdAt: (previous && previous.createdAt) || meta.createdAt || Date.now(),
    updatedAt: meta.updatedAt || Date.now()
  })
  saveConversations(list)
}

function removeConversation(id) {
  saveConversations(
    getConversations().filter(function (c) {
      return c.id !== id
    })
  )
  try {
    wx.removeStorageSync(convKey(id))
  } catch (e) {}
}

function getImageJobs() {
  const list = readJson(KEY.imageJobs, [])
  return Array.isArray(list) ? list : []
}

function saveImageJobs(list) {
  writeJson(KEY.imageJobs, (list || []).slice(0, 40))
}

function upsertImageJob(job) {
  const list = getImageJobs().filter(function (j) {
    return j.id !== job.id
  })
  list.unshift(job)
  saveImageJobs(list)
  return job
}

function removeImageJob(id) {
  saveImageJobs(
    getImageJobs().filter(function (j) {
      return j.id !== id
    })
  )
}

function getVideoJobs() {
  const list = readJson(KEY.videoJobs, [])
  return Array.isArray(list) ? list : []
}

function saveVideoJobs(list) {
  writeJson(KEY.videoJobs, (list || []).slice(0, 40))
}

function upsertVideoJob(job) {
  const list = getVideoJobs().filter(function (j) {
    return j.id !== job.id
  })
  list.unshift(job)
  saveVideoJobs(list)
  return job
}

function removeVideoJob(id) {
  saveVideoJobs(
    getVideoJobs().filter(function (j) {
      return j.id !== id
    })
  )
}

function findVideoJob(id) {
  const list = getVideoJobs()
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id || list[i].videoId === id) return list[i]
  }
  return null
}

module.exports = {
  uid,
  getSettings,
  saveSettings,
  getConversations,
  saveConversations,
  getMessages,
  saveMessages,
  upsertConversation,
  removeConversation,
  getImageJobs,
  saveImageJobs,
  upsertImageJob,
  removeImageJob,
  getVideoJobs,
  saveVideoJobs,
  upsertVideoJob,
  removeVideoJob,
  findVideoJob
}
