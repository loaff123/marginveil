const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const { execFileSync } = require('node:child_process')
const { chromium } = require('playwright')

const here = path.resolve(__dirname, '..')
const root = process.env.STATIC_ROOT || here
const capture = process.env.CAPTURE
const prefix = '/marginveil/'
const files = new Set([
  'index.html',
  'style.css',
  'app.mjs',
  'engine.mjs',
  'baseline.mjs',
  'worker.mjs',
  'examples.mjs',
  '.nojekyll',
  'LICENSE',
  'NOTICE.md',
])
const mime = {
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
}
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname
  const file = pathname.slice(prefix.length) || 'index.html'
  if (req.method !== 'GET' || !pathname.startsWith(prefix) || !files.has(file))
    return res.writeHead(404).end()
  fs.readFile(path.join(root, file), (err, buf) => {
    if (err) return res.writeHead(404).end()
    res.setHeader('Content-Type', (mime[path.extname(file)] || 'text/plain') + '; charset=utf-8')
    res.end(buf)
  })
})

function margins(matrix) {
  return {
    rowTotals: matrix.map((row) => row.reduce((s, v) => s + v, 0)),
    columnTotals: matrix[0].map((_, c) => matrix.reduce((s, row) => s + row[c], 0)),
  }
}

// Reconstruct the only permitted draft independently of the app's export logic.
function draftFor(report) {
  const { counts, targets, locked = [] } = report.input
  const cols = counts[0].length
  const hidden = new Set(report.hidden)
  for (const [r, c] of targets) assert(hidden.has(r * cols + c), 'target value exposed')
  for (const [r, c] of locked) assert(!hidden.has(r * cols + c), 'locked value masked')
  return {
    counts: counts.map((row, r) => row.map((v, c) => (hidden.has(r * cols + c) ? null : v))),
    ...margins(counts),
  }
}

function checkWitnesses(report) {
  const { counts, bounds = [], targets } = report.input
  const draft = draftFor(report)
  const cols = counts[0].length
  assert.equal(report.ranges.length, targets.length)
  for (const [r, c, lo, hi] of targets) {
    const range = report.ranges.find((item) => item.id === r * cols + c)
    assert(range && range.min <= lo && range.max >= hi, 'requested interval missing')
    for (const [matrix, endpoint] of [
      [range.low, range.min],
      [range.high, range.max],
    ]) {
      assert.equal(matrix[r][c], endpoint)
      assert.deepEqual(margins(matrix), margins(counts))
      for (const [i, j, min, max] of bounds) assert(matrix[i][j] >= min && matrix[i][j] <= max)
      matrix.forEach((row, i) => {
        assert.equal(row.length, cols)
        row.forEach((v, j) => {
          assert(Number.isSafeInteger(v) && v >= 0)
          const shown = draft.counts[i][j]
          if (shown !== null) assert.equal(v, shown)
        })
      })
    }
  }
}

async function exercise(browser, url, width, cli) {
  const mobile = width < 500
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 940 },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: 'block',
  })
  const requests = [],
    errors = [],
    issues = []
  const allowed = new Set([url, ...[...files].map((name) => new URL(name, url).href)])
  await context.route('**/*', (route) => {
    const req = route.request()
    if (req.method() !== 'GET' || !allowed.has(req.url())) {
      errors.push(['unexpected request', req.method(), req.url()])
      return route.abort()
    }
    requests.push(req.url())
    return route.continue()
  })
  context.on('requestfailed', (req) => errors.push([req.url(), req.failure()?.errorText]))
  context.on('response', (res) => {
    if (!res.ok() && res.status() !== 304) errors.push([res.status(), res.url()])
  })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(err.message))
  const get = (id) => page.locator('#' + id)
  const click = (el) => (mobile ? el.tap() : el.click())
  const activate = (el) => (mobile ? el.tap() : el.press('Enter'))
  const ready = () =>
    page.waitForFunction(() => document.querySelector('#status')?.dataset.ready === 'true')
  function save(name, bytes) {
    if (capture) fs.writeFileSync(path.join(capture, width + '-' + name), bytes)
  }
  async function checkView(label) {
    assert.deepEqual(
      await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth <= innerWidth]),
      [width, true],
      label + ' viewport or overflow',
    )
    const violations = await page.evaluate(async () => {
      const report = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
      return report.violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])])
    })
    if (violations.length) issues.push({ label, violations })
    if (capture) save(label + '.png', await page.screenshot({ fullPage: true, animations: 'disabled' }))
  }
  async function download(label, id) {
    assert(await get(id).isEnabled(), id + ' unavailable')
    // Pace successive taps to avoid the automatic download burst limit.
    await new Promise((resolve) => setTimeout(resolve, 250))
    const [file] = await Promise.all([page.waitForEvent('download'), click(get(id))])
    assert.match(file.suggestedFilename(), /\.json$/i)
    const bytes = fs.readFileSync(await file.path())
    save(label + '-' + id + '.json', bytes)
    return JSON.parse(bytes.toString('utf8'))
  }
  async function verify(label) {
    await ready()
    const report = await download(label, 'report')
    assert.deepEqual(report.input, JSON.parse(await get('input').inputValue()), label + ' stale report')
    if (label === 'demo') assert.deepEqual(report, cli, 'CLI and browser disagree')
    if (label === 'blocked') {
      assert.equal(report.status, 'infeasible')
      assert(await get('draft').isDisabled(), 'infeasible plan leaked to draft')
    } else {
      assert(['optimal', 'limited'].includes(report.status))
      checkWitnesses(report)
      assert.deepEqual(
        await download(label, 'draft'),
        draftFor(report),
        label + ' draft leakage or wrong totals',
      )
    }
    return report
  }
  async function edit(text) {
    if (!(await get('input').isVisible())) {
      await click(get('input').locator('xpath=ancestor::details[1]/summary'))
    }
    await get('input').fill(text)
    await stale()
  }
  async function stale() {
    for (const id of ['draft', 'report']) {
      assert(await get(id).isDisabled(), 'stale ' + id + ' available')
    }
  }
  async function endpoints(id) {
    await activate(get('low'))
    const low = await get('witness').innerText()
    assert(low.trim())
    await activate(get('high'))
    const high = await get('witness').innerText()
    assert.notDeepEqual(low.match(/\d+/g), high.match(/\d+/g), 'unchanged endpoints ' + id)
    await activate(get('low'))
    assert.equal(await get('witness').innerText(), low, 'endpoint round-trip')
  }
  try {
    await page.goto(url)
    await ready()
    assert.equal(await get('example').inputValue(), 'library')
    assert.match(await page.locator('html').getAttribute('lang'), /^en/)
    await page.evaluate(require('axe-core').source)
    await checkView('demo')
    const demo = await verify('demo')
    assert.equal(await get('target').locator('option').count(), demo.ranges.length)
    for (let index = 0; index < demo.ranges.length; index++) {
      if (index) await get('target').selectOption({ index })
      await endpoints(index)
    }
    await click(get('toggle'))
    assert.equal(await page.locator('#sheet td.masked').count(), demo.hidden.length)
    assert.equal(await page.locator('#impact div').count(), 5)
    await click(get('toggle'))
    await activate(page.locator('[data-cell="2"]'))
    await ready()
    const replanned = await verify('locked')
    assert.equal(replanned.cost, 15)
    assert(!replanned.hidden.includes(2))
    await click(get('reset'))
    await ready()
    await activate(get('lang'))
    assert.match(await page.locator('html').getAttribute('lang'), /^zh/)
    assert.match(await page.locator('body').innerText(), /[一-鿿]{4}/)
    await activate(get('high'))
    await checkView('zh')
    for (const name of ['bridge', 'quakes', 'blocked']) {
      await get('example').selectOption(name)
      const report = await verify(name)
      assert.notDeepEqual(report.input, demo.input)
      await checkView(name)
    }
    await activate(page.locator('[data-cell="2"]'))
    await ready()
    assert(await get('draft').isEnabled())
    await click(get('reset'))
    await ready()
    assert.equal(await get('example').inputValue(), 'library')
    await edit('{"counts": [')
    await activate(get('solve'))
    await get('error').waitFor({ state: 'visible' })
    assert.equal(await get('error').getAttribute('role'), 'alert')
    assert((await get('error').innerText()).trim())
    await stale()
    await checkView('invalid')
    const input = {
      counts: [
        [1, 8],
        [5, 4],
      ],
      targets: [[0, 0, 0, 2]],
    }
    await edit(JSON.stringify(input))
    await activate(get('solve'))
    await ready()
    assert(await get('error').isHidden())
    const result = await verify('custom')
    assert.deepEqual(result.input, input)
    assert.equal(result.status, 'optimal')
    assert.equal(result.ranges[0].min, 0)
    assert.equal(result.ranges[0].max, 6)
    await endpoints('custom')
    await checkView('custom')
    await activate(get('rules'))
    await get('lo').fill('2')
    await click(get('apply'))
    assert(await get('ruleDialog').isVisible())
    assert(await get('ruleError').innerText())
    await get('lo').fill('0')
    await get('hi').fill('7')
    assert.equal(await get('ruleError').innerText(), '')
    await checkView('editor')
    await click(get('apply'))
    await ready()
    assert(await get('draft').isDisabled())
    await activate(get('rules'))
    await get('hi').fill('5')
    await click(get('apply'))
    await ready()
    assert(await get('draft').isEnabled())
    await page.reload()
    await ready()
    assert.equal(await get('example').inputValue(), 'library')
    assert(await get('error').isHidden())
    assert.deepEqual(JSON.parse(await get('input').inputValue()), demo.input)
    assert(requests.includes(url))
    assert.deepEqual(errors, [])
    assert.deepEqual(issues, [])
  } finally {
    console.log(JSON.stringify({ width, requests: requests.length, errors, issues }))
    await context.close()
  }
}

async function main() {
  const cli = JSON.parse(
    execFileSync(process.execPath, ['cli.mjs', '--json'], {
      cwd: here,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    }),
  )
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  try {
    let url = process.argv[2]
    if (!url) {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      url = 'http://127.0.0.1:' + server.address().port + prefix
    }
    assert.equal(new URL(url).pathname, prefix)
    if (capture) fs.mkdirSync(capture, { recursive: true })
    for (const width of [1280, 390]) await exercise(browser, url, width, cli)
  } finally {
    await browser.close()
    if (server.listening) server.close()
  }
}
main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
