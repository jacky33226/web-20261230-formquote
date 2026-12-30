const MAX = 150000
function ensure(ok, msg = 'format') {
  if (!ok) throw Error(msg)
}
// The STL has no unit field. Interpret all positions as millimetres.
export function parse(buffer) {
  ensure(buffer.byteLength <= 15000000, 'large')
  const dv = new DataView(buffer)
  const n = buffer.byteLength >= 84 ? dv.getUint32(80, true) : 0
  if (n && 84 + 50 * n === buffer.byteLength) {
    ensure(n <= MAX, 'large')
    const v = new Float32Array(9 * n)
    for (let f = 0; f < n; f++)
      for (let j = 0; j < 9; j++) v[9 * f + j] = dv.getFloat32(96 + 50 * f + j * 4, true)
    return v
  }
  const text = new TextDecoder().decode(buffer).trim()
  ensure(/^solid(?:\s|$)/i.test(text))
  const numbers = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/
  const lines = text.split(/\r\n|\r|\n/)
  ensure(lines.length >= 9 && /^endsolid(?:\s|$)/i.test(lines.pop().trim()))
  const out = []
  let stage = 0
  for (let k = 1; k < lines.length; k++) {
    const line = lines[k].trim().toLowerCase()
    if (!line) continue
    const terms = line.split(/\s+/)
    if (stage === 0)
      ensure(
        terms.length === 5 &&
          terms[0] === 'facet' &&
          terms[1] === 'normal' &&
          terms.slice(2).every((t) => numbers.test(t) && Number.isFinite(Number(t))),
      )
    if (stage === 1) ensure(terms.length === 2 && terms.join(' ') === 'outer loop')
    if (stage >= 2 && stage <= 4) {
      ensure(terms[0] === 'vertex' && terms.length === 4 && terms.slice(1).every((t) => numbers.test(t)))
      out.push(...terms.slice(1).map(Number))
      ensure(out.length <= MAX * 9, 'large')
    }
    if (stage === 5) ensure(line === 'endloop')
    if (stage === 6) ensure(line === 'endfacet')
    stage = (stage + 1) % 7
  }
  ensure(stage === 0 && out.length)
  return Float32Array.from(out)
}
export function measure(v) {
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity],
    nodes = new Map(),
    edges = new Map()
  let area = 0,
    vol = 0
  const point = (k) => {
    const id = v[k] + ',' + v[k + 1] + ',' + v[k + 2]
    if (!nodes.has(id)) nodes.set(id, nodes.size)
    return nodes.get(id)
  }
  const link = (a, b) => {
    const id = Math.min(a, b) * 500000 + Math.max(a, b)
    const direction = a < b ? 1 : -1
    if (!edges.has(id)) edges.set(id, direction)
    else {
      ensure(edges.get(id) === -direction, 'broken')
      edges.set(id, 0)
    }
  }
  ensure(v.length >= 36 && v.length % 9 === 0, 'broken')
  for (let k = 0; k < v.length; k++) {
    const j = k % 3,
      x = v[k]
    ensure(Number.isFinite(x) && Math.abs(x) < 1e10, 'broken')
    low[j] = Math.min(x, low[j])
    high[j] = Math.max(x, high[j])
  }
  for (let k = 0; k < v.length; k += 9) {
    const a = point(k),
      b = point(k + 3),
      c = point(k + 6)
    link(a, b)
    link(b, c)
    link(c, a)
    const ax = v[k],
      ay = v[k + 1],
      az = v[k + 2]
    const x = v[k + 3] - ax,
      y = v[k + 4] - ay,
      z = v[k + 5] - az
    const l = v[k + 6] - ax,
      m = v[k + 7] - ay,
      n = v[k + 8] - az
    const nx = y * n - z * m,
      ny = z * l - x * n,
      nz = x * m - y * l
    const twice = Math.hypot(nx, ny, nz)
    ensure(twice > 0, 'broken')
    area += twice / 2
    vol += ((ax - low[0]) * nx + (ay - low[1]) * ny + (az - low[2]) * nz) / 6
  }
  for (const d of edges.values()) ensure(!d, 'broken')
  const size = high.map((x, j) => x - low[j])
  const volume = Math.abs(vol)
  ensure(
    volume > 0 && Number.isFinite(volume) && volume <= size[0] * size[1] * size[2] * 1.000001,
    'broken',
  )
  // Centre coordinates before the GPU sees them to avoid precision loss.
  for (let k = 0; k < v.length; k++) v[k] -= (low[k % 3] + high[k % 3]) / 2
  return { size, volume, area, count: v.length / 9 }
}
export function sample(name) {
  const list = []
  if (name === 'box') {
    const pts = Array.from({ length: 8 }, (_, j) => [j & 1 ? 10 : -10, j & 2 ? 10 : -10, j & 4 ? 10 : -10])
    for (const [a, b, c, d] of [
      [0, 2, 3, 1],
      [4, 5, 7, 6],
      [0, 1, 5, 4],
      [2, 6, 7, 3],
      [0, 4, 6, 2],
      [1, 3, 7, 5],
    ])
      list.push(...pts[a], ...pts[b], ...pts[c], ...pts[a], ...pts[c], ...pts[d])
    return new Float32Array(list)
  }
  const vase = name === 'sample',
    segments = vase ? 240 : 6,
    levels = vase ? 68 : 1
  const ring = (t, inset) => {
    const z = vase ? 140 * t : 96 * t
    const radius = vase ? 39 + 11 * Math.sin(t * 6.2 - 0.55) + 6 * t + 5 * Math.sin(t * 6.2 + 0.4) : 45
    return Array.from({ length: segments }, (_, j) => {
      const a = (Math.PI * 2 * j) / segments
      const r = radius + (vase ? 2.7 * Math.cos(24 * (a - t * 1.32)) : 0) - inset
      return [r * Math.cos(a), r * Math.sin(a), z]
    })
  }
  const outer = [],
    inner = []
  for (let i = 0; i <= levels; i++) {
    outer.push(ring(i / levels, 0))
    inner.push(ring(0.035 + (0.965 * i) / levels, 3))
  }
  const join = (lo, hi) => {
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments
      list.push(...lo[i], ...lo[j], ...hi[j], ...lo[i], ...hi[j], ...hi[i])
    }
  }
  for (let j = 0; j < levels; j++) {
    join(outer[j], outer[j + 1])
    join(inner[j + 1], inner[j])
  }
  join(outer[levels], inner[levels])
  for (let j = 0; j < segments; j++) {
    const k = (j + 1) % segments
    list.push(0, 0, 0, ...outer[0][k], ...outer[0][j], 0, 0, inner[0][0][2], ...inner[0][j], ...inner[0][k])
  }
  return new Float32Array(list)
}
export function binary(v) {
  const buffer = new ArrayBuffer(84 + (50 * v.length) / 9),
    data = new DataView(buffer)
  data.setUint32(80, v.length / 9, true)
  for (let f = 0; f < v.length / 9; f++) {
    const k = 9 * f,
      offset = 84 + 50 * f
    const a = v[k + 3] - v[k],
      b = v[k + 4] - v[k + 1],
      c = v[k + 5] - v[k + 2],
      d = v[k + 6] - v[k],
      e = v[k + 7] - v[k + 1],
      g = v[k + 8] - v[k + 2]
    const normal = [b * g - c * e, c * d - a * g, a * e - b * d],
      length = Math.hypot(...normal)
    normal.forEach((x, j) => data.setFloat32(offset + j * 4, x / length, true))
    for (let j = 0; j < 9; j++) data.setFloat32(offset + 12 + j * 4, v[k + j], true)
  }
  return buffer
}
