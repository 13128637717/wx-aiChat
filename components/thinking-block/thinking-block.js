Component({
  properties: {
    text: {
      type: String,
      value: ''
    },
    streaming: {
      type: Boolean,
      value: false
    }
  },
  data: {
    open: true
  },
  observers: {
    streaming: function (live) {
      if (live) this.setData({ open: true })
      else this.setData({ open: false })
    }
  },
  methods: {
    toggle() {
      this.setData({ open: !this.data.open })
    }
  }
})
