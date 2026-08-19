const models = require('../../utils/models')
const storage = require('../../utils/storage')
const api = require('../../utils/agnes')
const media = require('../../utils/media')
const layout = require('../../utils/layout')

Page({
  data: {
    caps: models.CAPABILITIES,
    cap: models.CAPABILITIES[0],
    thinking: false,
    input: '',
    messages: [],
    streaming: false,
    convId: '',
    attaches: [],
    sheetOpen: false,
    anchor: ''
  },

  streamHandle: null,
  streamSeq: 0,
  lastPaint: 0,
  destroyed: false,
  _followTail: true,
  _pinning: false,
  _pinTimer: null,
  _touched: false,

  onLoad(query) {
    this.boot(query || {})
  },

  onUnload() {
    if (this.data.streaming && this.data.messages.length) {
      const messages = this.data.messages.slice()
      const index = messages.length - 1
      const last = Object.assign({}, messages[index], this._pending || {})
      if (
        last.role === 'assistant' &&
        !last.content &&
        !last.thinking &&
        !last.error
      ) {
        messages.pop()
      } else {
        messages[index] = Object.assign(last, { streaming: false })
      }
      this.persist(messages)
    }
    this.destroyed = true
    this.streamSeq += 1
    if (this.streamHandle) this.streamHandle.abort()
  },

  boot(query) {
    const settings = storage.getSettings()
    const id = query.conversationId || storage.uid()
    const list = storage.getConversations()
    let cap = models.byModel(settings.model)
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        cap = models.byModel(list[i].model)
        break
      }
    }
    const messages = storage.getMessages(id)
    this._followTail = true
    this.setData({
      convId: id,
      messages: messages,
      cap: cap,
      thinking: settings.thinking,
      input: safeDecode(query.prefill || ''),
      anchor: messages.length ? 'thread-end' : ''
    })
  },

  goBack() {
    wx.navigateBack({
      fail: function () {
        wx.switchTab({ url: '/pages/chat/index' })
      }
    })
  },

  newChat() {
    if (this.streamHandle) this.streamHandle.abort()
    this.streamSeq += 1
    this.streamHandle = null
    this._pending = null
    this._followTail = true
    this.setData({
      convId: storage.uid(),
      messages: [],
      input: '',
      attaches: [],
      streaming: false,
      anchor: ''
    })
  },

  openSheet() {
    this.setData({ sheetOpen: true })
  },

  closeSheet() {
    this.setData({ sheetOpen: false })
  },

  noop() {},

  pickCap(e) {
    const cap = models.byId(e.currentTarget.dataset.id)
    storage.saveSettings({ model: cap.model })
    this.setData({ cap: cap, sheetOpen: false })
    const meta = this.currentMeta()
    if (meta) {
      storage.upsertConversation({
        id: this.data.convId,
        title: meta.title,
        summary: meta.summary,
        model: cap.model,
        updatedAt: Date.now()
      })
    }
  },

  currentMeta() {
    const list = storage.getConversations()
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === this.data.convId) return list[i]
    }
    return null
  },

  onInput(e) {
    this.setData({ input: e.detail.value })
  },

  onComposerKeyboard(e) {
    if ((e.detail && e.detail.height) <= 0) return
    this._followTail = true
    this.setData(this.followPatch())
  },

  onThreadTouch() {
    this._touched = true
  },

  onThreadScroll(e) {
    const delta = e.detail && e.detail.deltaY
    if (!(delta < 0)) return
    if (this._pinning && !this._touched) return
    this._followTail = false
    this._touched = false
  },

  onThreadBottom() {
    this._followTail = true
  },

  followPatch() {
    if (!this._followTail) return {}
    this._pinning = true
    const self = this
    if (this._pinTimer) clearTimeout(this._pinTimer)
    this._pinTimer = setTimeout(function () {
      self._pinning = false
      self._pinTimer = null
    }, 50)
    return { anchor: nextPin(this.data.anchor) }
  },

  toggleThink() {
    const thinking = !this.data.thinking
    storage.saveSettings({ thinking: thinking })
    this.setData({ thinking: thinking })
  },

  addImage() {
    const self = this
    if (this.data.attaches.length >= 3) {
      wx.showToast({ title: '最多选择三张图片', icon: 'none' })
      return
    }
    media
      .chooseImages(1)
      .then(function (files) {
        if (!files.length) return null
        return media.persistLocal(files[0], 'chat')
      })
      .then(function (path) {
        if (!path) return
        self.setData({ attaches: self.data.attaches.concat([{ path: path }]) })
      })
      .catch(function () {
        wx.showToast({ title: '图片读取失败，请重试', icon: 'none' })
      })
  },

  removeAttach(e) {
    const attaches = this.data.attaches.slice()
    attaches.splice(e.currentTarget.dataset.i, 1)
    this.setData({ attaches: attaches })
  },

  previewAttach(e) {
    const urls = this.data.attaches.map(function (item) {
      return item.path
    })
    wx.previewImage({ current: urls[e.currentTarget.dataset.i], urls: urls })
  },

  previewMsgImage(e) {
    wx.previewImage({
      current: e.currentTarget.dataset.src,
      urls: [e.currentTarget.dataset.src]
    })
  },

  useSuggestion(e) {
    this.setData({ input: e.currentTarget.dataset.text || '' })
  },

  send() {
    if (this.data.streaming) {
      this.stopStream()
      return
    }
    this.doSend()
  },

  stopStream() {
    if (this.streamHandle) {
      this.streamHandle.abort()
      return
    }
    if (!this.data.streaming) return
    this.streamSeq += 1
    const messages = this.data.messages.slice()
    const last = messages[messages.length - 1]
    if (
      last &&
      last.role === 'assistant' &&
      !last.content &&
      !last.thinking &&
      !last.error
    ) {
      messages.pop()
    }
    this.setData({ messages: messages, streaming: false })
    this.persist(messages)
  },

  doSend() {
    const text = (this.data.input || '').trim()
    const attaches = this.data.attaches.slice()
    if (!text && !attaches.length) return

    const cap = this.data.cap
    const convId = this.data.convId || storage.uid()
    const current = this.currentMeta()
    const userMsg = {
      id: storage.uid(),
      role: 'user',
      content: text,
      images: attaches,
      createdAt: Date.now()
    }
    const assistantMsg = {
      id: storage.uid(),
      role: 'assistant',
      content: '',
      thinking: '',
      streaming: true,
      error: '',
      createdAt: Date.now()
    }
    const messages = this.data.messages.concat([userMsg, assistantMsg])
    const title = current
      ? current.title
      : layout.truncate(text || '图片提问', 18)

    storage.upsertConversation({
      id: convId,
      title: title,
      summary: layout.truncate(text || '图片提问', 26),
      model: cap.model,
      updatedAt: Date.now()
    })
    storage.saveMessages(convId, messages)

    this._followTail = true
    this.setData(
      Object.assign(
        {
          convId: convId,
          messages: messages,
          input: '',
          attaches: [],
          streaming: true
        },
        this.followPatch()
      )
    )

    const self = this
    const seq = ++this.streamSeq
    layout
      .afterKeyboard()
      .then(function () {
        if (seq !== self.streamSeq) return null
        return self.toApiMessages(messages.slice(0, -1))
      })
      .then(function (apiMessages) {
        if (!apiMessages || seq !== self.streamSeq) return null
        const handle = api.chatStream({
          model: cap.model,
          messages: apiMessages,
          thinking: self.data.thinking,
          onDelta: function (delta) {
            if (seq === self.streamSeq) self.paintLast(delta)
          }
        })
        self.streamHandle = handle
        return handle.promise
      })
      .then(function (result) {
        if (result && seq === self.streamSeq) self.finishLast(result)
      })
      .catch(function (err) {
        if (seq === self.streamSeq) {
          self.failLast(api.mapError(err.message || err || '对话失败'))
        }
      })
  },

  toApiMessages(messages) {
    const jobs = []
    for (let i = 0; i < messages.length; i++) jobs.push(toOne(messages[i]))
    return Promise.all(jobs).then(function (list) {
      return list.filter(function (message) {
        return message
      })
    })
  },

  paintLast(delta) {
    const index = this.data.messages.length - 1
    if (index < 0 || this.destroyed) return
    const last = Object.assign({}, this.data.messages[index], {
      content: delta.content,
      thinking: delta.thinking,
      streaming: true
    })
    const now = Date.now()
    if (now - this.lastPaint < 48) {
      this._pending = last
      return
    }
    this.lastPaint = now
    this._pending = null
    this.setData(messagePatch(index, last, this.followPatch()))
  },

  finishLast(result) {
    const index = this.data.messages.length - 1
    if (index < 0 || this.destroyed) return
    const pending = this._pending
    const current = this.data.messages[index]
    const content = result.content || (pending && pending.content) || current.content
    const thinking =
      result.thinking || (pending && pending.thinking) || current.thinking

    this._pending = null
    this.streamHandle = null
    if (result.aborted && !content && !thinking) {
      const messages = this.data.messages.slice(0, -1)
      this.setData({ messages: messages, streaming: false })
      this.persist(messages)
      return
    }

    const last = Object.assign({}, current, {
      content: content,
      thinking: thinking,
      streaming: false,
      error: ''
    })
    this.setData(
      messagePatch(index, last, Object.assign({ streaming: false }, this.followPatch()))
    )
    this.persist()
  },

  failLast(message) {
    const index = this.data.messages.length - 1
    this.streamHandle = null
    if (index < 0 || this.destroyed) {
      if (!this.destroyed) this.setData({ streaming: false })
      return
    }
    const last = Object.assign({}, this.data.messages[index], {
      streaming: false,
      error: message
    })
    this.setData(messagePatch(index, last, { streaming: false }))
    this.persist()
    wx.showToast({ title: message, icon: 'none' })
  },

  persist(nextMessages) {
    const messages = nextMessages || this.data.messages
    if (!this.data.convId || !messages.length) return
    storage.saveMessages(this.data.convId, messages)
    const meta = this.currentMeta()
    storage.upsertConversation({
      id: this.data.convId,
      title: (meta && meta.title) || '新对话',
      summary: latestSummary(messages),
      model: this.data.cap.model,
      updatedAt: Date.now()
    })
  }
})

function messagePatch(index, last, extra) {
  const data = Object.assign({}, extra)
  data['messages[' + index + ']'] = last
  return data
}

function nextPin(current) {
  return current === 'thread-end' ? 'thread-end-pin' : 'thread-end'
}

function toOne(message) {
  if (message.role === 'assistant') {
    if (!message.content) return Promise.resolve(null)
    return Promise.resolve({ role: 'assistant', content: message.content })
  }
  if (message.images && message.images.length) {
    const reads = message.images.map(function (image) {
      if (image.dataUri) return Promise.resolve(image.dataUri)
      return media.fileToDataUri(image.path)
    })
    return Promise.all(reads).then(function (uris) {
      const content = []
      if (message.content) content.push({ type: 'text', text: message.content })
      for (let i = 0; i < uris.length; i++) {
        content.push({ type: 'image_url', image_url: { url: uris[i] } })
      }
      return { role: 'user', content: content }
    })
  }
  return Promise.resolve({ role: 'user', content: message.content || '' })
}

function latestSummary(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const value = messages[i].content || messages[i].error
    if (value) return layout.truncate(value, 26)
  }
  return '图片提问'
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value)
  } catch (e) {
    return value
  }
}
