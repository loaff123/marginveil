import { reverseDelete } from './baseline.mjs'
const check = (test, field) => {
  if (!test) throw Error(field)
}
const integer = (x, lo = 0, hi = 1000000) => Number.isInteger(x) && x >= lo && x <= hi
const sum = (a) => a.reduce((s, x) => s + x, 0)
function compile(d) {
  check(
    d && Object.keys(d).every((k) => ['counts', 'targets', 'locked', 'bounds', 'costs'].includes(k)),
    'schema',
  )
  const h = d.counts?.length,
    w = d.counts?.[0]?.length
  check(integer(h, 2, 10) && integer(w, 2, 10), 'size')
  function matrix(m, lo, field) {
    check(
      Array.isArray(m) &&
        m.length === h &&
        Array.from(m).every(
          (a) => Array.isArray(a) && a.length === w && Array.from(a).every((x) => integer(x, lo)),
        ),
      field,
    )
    return m.flat()
  }
  const x = matrix(d.counts, 0, 'counts'),
    size = x.length
  const weight = d.costs === undefined ? x.map(() => 1) : matrix(d.costs, 1, 'costs')
  function cells(field, length) {
    const list = d[field] === undefined ? [] : d[field],
      seen = new Set()
    check(Array.isArray(list) && list.length <= size, field)
    return Array.from(list, (a) => {
      check(Array.isArray(a) && a.length === length, field)
      const [r, c, lo, hi] = a,
        id = r * w + c
      check(integer(r, 0, h - 1) && integer(c, 0, w - 1) && !seen.has(id), field)
      seen.add(id)
      if (length === 4)
        check(integer(lo, 0, x[id]) && integer(hi, x[id]) && (field !== 'targets' || lo < hi), field)
      return { id, lo, hi }
    })
  }
  const goals = cells('targets', 4),
    locked = new Set(cells('locked', 2).map((a) => a.id))
  check(integer(goals.length, 1, 10) && goals.every((a) => !locked.has(a.id)), 'targets')
  const primary = new Set(goals.map((a) => a.id))
  const lower = x.map(() => 0),
    upper = x.map(() => 1000000)
  for (const a of cells('bounds', 4)) {
    lower[a.id] = a.lo
    upper[a.id] = a.hi
  }
  const edges = x.map((v, id) => ({
    id,
    u: Math.floor(id / w),
    v: h + (id % w),
    plus: upper[id] - v,
    minus: v - lower[id],
  }))
  const options = edges
    .filter((e) => !primary.has(e.id) && !locked.has(e.id) && e.plus + e.minus > 0)
    .map((e) => e.id)
    .sort((a, b) => weight[b] - weight[a] || a - b)
  return { h, w, n: h + w, x, goals, weight, primary, edges, options }
}

// Raising a target requires compensating flow from its column to its row.
// Never allow the target itself on the return path.
function route(m, extra, id, sign, limit, record = false) {
  const { n, edges, x, h, w, primary } = m
  const target = edges[id],
    s = sign > 0 ? target.v : target.u,
    t = sign > 0 ? target.u : target.v
  const ceiling = Math.min(limit, sign > 0 ? target.plus : target.minus)
  const cap = new Int32Array(n * n)
  for (const e of edges) {
    if (e.id === id || (!primary.has(e.id) && !extra.has(e.id))) continue
    cap[e.u * n + e.v] = e.plus
    cap[e.v * n + e.u] = e.minus
  }
  const parent = new Int32Array(n),
    queue = new Int32Array(n)
  let value = 0
  while (value < ceiling) {
    parent.fill(-1)
    parent[s] = s
    queue[0] = s
    let tail = 1
    for (let i = 0; i < tail && parent[t] < 0; i++) {
      const u = queue[i]
      for (let v = 0; v < n; v++) {
        if (parent[v] !== -1 || !cap[u * n + v]) continue
        parent[v] = u
        queue[tail++] = v
      }
    }
    if (parent[t] < 0) break
    let delta = ceiling - value
    for (let v = t; v !== s; v = parent[v]) delta = Math.min(delta, cap[parent[v] * n + v])
    for (let v = t; v !== s; v = parent[v]) {
      const u = parent[v]
      cap[u * n + v] -= delta
      cap[v * n + u] += delta
    }
    value += delta
  }
  if (!record) return { value, parent }
  const flat = x.slice()
  for (const e of edges) {
    if (e.id === id) flat[id] += sign * value
    else if (primary.has(e.id) || extra.has(e.id)) flat[e.id] += e.plus - cap[e.u * n + e.v]
  }
  return { endpoint: flat[id], table: Array.from({ length: h }, (_, i) => flat.slice(i * w, i * w + w)) }
}
function ranges(m, extra) {
  return m.goals.map(({ id, lo, hi }) => {
    const a = route(m, extra, id, -1, Infinity, true),
      b = route(m, extra, id, 1, Infinity, true)
    return {
      id,
      min: a.endpoint,
      max: b.endpoint,
      low: a.table,
      high: b.table,
      meets: a.endpoint <= lo && b.endpoint >= hi,
    }
  })
}
function failure(m, extra) {
  for (const { id, lo, hi } of m.goals) {
    for (const sign of [-1, 1]) {
      const need = sign === 1 ? hi - m.x[id] : m.x[id] - lo
      if (!need) continue
      const f = route(m, extra, id, sign, need)
      if (f.value < need) return { parent: f.parent, deficit: need - f.value }
    }
  }
  return null
}
// For each row and column, a target increase consumes decrease capacity
// elsewhere on that line (and conversely). A deficit requires buying at
// least one capable cell. Lines on the same axis cannot share purchases.
function lineBound(m, extra, banned) {
  const up = new Float64Array(m.n),
    down = new Float64Array(m.n)
  const buyUp = new Float64Array(m.n).fill(Infinity),
    buyDown = buyUp.slice()
  for (const e of m.edges) {
    if (m.primary.has(e.id) || extra.has(e.id)) {
      up[e.u] += e.plus
      up[e.v] += e.plus
      down[e.u] += e.minus
      down[e.v] += e.minus
    }
  }
  for (const id of m.options) {
    if (banned.has(id) || extra.has(id)) continue
    const e = m.edges[id],
      price = m.weight[id]
    if (e.plus) {
      buyUp[e.u] = Math.min(price, buyUp[e.u])
      buyUp[e.v] = Math.min(price, buyUp[e.v])
    }
    if (e.minus) {
      buyDown[e.u] = Math.min(price, buyDown[e.u])
      buyDown[e.v] = Math.min(price, buyDown[e.v])
    }
  }
  const need = new Float64Array(m.n)
  for (const { id, lo, hi } of m.goals) {
    const e = m.edges[id]
    for (const k of [e.u, e.v]) {
      if (hi - m.x[id] > down[k] - e.minus) need[k] = Math.max(need[k], buyDown[k])
      if (m.x[id] - lo > up[k] - e.plus) need[k] = Math.max(need[k], buyUp[k])
    }
  }
  return Math.max(sum(need.subarray(0, m.h)), sum(need.subarray(m.h)))
}
export function solve(input, budget = 30000, useLineBound = true) {
  check(typeof useLineBound === 'boolean', 'bound')
  check(integer(budget, 1, 100000), 'budget')
  const m = compile(input)
  const initial = ranges(m, new Set())
  const report = {
    format: 'marginveil/1',
    input: structuredClone(input),
    budget,
    useLineBound,
    initial,
    nodes: 0,
  }
  const baseline = reverseDelete(m.options, (extra) => !failure(m, extra))
  if (!baseline)
    return {
      ...report,
      status: 'infeasible',
      cost: null,
      baseline: null,
      hidden: [],
      ranges: ranges(m, new Set(m.options)),
    }
  const sorted = (set) => [...m.primary, ...set].sort((a, b) => a - b)
  let best = baseline,
    loss = sum([...best].map((i) => m.weight[i])),
    limited = false
  report.baseline = { cost: loss, hidden: sorted(best) }
  const extra = new Set(),
    banned = new Set()
  function visit(cost) {
    if (cost >= loss || limited) return
    if (report.nodes >= budget) {
      limited = true
      return
    }
    report.nodes++
    if (useLineBound && cost + lineBound(m, extra, banned) >= loss) return
    const cut = failure(m, extra)
    if (!cut) {
      best = new Set(extra)
      loss = cost
      return
    }
    // A feasible extension must buy enough capacity across this cut.
    // Full mask passed, so the target's own bound cannot be the bottleneck.
    const candidates = []
    for (const i of m.options) {
      if (extra.has(i) || banned.has(i)) continue
      const e = m.edges[i],
        a = cut.parent[e.u] >= 0,
        b = cut.parent[e.v] >= 0
      const gain = a === b ? 0 : a ? e.plus : e.minus
      if (gain) candidates.push({ i, gain: Math.min(gain, cut.deficit), price: m.weight[i] })
    }
    candidates.sort((a, b) => a.price * b.gain - b.price * a.gain || a.i - b.i)
    let remaining = cut.deficit,
      paid = 0
    for (const { gain, price } of candidates) {
      if (remaining <= gain) {
        if (cost + paid + Math.ceil((remaining * price) / gain) >= loss) return
        remaining = 0
        break
      }
      remaining -= gain
      paid += price
    }
    if (remaining) return
    // Partition extensions by the first purchased edge of this cut.
    for (const { i, price } of candidates) {
      if (limited) break
      extra.add(i)
      visit(cost + price)
      extra.delete(i)
      banned.add(i)
    }
    for (const { i } of candidates) banned.delete(i)
  }
  visit(0)
  const result = ranges(m, best)
  const consequences = Array.from(best)
    .sort((a, b) => a - b)
    .map((id) => {
      const rest = new Set(best)
      rest.delete(id)
      const failures = ranges(m, rest)
        .filter((a) => !a.meets)
        .map(({ id, min, max }) => ({ id, min, max }))
      return { id, failures }
    })
  check(
    result.every((a) => a.meets),
    'internal',
  )
  return {
    ...report,
    status: limited ? 'limited' : 'optimal',
    cost: loss,
    hidden: sorted(best),
    ranges: result,
    consequences,
  }
}
export function draft(report) {
  check(report.status === 'optimal' || report.status === 'limited', 'infeasible')
  check(
    Array.isArray(report.hidden) && inspectMask(report.input, report.hidden).every((a) => a.meets),
    'mask',
  )
  const a = report.input.counts,
    hidden = new Set(report.hidden)
  return {
    counts: a.map((row, r) => row.map((v, c) => (hidden.has(r * row.length + c) ? null : v))),
    rowTotals: a.map(sum),
    columnTotals: a[0].map((_, c) => sum(a.map((row) => row[c]))),
  }
}
export function verify(report) {
  const same = (a, b) =>
    a === b ||
    (a &&
      b &&
      typeof a === 'object' &&
      typeof b === 'object' &&
      Array.isArray(a) === Array.isArray(b) &&
      Object.keys(a).length === Object.keys(b).length &&
      Object.keys(a).every((k) => Object.hasOwn(b, k) && same(a[k], b[k])))
  check(
    report?.format === 'marginveil/1' &&
      same(solve(report.input, report.budget, report.useLineBound), report),
    'report',
  )
  return true
}

// Recheck a proposed set without searching for a replacement.
export function inspectMask(input, hidden) {
  const m = compile(input),
    ids = new Set(hidden)
  check(
    ids.size === hidden.length &&
      [...m.primary].every((i) => ids.has(i)) &&
      [...ids].every((i) => m.primary.has(i) || m.options.includes(i)),
    'mask',
  )
  return ranges(m, ids)
}
