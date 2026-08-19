Component({
  properties: {
    variant: {
      type: String,
      value: 'chat'
    },
    placeholder: {
      type: String,
      value: '输入内容'
    },
    value: {
      type: String,
      value: ''
    },
    thinking: {
      type: Boolean,
      value: false
    },
    busy: {
      type: Boolean,
      value: false
    },
    disabled: {
      type: Boolean,
      value: false
    }
  },
  data: {
    keyboardHeight: 0
  },
  lifetimes: {
    attached() {
      this._restWindowHeight = readWindowHeight()
    }
  },
  pageLifetimes: {
    show() {
      if (!this.data.keyboardHeight) this._restWindowHeight = readWindowHeight()
    }
  },
  methods: {
    onKeyboardHeightChange(e) {
      const height = Number(e.detail && e.detail.height) || 0
      const lift = keyboardLift(height, readWindowHeight(), this._restWindowHeight)
      if (lift !== this.data.keyboardHeight) {
        this.setData({ keyboardHeight: lift })
      }
      this.triggerEvent('keyboardheightchange', { height: height, lift: lift })
    },
    onInput(e) {
      this.triggerEvent('change', { value: e.detail.value })
    },
    onPlus() {
      this.triggerEvent('plus')
    },
    onThink() {
      this.triggerEvent('think')
    },
    onConfirm() {
      this.onAction()
    },
    onAction() {
      if (this.properties.disabled) return
      const now = Date.now()
      if (this._lastActionAt && now - this._lastActionAt < 400) return
      this._lastActionAt = now
      this.triggerEvent('action')
    }
  }
})

function readWindowHeight() {
  if (typeof wx === 'undefined') return 0
  const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
  return (info && info.windowHeight) || 0
}

function keyboardLift(keyboardHeight, windowHeightNow, windowHeightRest) {
  if (keyboardHeight <= 0) return 0
  const shrunk = (windowHeightRest || 0) - (windowHeightNow || 0)
  return Math.max(0, keyboardHeight - Math.max(0, shrunk))
}
