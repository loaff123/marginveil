import { solve, draft, verify } from './engine.mjs'
import { examples } from './examples.mjs'
import { readFileSync, statSync } from 'node:fs'
const usage =
  'node cli.mjs [--demo|--json|--draft] [library|bridge|blocked|quakes|file.json] [nodeLimit] or node cli.mjs --verify report.json'
function load(path, limit) {
  const s = statSync(path)
  if (!s.isFile() || s.size > limit) throw Error('File type or size')
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path)))
}
function run([action = '--demo', path, budget, ...rest]) {
  if (rest.length) throw Error(usage)
  if (action === '--help') return console.log(usage)
  if (action === '--verify' && path && !budget) {
    verify(load(path, 500000))
    return console.log('Report matches recomputation.')
  }
  if (!['--demo', '--json', '--draft'].includes(action)) throw Error(usage)
  path ??= 'library'
  const r = solve(
    Object.hasOwn(examples, path) ? examples[path] : load(path, 32000),
    budget === undefined ? undefined : Number(budget),
  )
  if (action === '--json') return console.log(JSON.stringify(r))
  if (action === '--draft') {
    if (r.status === 'limited') console.error('Search limited. Optimality unknown.')
    return console.log(JSON.stringify(draft(r)))
  }
  console.log(r.status + ' | nodes ' + r.nodes)
  if (r.baseline)
    console.log(
      'Extra loss ' +
        r.cost +
        ' vs reverse deletion ' +
        r.baseline.cost +
        ' | extra cells ' +
        (r.hidden.length - r.ranges.length),
    )
  else console.log('No draft. Ranges below use all eligible cells hidden.')
  r.ranges.forEach((a, i) => {
    const [row, c, lo, hi] = r.input.targets[i],
      b = r.initial[i]
    console.log(
      String.fromCharCode(65 + c) +
        (row + 1) +
        '   ' +
        b.min +
        '..' +
        b.max +
        ' -> ' +
        a.min +
        '..' +
        a.max +
        '   requested ' +
        lo +
        '..' +
        hi,
    )
  })
}
try {
  run(process.argv.slice(2))
} catch (e) {
  console.error(e instanceof SyntaxError ? 'Invalid JSON' : e.code || e.message)
  process.exitCode = 1
}
