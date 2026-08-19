const models = require('../../utils/models')
const storage = require('../../utils/storage')
const layout = require('../../utils/layout')

Page({
  data: {
    statusBarHeight: 20,
    innerHeight: 44,
    menuRight: 96,
    cap: models.CAPABILITIES[0],
    history: [],
    visibleHistory: [],
    hasHistory: false,
    searchOpen: false,
    query: '',
    editing: false,
    openId: ''
  },

  onLoad() {
    this.setData(layout.navMetrics())
  },

  onShow() {
    const settings = storage.getSettings()
    this.setData({ cap: models.byModel(settings.model) })
    this.reload()
  },

  reload() {
    const history = storage.getConversations().map(decorateConversation)
    this.setData({
      history: history,
      hasHistory: history.length > 0,
      editing: history.length ? this.data.editing : false,
      openId: ''
    })
    this.applyFilter(history, this.data.query)
  },

  applyFilter(history, rawQuery) {
    const query = String(rawQuery || '').trim().toLowerCase()
    const visible = query
      ? history.filter(function (item) {
          return (
            String(item.title || '').toLowerCase().indexOf(query) >= 0 ||
            String(item.summary || '').toLowerCase().indexOf(query) >= 0
          )
        })
      : history
    this.setData({ visibleHistory: visible })
  },

  newChat() {
    this.openRoom(storage.uid(), '')
  },

  openConversation(e) {
    const id = e.currentTarget.dataset.id
    if (this._swiped) {
      this._swiped = false
      return
    }
    if (this.data.openId === id) {
      this.setData({ openId: '' })
      return
    }
    if (this.data.editing) return
    this.openRoom(id, '')
  },

  useSuggestion(e) {
    this.openRoom(storage.uid(), e.currentTarget.dataset.text || '')
  },

  openRoom(id, prefill) {
    let url = '/pages/chat/room?conversationId=' + encodeURIComponent(id)
    if (prefill) url += '&prefill=' + encodeURIComponent(prefill)
    wx.navigateTo({ url: url })
  },

  toggleSearch() {
    const searchOpen = !this.data.searchOpen
    const query = searchOpen ? this.data.query : ''
    this.setData({ searchOpen: searchOpen, query: query })
    this.applyFilter(this.data.history, query)
  },

  onSearch(e) {
    const query = e.detail.value || ''
    this.setData({ query: query })
    this.applyFilter(this.data.history, query)
  },

  clearSearch() {
    this.setData({ query: '' })
    this.applyFilter(this.data.history, '')
  },

  toggleEdit() {
    if (!this.data.history.length) {
      wx.showToast({ title: '还没有可编辑的对话', icon: 'none' })
      return
    }
    this.setData({ editing: !this.data.editing, openId: '' })
  },

  onSwipeStart(e) {
    this._swiped = false
    this._sx = e.touches[0].clientX
    this._sid = e.currentTarget.dataset.id
  },

  onSwipeEnd(e) {
    const dx = e.changedTouches[0].clientX - this._sx
    if (dx < -48) {
      this._swiped = true
      this.setData({ openId: this._sid })
    } else if (dx > 24) {
      this.setData({ openId: '' })
    }
  },

  removeConversation(e) {
    const id = e.currentTarget.dataset.id
    const self = this
    wx.showModal({
      title: '删除对话',
      content: '删除后无法恢复，确认继续吗？',
      confirmColor: '#4C8DFF',
      success: function (result) {
        if (!result.confirm) return
        storage.removeConversation(id)
        self.reload()
      }
    })
  }
})

function decorateConversation(meta, index) {
  const messages = storage.getMessages(meta.id)
  const last = messages[messages.length - 1]
  const summary = meta.summary || summaryOf(last)
  const mark = classify(meta.title, index)
  return Object.assign({}, meta, mark, {
    summary: summary || '继续这段对话',
    displayTime: relativeTime(meta.updatedAt)
  })
}

function summaryOf(message) {
  if (!message) return ''
  return layout.truncate(message.content || message.error || message.thinking || '', 26)
}

function classify(title, index) {
  const value = String(title || '').toLowerCase()
  if (/代码|函数|接口|html|css|typescript|javascript|bug|调试|重构/.test(value)) {
    return { badge: '{}', tone: 'green' }
  }
  if (/想法|创意|方案|计划|生成|设计/.test(value)) {
    return { badge: '✦', tone: 'purple' }
  }
  if (/书|阅读|文章|总结|文档/.test(value)) {
    return { badge: '▥', tone: 'orange' }
  }
  if (/收藏|喜欢|推荐|管理|时间/.test(value)) {
    return { badge: '♥', tone: 'pink' }
  }
  const fallback = [
    { badge: '▤', tone: 'blue' },
    { badge: '{}', tone: 'green' },
    { badge: '✦', tone: 'purple' },
    { badge: '▥', tone: 'orange' },
    { badge: '♥', tone: 'pink' }
  ]
  return fallback[index % fallback.length]
}

function relativeTime(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const dayDiff = Math.round((today - target) / 86400000)
  if (dayDiff === 0) return pad(date.getHours()) + ':' + pad(date.getMinutes())
  if (dayDiff === 1) return '昨天'
  if (dayDiff === 2) return '前天'
  if (date.getFullYear() === now.getFullYear()) {
    return date.getMonth() + 1 + '月' + date.getDate() + '日'
  }
  return date.getFullYear() + '/' + (date.getMonth() + 1) + '/' + date.getDate()
}

function pad(value) {
  return value < 10 ? '0' + value : String(value)
}
