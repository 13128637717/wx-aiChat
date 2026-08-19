const markdown = require('../../utils/markdown')

Component({
  properties: {
    markdown: {
      type: String,
      value: ''
    }
  },
  data: {
    nodes: []
  },
  observers: {
    markdown: function (md) {
      this.setData({ nodes: markdown.toNodes(md || '') })
    }
  }
})
