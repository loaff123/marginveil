import { examples } from './examples.mjs'
import { draft } from './engine.mjs'
const $ = (id) => document.getElementById(id)
let zh = false,
  worker,
  r,
  selected = 0,
  side = 'low',
  preview = false,
  err = ''
const t = (en, cn) => (zh ? cn : en)
const letter = (i) => String.fromCharCode(65 + i)
const name = (i) => {
  const [a, b] = r.input.targets[i]
  return letter(b) + (a + 1)
}
const sum = (a) => a.reduce((s, x) => s + x, 0)
const status = () => {
  $('status').dataset.ready = String(!!r)
  $('report').disabled = !r
  $('draft').disabled = !r || r.status === 'infeasible'
  $('result').hidden = !r
  $('error').hidden = !err
  $('error').textContent = err ? t('Check input · ', '请检查输入 · ') + err : ''
  $('status').textContent = r
    ? {
        optimal: t('Minimum loss proven', '已证明代价最小'),
        limited: t('Feasible · search limit reached', '可行 · 搜索达到上限'),
        infeasible: t('No feasible draft', '没有可行草稿'),
      }[r.status]
    : worker
      ? t('Searching…', '计算中…')
      : t('Recalculate after editing', '修改后请重新计算')
}
function matrix(id, a, mode) {
  const { counts, locked = [], costs } = r.input,
    w = counts[0].length
  const blocked = r.status === 'infeasible',
    goals = r.ranges.map((z) => z.id)
  const pins = locked.map(([i, j]) => i * w + j)
  const isProof = mode === 'proof'
  const html = [
    '<table><thead><tr><th scope="col">#</th>',
    ...a[0].map((_, i) => '<th scope="col">' + letter(i) + '</th>'),
    '<th scope="col">Σ</th></tr></thead><tbody>',
  ]
  a.forEach((row, i) => {
    html.push('<tr><th scope="row">' + (i + 1) + '</th>')
    row.forEach((v, j) => {
      const key = i * w + j,
        pos = letter(j) + (i + 1),
        goal = goals.indexOf(key),
        lock = pins.includes(key)
      const extra = !blocked && goal < 0 && r.hidden.includes(key)
      const delta = v - counts[i][j],
        picked = key === goals[selected]
      let text,
        cls = ''
      if (isProof) {
        cls = picked ? 'chosen' : delta ? 'shift' : ''
        text = v + (delta ? '<small>' + (delta > 0 ? '+' : '') + delta + '</small>' : '')
      } else if (mode === 'draft') {
        text = v === null ? '—' : v
        if (v === null) cls = 'masked'
      } else {
        cls = goal >= 0 ? 'goal' : extra ? 'extra' : lock ? 'lock' : ''
        const symbol = goal >= 0 ? '◆' : extra ? '●' : lock ? '▣' : ''
        const action =
          goal >= 0
            ? t('Inspect', '查看')
            : lock
              ? t('Unlock', '解除保留')
              : t('Keep visible', '强制公开')
        const price = goal >= 0 ? '' : t(' · cost ', ' · 代价 ') + (costs?.[i][j] ?? 1)
        const label = pos + ' · ' + v + price + ' · ' + action
        text =
          '<button data-cell="' +
          key +
          '" title="' +
          label +
          '" aria-label="' +
          label +
          '">' +
          symbol +
          ' ' +
          v +
          '</button>'
      }
      html.push('<td class="' + cls + '">' + text + '</td>')
    })
    html.push('<td class="sum">' + sum(counts[i]) + '</td></tr>')
  })
  html.push(
    '</tbody><tfoot><tr><th scope="row">Σ</th>',
    ...a[0].map((_, i) => '<td>' + sum(counts.map((row) => row[i])) + '</td>'),
    '<td>' + sum(counts.map(sum)) + '</td></tr></tfoot></table>',
  )
  $(id).innerHTML = html.join('')
}
function proof() {
  const a = r.ranges[selected],
    value = side === 'low' ? a.min : a.max
  $('target').selectedIndex = selected
  $('low').textContent = t('Low ', '下限 ') + a.min
  $('high').textContent = t('High ', '上限 ') + a.max
  for (const id of ['low', 'high']) $(id).setAttribute('aria-pressed', String(id === side))
  matrix('witness', a[side], 'proof')
  $('headline').textContent = name(selected) + ' = ' + value
  $('note').textContent =
    r.status === 'infeasible'
      ? t(
          'Even hiding every eligible cell leaves some requests unmet. This shows the widest possible range.',
          '即使遮盖所有可选格，仍有要求无法满足。此处显示最大可能范围。',
        )
      : t(
          'Every published count and every total stays unchanged. Only hidden cells can move.',
          '所有公开计数和合计均保持不变。只有被遮盖的格子可以改变。',
        )
  for (const el of document.querySelectorAll('[data-range]'))
    el.setAttribute('aria-pressed', String(+el.dataset.range === selected))
}
function sheet() {
  const blocked = r.status === 'infeasible'
  $('toggle').hidden = blocked
  $('toggle').textContent = preview ? t('Show original', '查看原表') : t('Preview draft', '预览草稿')
  $('sheet').setAttribute('aria-label', t('Review counts', '审核计数'))
  $('witness').setAttribute('aria-label', t('Alternate table', '备选表格'))
  matrix('sheet', preview ? draft(r).counts : r.input.counts, preview ? 'draft' : 'input')
  document.querySelector('.legend').hidden = preview
  $('hint').textContent = preview
    ? t(
        'Only this grid is masked. The rest of the screen is private. Use the draft JSON for review.',
        '仅此表格已遮盖，其他区域仍含内部数据。请使用草稿 JSON 审核。',
      )
    : t(
        'Select a diamond to inspect it. Select any other count to lock or unlock publication and recalculate.',
        '点菱形查看目标格。点击其他格可切换强制公开并重算。',
      )
}
function render() {
  status()
  if (!r) return
  const blocked = r.status === 'infeasible'
  const k = $('example').value
  $('context').textContent =
    {
      library: t(
        'Four branches × five services. The four small diagonal counts are targets.',
        '四家分馆，五类服务。对角线上四个小计数为目标。',
      ),
      bridge: t(
        'Each row and column hides at least two counts. Totals still fix C2 without an extra cell.',
        '每行每列至少遮盖两格，但合计仍会泄露 C2。',
      ),
      quakes: t(
        'USGS 2000–05 by year, M8+, 7, 6 and 5 bands. Illustrative rules.',
        'USGS 2000–05 年全球地震，按年与震级 8+、7、6、5 分组。规则为假设。',
      ),
      blocked: t(
        'B1 must be at least 2. C1 must stay visible. Try unlocking C1.',
        'B1 至少为 2，C1 必须公开。可试着解除 C1 的保留。',
      ),
    }[k] ||
    t(
      'Custom integer counts · first row is 1, first column is A.',
      '自定义整数表 · 首行为 1，首列为 A。',
    )
  const items = [
    [t('Targets met', '满足目标'), r.ranges.filter((a) => a.meets).length + ' / ' + r.ranges.length],
    [t('Extra cells', '额外遮盖'), blocked ? '—' : r.hidden.length - r.ranges.length],
    [t('Weighted loss', '加权代价'), r.cost ?? '—'],
    [t('Greedy loss', '贪心代价'), r.baseline?.cost ?? '—'],
  ]
  $('metrics').innerHTML = items.map(([label, v]) => '<div>' + label + '<b>' + v + '</b></div>').join('')
  sheet()
  $('ranges').innerHTML =
    '<div class="range labels"><span>' +
    t('Cell', '格') +
    '</span><span>' +
    t('Before', '原范围') +
    '</span><span>' +
    t('Need', '要求') +
    '</span><span>' +
    t('After', '新范围') +
    '</span></div>' +
    r.ranges
      .map((a, i) => {
        const b = r.initial[i],
          [, , lo, hi] = r.input.targets[i]
        return (
          '<button class="range" data-range="' +
          i +
          '"><b>' +
          name(i) +
          '</b><span>' +
          b.min +
          '–' +
          b.max +
          '</span><span>' +
          lo +
          '–' +
          hi +
          '</span><strong>' +
          a.min +
          '–' +
          a.max +
          (a.meets ? ' ✓' : ' ×') +
          '</strong></button>'
        )
      })
      .join('')
  $('reason').textContent = blocked
    ? t(
        'After shows the widest range, hiding everything allowed. × means a rule still fails.',
        '新范围按所有可选格都遮盖计算。× 表示仍不达标。',
      )
    : t(
        'Greedy restores costly cells first. Search nodes used ',
        '贪心算法优先恢复高代价格。已搜索节点 ',
      ) +
      r.nodes +
      ' / ' +
      r.budget
  $('explain').hidden = !r.consequences?.length
  const w = r.input.counts[0].length
  $('impact').innerHTML = (r.consequences || [])
    .map(({ id, failures }) => {
      const price = r.input.costs?.flat()[id] ?? 1
      const changes = failures
        .map((f) => name(r.ranges.findIndex((a) => a.id === f.id)) + ' ' + f.min + '–' + f.max)
        .join(' · ')
      return (
        '<div><b>' +
        letter(id % w) +
        (1 + Math.floor(id / w)) +
        '</b>' +
        t(' · cost ', ' · 代价 ') +
        price +
        ' → ' +
        (changes || t('Still feasible', '仍可行')) +
        '</div>'
      )
    })
    .join('')
  $('target').replaceChildren(...r.ranges.map((_, i) => new Option(name(i), i)))
  proof()
}
function stop() {
  if (worker) worker.terminate()
  worker = r = null
  err = ''
  preview = false
  side = 'low'
  $('result')
    .querySelectorAll('#sheet,#ranges,#witness,#metrics')
    .forEach((el) => el.replaceChildren())
}
function calculate(index = 0, focus = null) {
  stop()
  selected = index
  try {
    const raw = $('input').value
    if (new TextEncoder().encode(raw).length > 32000) throw Error('32 kB')
    const input = JSON.parse(raw)
    worker = new Worker('./worker.mjs', { type: 'module' })
    worker.onmessage = ({ data }) => {
      r = data.report
      err = data.error || ''
      worker.terminate()
      worker = null
      render()
      if (focus === 'top') $(err ? 'error' : 'status').scrollIntoView({ block: 'start' })
      else if (focus !== null)
        document.querySelector('[data-cell="' + focus + '"]')?.focus({ preventScroll: true })
    }
    worker.onerror = () => {
      stop()
      err = 'Worker'
      status()
    }
    worker.postMessage(input)
  } catch (e) {
    err = e instanceof SyntaxError ? 'JSON' : e.message
    if (focus === 'top') $('status').scrollIntoView()
  }
  status()
}
function preset(k) {
  $('example').value = k
  $('input').value = JSON.stringify(examples[k], null, 2).replace(
    /\[\s*(-?\d+(?:,\s*\d+)+)\s*\]/g,
    (_, s) => '[' + s.replace(/\s/g, '') + ']',
  )
  calculate(k === 'bridge' ? 4 : 0)
}
$('sheet').onclick = (e) => {
  const button = e.target.closest('button[data-cell]')
  if (!button || !r) return
  const id = +button.dataset.cell,
    i = r.ranges.findIndex((a) => a.id === id)
  if (i >= 0) {
    selected = i
    side = 'low'
    proof()
    $('proof').scrollIntoView()
    $('target').focus({ preventScroll: true })
    return
  }
  const d = structuredClone(r.input),
    w = d.counts[0].length
  d.locked ??= []
  const j = d.locked.findIndex(([a, b]) => a * w + b === id)
  if (j >= 0) d.locked.splice(j, 1)
  else d.locked.push([Math.floor(id / w), id % w])
  $('example').value = 'custom'
  $('input').value = JSON.stringify(d)
  calculate(selected, id)
}
$('ranges').onclick = (e) => {
  const b = e.target.closest('[data-range]')
  if (b) {
    selected = +b.dataset.range
    side = 'low'
    proof()
    $('proof').scrollIntoView()
    $('target').focus({ preventScroll: true })
  }
}
$('toggle').onclick = () => {
  preview = !preview
  sheet()
}
$('lang').onclick = () => {
  zh = !zh
  document.documentElement.lang = t('en', 'zh-CN')
  $('lang').textContent = t('简体中文', 'English')
  for (const node of document.querySelectorAll('[data-z]')) {
    node.dataset.en ??= node.textContent
    node.textContent = t(node.dataset.en, node.dataset.z)
  }
  render()
}
$('example').onchange = (e) => preset(e.target.value)
$('reset').onclick = () => preset('library')
$('input').oninput = () => {
  stop()
  $('example').value = 'custom'
  status()
}
$('solve').onclick = () => calculate(0, 'top')
$('target').onchange = (e) => {
  selected = +e.target.value
  proof()
}
for (const id of ['low', 'high'])
  $(id).onclick = () => {
    side = id
    proof()
  }
for (const id of ['report', 'draft'])
  $(id).onclick = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(id === 'draft' ? draft(r) : r)], { type: 'application/json' }),
    )
    a.download = 'marginveil-' + (id === 'draft' ? 'draft' : 'PRIVATE-report') + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 15000)
  }
preset('library')
function roleChanged() {
  const target = $('role').value === 'target'
  $('lo').disabled = $('hi').disabled = !target
  $('weight').disabled = $('role').value !== 'option'
  $('ruleError').textContent = ''
}
function selectedCell() {
  const i = Number($('cell').value),
    w = r.input.counts[0].length
  return [Math.floor(i / w), i % w]
}
function populate() {
  const [row, col] = selectedCell()
  const d = r.input
  const find = (values) => values?.find(([i, j]) => i === row && j === col)
  const goal = find(d.targets),
    bounds = find(d.bounds),
    v = d.counts[row][col]
  $('value').value = v
  $('weight').value = d.costs?.[row][col] ?? 1
  $('role').value = goal ? 'target' : find(d.locked) ? 'locked' : 'option'
  $('lo').value = goal?.[2] ?? Math.max(0, v - 1)
  $('hi').value = goal?.[3] ?? Math.min(1000000, v + 1)
  $('minimum').value = bounds?.[2] ?? 0
  $('maximum').value = bounds?.[3] ?? 1000000
  roleChanged()
}
$('role').onchange = roleChanged
$('cell').onchange = populate
$('rules').onclick = () => {
  const w = r.input.counts[0].length
  $('cell').replaceChildren(
    ...r.input.counts.flat().map((_, i) => new Option(letter(i % w) + (1 + Math.floor(i / w)), i)),
  )
  $('cell').value = r.ranges[selected].id
  populate()
  $('ruleDialog').showModal()
}
$('cancel').onclick = () => $('ruleDialog').close()
$('form').oninput = () => {
  $('ruleError').textContent = ''
}
$('form').onsubmit = (e) => {
  e.preventDefault()
  const [row, col] = selectedCell(),
    d = structuredClone(r.input)
  const [value, weight, min, max, lo, hi] = ['value', 'weight', 'minimum', 'maximum', 'lo', 'hi'].map(
    (id) => $(id).valueAsNumber,
  )
  const role = $('role').value
  const others = (values) => (values || []).filter(([i, j]) => i !== row || j !== col)
  const fail = (en, cn) => ($('ruleError').textContent = t(en, cn))
  if (value < min || value > max)
    return fail('Public bounds must contain the count.', '公开约束须包含原始计数。')
  if (role === 'target' && (value < lo || value > hi || lo >= hi))
    return fail(
      'Use distinct ordered endpoints enclosing the count.',
      '目标上下限需递增且包含原始计数。',
    )
  d.counts[row][col] = value
  d.costs ??= d.counts.map((line) => line.map(() => 1))
  d.costs[row][col] = weight
  d.locked = others(d.locked)
  d.bounds = others(d.bounds)
  d.targets = others(d.targets)
  if (role === 'target') d.targets.push([row, col, lo, hi])
  if (role === 'locked') d.locked.push([row, col])
  if (min !== 0 || max !== 1000000) d.bounds.push([row, col, min, max])
  if (!d.targets.length || d.targets.length > 10)
    return fail('Keep 1–10 targets.', '请保留 1 至 10 个目标格。')
  $('ruleDialog').close()
  $('example').value = 'custom'
  $('input').value = JSON.stringify(d)
  calculate(role === 'target' ? d.targets.length - 1 : 0, 'top')
}
