function decodeUtf8(ab) {
  const decoder = createUtf8Decoder()
  return decoder.decode(ab, true)
}

function createUtf8Decoder() {
  const nativeDecoder =
    typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null
  let carry = new Uint8Array(0)

  return {
    decode: function (ab, final) {
      const incoming = ab ? new Uint8Array(ab) : new Uint8Array(0)
      if (nativeDecoder) {
        return nativeDecoder.decode(incoming, { stream: !final })
      }
      const bytes = concatBytes(carry, incoming)
      const cut = final ? bytes.length : completeUtf8Length(bytes)
      const ready = bytes.subarray(0, cut)
      carry = bytes.slice(cut)
      return decodeBytes(ready)
    },
    flush: function () {
      return this.decode(null, true)
    }
  }
}

function concatBytes(a, b) {
  if (!a.length) return b
  if (!b.length) return a
  const out = new Uint8Array(a.length + b.length)
  out.set(a, 0)
  out.set(b, a.length)
  return out
}

function completeUtf8Length(bytes) {
  if (!bytes.length) return 0
  let lead = bytes.length - 1
  while (lead >= 0 && (bytes[lead] & 0xc0) === 0x80) lead--
  if (lead < 0) return 0
  const first = bytes[lead]
  let expected = 1
  if ((first & 0xe0) === 0xc0) expected = 2
  else if ((first & 0xf0) === 0xe0) expected = 3
  else if ((first & 0xf8) === 0xf0) expected = 4
  return bytes.length - lead < expected ? lead : bytes.length
}

function decodeBytes(bytes) {
  if (!bytes.length) return ''
  let s = ''
  const chunk = 16384
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
  }
  try {
    return decodeURIComponent(escape(s))
  } catch (e) {
    return s
  }
}

function createSseParser(onEvent) {
  let buffer = ''

  function feed(text) {
    buffer += text
    let nl = indexOfNl(buffer)
    while (nl >= 0) {
      let line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (line.charAt(line.length - 1) === '\r') line = line.slice(0, -1)
      handleLine(line, onEvent)
      nl = indexOfNl(buffer)
    }
  }

  function flush() {
    if (buffer) {
      handleLine(buffer, onEvent)
      buffer = ''
    }
  }

  return { feed, flush }
}

function indexOfNl(s) {
  const n = s.indexOf('\n')
  const r = s.indexOf('\r')
  if (n < 0) return r
  if (r < 0) return n
  return n < r ? n : r
}

function handleLine(line, onEvent) {
  if (!line || line.charAt(0) === ':') return
  if (line.indexOf('data:') !== 0) return
  let payload = line.slice(5)
  if (payload.charAt(0) === ' ') payload = payload.slice(1)
  if (payload === '[DONE]') {
    onEvent({ done: true })
    return
  }
  if (!payload) return
  try {
    onEvent({ data: JSON.parse(payload) })
  } catch (e) {
    onEvent({ raw: payload })
  }
}

function createThinkParser() {
  let acc = ''
  return {
    push(chunk) {
      acc += chunk || ''
      return splitThink(acc)
    },
    value() {
      return splitThink(acc)
    }
  }
}

function splitThink(raw) {
  const START = '<think>'
  const END = '</think>'
  const i = raw.indexOf(START)
  if (i < 0) {
    const cut = partialTagIndex(raw, START)
    if (cut >= 0) return { content: raw.slice(0, cut), reasoning: '' }
    return { content: raw, reasoning: '' }
  }
  const from = i + START.length
  const j = raw.indexOf(END, from)
  if (j < 0) {
    return { content: raw.slice(0, i), reasoning: raw.slice(from) }
  }
  return {
    content: raw.slice(0, i) + raw.slice(j + END.length),
    reasoning: raw.slice(from, j)
  }
}

function partialTagIndex(s, tag) {
  for (let n = tag.length - 1; n >= 1; n--) {
    if (s.length >= n && s.slice(-n) === tag.slice(0, n)) return s.length - n
  }
  return -1
}

function takeDelta(payload) {
  if (!payload || typeof payload !== 'object') {
    return { content: '', reasoning: '' }
  }
  const choices = payload.choices || []
  const choice = choices[0] || {}
  const delta = choice.delta || choice.message || {}
  const content = typeof delta.content === 'string' ? delta.content : ''
  let reasoning = ''
  if (typeof delta.reasoning_content === 'string') reasoning = delta.reasoning_content
  else if (typeof delta.reasoning === 'string') reasoning = delta.reasoning
  return { content, reasoning }
}

module.exports = {
  decodeUtf8,
  createUtf8Decoder,
  createSseParser,
  createThinkParser,
  splitThink,
  takeDelta
}
