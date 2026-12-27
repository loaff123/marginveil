import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { examples } from '../examples.mjs'
import { solve, verify, draft, inspectMask } from '../engine.mjs'
const matrix = (f) => Array.from({ length: 10 }, (_, i) => Array.from({ length: 10 }, (_, j) => f(i, j)))
const stress = {
  counts: matrix((i, j) => (i === j ? 3 : 1000000 - ((i * 33 + j * 19) % 290))),
  targets: Array.from({ length: 10 }, (_, i) => [i, i, 0, 6]),
  costs: matrix((i, j) => 1 + ((i * 67 + j * 29) % 17)),
}
const start = performance.now(),
  big = solve(stress, 1000)
const elapsedMs = performance.now() - start,
  peakMiB = process.resourceUsage().maxRSS / 1024
const log = {
  platform: process.platform,
  node: process.version,
  elapsedMs,
  peakMiB,
  status: big.status,
  cost: big.cost,
  nodes: big.nodes,
}
console.log(log)
assert(elapsedMs < 5000 && (process.platform !== 'linux' || peakMiB < 384))
assert(big.cost > 0 && big.nodes <= 1000)
assert(verify(big))
assert(draft(big).counts.length === 10)
const d = examples.library,
  r = solve(d)
assert.equal(r.cost, 11)
assert.equal(r.baseline.cost, 12)
assert.equal(r.hidden.length, 9)
assert.equal(solve({ ...d, locked: [...d.locked, [0, 2]] }).cost, 15)
assert.equal(solve(d, 1).status, 'limited')
assert.equal(solve(d, 1).cost, 12)
const bridge = solve(examples.bridge)
assert.equal(bridge.initial.filter((x) => !x.meets).length, 1)
assert.equal(bridge.initial[4].min, 2)
assert.equal(bridge.initial[4].max, 2)
assert.equal(bridge.cost, 1)
assert.throws(() => draft(solve(examples.blocked)))
assert.equal(solve({ ...examples.blocked, locked: [] }).status, 'optimal')
for (const input of Object.values(examples)) {
  const result = solve(input)
  assert(verify(JSON.parse(JSON.stringify(result))))
  if (result.status === 'infeasible') continue
  const out = draft(result)
  assert.deepEqual(Object.keys(out).sort(), ['columnTotals', 'counts', 'rowTotals'])
  for (const [i, x] of out.counts.flat().entries())
    assert.equal(x, result.hidden.includes(i) ? null : input.counts.flat()[i])
  for (const { id, failures } of result.consequences) {
    assert(failures.length)
    assert.deepEqual(
      failures,
      inspectMask(
        input,
        result.hidden.filter((i) => i !== id),
      )
        .filter((x) => !x.meets)
        .map(({ id, min, max }) => ({ id, min, max })),
    )
  }
}
const small = {
  counts: [
    [2, 7],
    [7, 2],
  ],
  targets: [[0, 0, 1, 3]],
}
const huge = {
  counts: [
    [999999, 999999],
    [999999, 999999],
  ],
  targets: [[0, 1, 999998, 1000000]],
}
assert.equal(solve(huge).ranges[0].min, 999998)
assert.equal(solve(huge).ranges[0].max, 1000000)
const rejects = [
  null,
  {},
  [],
  { ...d, note: 'unexpected' },
  { ...small, targets: [] },
  { ...small, targets: [[0, 0, 2, 2]] },
  { ...d, locked: [[0, 0]] },
  { ...d, targets: [...d.targets, d.targets[0]] },
  { ...d, targets: [[0, 0, 3, 7]] },
  { ...d, bounds: [[0, 0, 0, 1]] },
  { ...d, bounds: null },
  { ...d, costs: [[0]] },
  {
    ...small,
    counts: [
      [1, , 2],
      [3, 4, 5],
    ],
  },
  { ...small, counts: [, [1, 2]] },
  { ...small, counts: [[1, 2], [3]] },
  { ...small, targets: Array(2) },
  { ...small, counts: [[1, 2]] },
  {
    ...small,
    locked: [
      [0, 1],
      [0, 1],
    ],
  },
  { ...small, locked: [[2, 0]] },
  { ...small, targets: [[0, -1, 0, 1]] },
  { ...small, counts: matrix(() => 2).concat([Array(10).fill(0)]) },
  {
    ...small,
    costs: [
      [1, 0],
      [1, 1],
    ],
  },
  ...[-1, NaN, Infinity, 2.4, 1000001, '2', null].map((n) => ({
    ...small,
    counts: [
      [n, 7],
      [7, 2],
    ],
  })),
]
for (const bad of rejects) assert.throws(() => solve(bad))
const damage = [
  (p) => (p.hidden = []),
  (p) => p.hidden.pop(),
  (p) => p.hidden.push(8),
  (p) => p.hidden.push(6),
  (p) => p.hidden.push(-1),
  (p) => (p.input.targets[0][3] = 10),
  (p) => p.input.locked.push([0, 2]),
]
for (const edit of damage) {
  const p = structuredClone(r)
  edit(p)
  assert.throws(() => draft(p))
  assert.throws(() => verify(p))
}
const edits = [
  (p) => p.nodes++,
  (p) => p.cost++,
  (p) => p.ranges[0].high[0][0]++,
  (p) => p.ranges[0].min++,
  (p) => p.consequences.pop(),
  (p) => (p.status = 'limited'),
  (p) => p.input.counts[0][0]++,
  (p) => p.baseline.cost++,
  (p) => (p.extra = 1),
]
for (const edit of edits) {
  const p = structuredClone(r)
  edit(p)
  assert.throws(() => verify(p))
}
Object.assign(log, { badInputs: rejects.length, badMasks: damage.length, badReports: edits.length })
console.log(
  'Rejected invalid inputs / damaged exports / other damaged reports',
  rejects.length,
  damage.length,
  edits.length,
)
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(log, null, 2) + '\n')
