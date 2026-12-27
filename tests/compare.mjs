import assert from 'node:assert/strict'
import { solve, inspectMask } from '../engine.mjs'
import { reverseDelete } from '../baseline.mjs'
import { examples } from '../examples.mjs'
const seed = 623941
function rng(value) {
  return (n) => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return Math.floor((value * n) / 4294967296)
  }
}
const next = rng(seed),
  shuffle = rng(7)
function sample() {
  const h = 3 + next(2),
    w = 3 + next(3)
  const matrix = (f) => Array.from({ length: h }, () => Array.from({ length: w }, f))
  const counts = matrix(() => next(14)),
    costs = matrix(() => 1 + next(11))
  const targets = [],
    locked = [],
    bounds = []
  for (let j = 0, n = 1 + next(4); j < n; j++) {
    const i = (j + 1) % h,
      k = j % w,
      x = counts[i][k]
    if (!targets.some(([r, c]) => r === i && c === k))
      targets.push([i, k, Math.max(0, x - next(4)), x + 1 + next(3)])
  }
  counts.forEach((row, i) =>
    row.forEach((x, j) => {
      if (next(11) === 0 && !targets.some(([a, b]) => i === a && j === b)) locked.push([i, j])
      if (next(8) === 0) bounds.push([i, j, Math.max(x - 3, 0), x + 2])
    }),
  )
  return { counts, costs, targets, locked, bounds }
}
const stats = {
  cases: 0,
  infeasible: 0,
  withoutBound: 0,
  limitedWithoutBound: 0,
  fullLimit: 0,
  limited: 0,
  win: 0,
  tie: 0,
  loss: 0,
  greedy: 0,
  multi: 0,
  capped: 0,
  full: 0,
}
const keep = {}
for (const input of [...Object.values(examples), ...Array.from({ length: 156 }, sample)]) {
  const result = solve(input)
  stats.cases++
  if (result.status === 'infeasible') {
    stats.infeasible++
    keep.blocked ??= input
    continue
  }
  if (result.status === 'limited') stats.fullLimit++
  const w = input.counts[0].length
  const id = ([i, j]) => i * w + j
  const required = input.targets.map(id),
    weights = input.costs?.flat()
  const skip = new Set([
    ...required,
    ...(input.locked || []).map(id),
    ...(input.bounds || []).filter((a) => a[2] === a[3]).map(id),
  ])
  const options = input.counts
    .flat()
    .map((v, i) => i)
    .filter((i) => !skip.has(i))
  const cap = 5 * (options.length + 1)
  const capped = solve(input, cap)
  const plain = solve(input, cap, false)
  stats.withoutBound += plain.cost
  if (plain.status === 'limited') stats.limitedWithoutBound++
  assert(result.cost <= plain.cost)
  let multi = result.baseline.cost
  for (let k = 0; k < 5; k++) {
    for (let i = options.length - 1; i > 0; i--) {
      const j = shuffle(i + 1)
      ;[options[i], options[j]] = [options[j], options[i]]
    }
    const mask = reverseDelete(options, (set) =>
      inspectMask(input, [...required, ...set]).every((a) => a.meets),
    )
    multi = Math.min(
      multi,
      [...mask].reduce((s, i) => s + (weights?.[i] ?? 1), 0),
    )
  }
  const entry = {
    input,
    cap,
    multi,
    capped: capped.cost,
    full: result.cost,
    greedy: result.baseline.cost,
  }
  if (capped.status === 'limited') {
    stats.limited++
    keep.cutoff ??= entry
  }
  if (result.status === 'optimal') assert(result.cost <= multi)
  assert(result.cost <= capped.cost && capped.cost <= entry.greedy)
  const verdict = entry.capped < multi ? 'win' : entry.capped > multi ? 'loss' : 'tie'
  stats[verdict]++
  keep[verdict] ??= entry
  for (const k of ['multi', 'capped', 'full', 'greedy']) stats[k] += entry[k]
}
console.log(JSON.stringify({ seed, shuffle: 7, stats, keep }, null, 2))
