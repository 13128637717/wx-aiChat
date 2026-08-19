const layout = require('../../utils/layout')

Component({
  options: {
    multipleSlots: true
  },
  properties: {
    centerTap: {
      type: Boolean,
      value: false
    }
  },
  data: {
    statusBarHeight: 20,
    innerHeight: 44,
    menuRight: 96
  },
  lifetimes: {
    attached() {
      this.setData(layout.navMetrics())
    }
  },
  methods: {
    onCenter() {
      this.triggerEvent('centertap')
    }
  }
})
