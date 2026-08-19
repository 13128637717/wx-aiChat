const GOLD = '#4c8dff'
const PAPER = '#1a1d23'
const MUTE = '#8a93a3'
const RAISED = '#f1f5fb'
const INK = '#ffffff'

function toNodes(md) {
  const src = String(md || '').replace(/\r\n/g, '\n')
  if (!src.trim()) return []
  const blocks = splitFences(src)
  const nodes = []
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    if (b.type === 'code') {
      nodes.push(codeNode(b.lang, b.body))
    } else {
      pushMarkdownBlocks(nodes, b.body)
    }
  }
  return nodes
}

function splitFences(src) {
  const parts = []
  const re = /```([^\n]*)\n([\s\S]*?)```/g
  let last = 0
  let m
  while ((m = re.exec(src))) {
    if (m.index > last) parts.push({ type: 'md', body: src.slice(last, m.index) })
    parts.push({ type: 'code', lang: (m[1] || '').trim(), body: m[2].replace(/\n$/, '') })
    last = m.index + m[0].length
  }
  if (last < src.length) parts.push({ type: 'md', body: src.slice(last) })
  return parts
}

function pushMarkdownBlocks(nodes, body) {
  const lines = body.split('\n')
  let para = []
  let list = null

  function flushPara() {
    if (!para.length) return
    const text = para.join('\n').trim()
    para = []
    if (!text) return
    nodes.push(block('p', 'margin:0 0 16rpx 0;font-size:30rpx;line-height:1.7;color:' + PAPER, inline(text)))
  }

  function flushList() {
    if (!list) return
    const kids = []
    for (let i = 0; i < list.items.length; i++) {
      const bullet = list.ordered ? i + 1 + '. ' : '· '
      kids.push(
        block('div', 'margin:4rpx 0;font-size:30rpx;line-height:1.65;color:' + PAPER, [{ type: 'text', text: bullet }].concat(inline(list.items[i])))
      )
    }
    nodes.push(block('div', 'margin:0 0 16rpx 12rpx', kids))
    list = null
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const heading = /^(#{1,3})\s+(.+)$/.exec(line)
    const ul = /^\s*[-*]\s+(.+)$/.exec(line)
    const ol = /^\s*\d+\.\s+(.+)$/.exec(line)
    if (heading) {
      flushList()
      flushPara()
      const size = heading[1].length === 1 ? '36rpx' : heading[1].length === 2 ? '33rpx' : '31rpx'
      nodes.push(
        block(
          'div',
          'margin:20rpx 0 12rpx;font-size:' + size + ';font-weight:600;letter-spacing:1rpx;color:' + PAPER,
          inline(heading[2])
        )
      )
    } else if (ul || ol) {
      flushPara()
      const ordered = !!ol
      if (!list || list.ordered !== ordered) {
        flushList()
        list = { ordered: ordered, items: [] }
      }
      list.items.push((ul || ol)[1])
    } else if (!line.trim()) {
      flushList()
      flushPara()
    } else {
      flushList()
      para.push(line)
    }
  }
  flushList()
  flushPara()
}

function codeNode(lang, body) {
  const kids = []
  if (lang) {
    kids.push(block('div', 'font-size:20rpx;color:' + MUTE + ';margin-bottom:8rpx', [{ type: 'text', text: lang }]))
  }
  kids.push({
    name: 'div',
    attrs: {
      style: 'font-family:Menlo,Consolas,monospace;font-size:24rpx;line-height:1.55;color:' + PAPER + ';white-space:pre-wrap;word-break:break-all'
    },
    children: [{ type: 'text', text: body || '' }]
  })
  return {
    name: 'div',
    attrs: {
      style:
        'margin:12rpx 0 20rpx;padding:16rpx 18rpx;background:' +
        RAISED +
        ';border-radius:12rpx;border:1px solid rgba(76,141,255,0.16)'
    },
    children: kids
  }
}

function inline(text) {
  const tokens = tokenizeInline(text)
  const out = []
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.type === 'text') out.push({ type: 'text', text: t.value })
    else if (t.type === 'bold') {
      out.push(block('span', 'font-weight:600;color:' + PAPER, [{ type: 'text', text: t.value }]))
    } else if (t.type === 'code') {
      out.push(
        block(
          'span',
          'font-family:Menlo,Consolas,monospace;font-size:24rpx;background:' + RAISED + ';color:' + GOLD + ';padding:0 8rpx;border-radius:6rpx',
          [{ type: 'text', text: t.value }]
        )
      )
    } else if (t.type === 'link') {
      out.push({
        name: 'a',
        attrs: { href: t.href, style: 'color:' + GOLD + ';text-decoration:none' },
        children: [{ type: 'text', text: t.value }]
      })
    }
  }
  return out
}

function tokenizeInline(src) {
  const re = /(`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g
  const tokens = []
  let last = 0
  let m
  while ((m = re.exec(src))) {
    if (m.index > last) tokens.push({ type: 'text', value: src.slice(last, m.index) })
    if (m[2] != null) tokens.push({ type: 'code', value: m[2] })
    else if (m[3] != null) tokens.push({ type: 'bold', value: m[3] })
    else tokens.push({ type: 'link', value: m[4], href: m[5] })
    last = m.index + m[0].length
  }
  if (last < src.length) tokens.push({ type: 'text', value: src.slice(last) })
  return tokens
}

function block(name, style, children) {
  return { name: name, attrs: { style: style }, children: children || [] }
}

module.exports = {
  toNodes,
  GOLD,
  PAPER,
  MUTE,
  RAISED,
  INK
}
