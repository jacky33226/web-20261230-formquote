const { chromium } = require('playwright-core')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const base = process.argv[2]
const errors = []
let browser
const act = (page, name) =>
  page
    .locator('[data-act="' + name + '"]:visible')
    .first()
    .click()
const check = async (page) =>
  assert(
    await page.evaluate(
      (width) =>
        document.documentElement.scrollWidth <= width &&
        [...document.querySelectorAll('dialog[open]')].every((d) => d.scrollWidth <= d.clientWidth),
      page.viewportSize().width,
    ),
    page.url() + ' ' + JSON.stringify(page.viewportSize()),
  )
async function audit(p) {
  await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
  const issues = await p.evaluate(async () =>
    (await axe.run()).violations.map((v) => [
      v.id,
      v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
    ]),
  )
  if (issues.length) {
    console.log(JSON.stringify(issues))
    errors.push(...issues)
  }
}
async function test() {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 } })
  ctx.setDefaultTimeout(12000)
  ctx.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  ctx.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  const p = await ctx.newPage()
  const click = (a) => act(p, a)
  const wait = (sel) => p.locator(sel).first().waitFor()
  await p.goto(base)
  await wait('#lang')
  const valid = (page) => page.waitForSelector('#bill .primary:enabled')
  await valid(p)
  await audit(p)

  const nav = async (page, key) => page.click('nav a[href="#' + key + '"]')
  const total = () => p.innerText('.total strong')
  const set = async (id, v) => p.fill('#' + id, String(v))
  const canvas = async (page) => {
    await page.waitForTimeout(165)
    return page.evaluate(() => document.querySelector('canvas').toDataURL().slice(0, 500000))
  }
  assert.match(await p.innerText('#filedata'), /66,240/)
  const before = await canvas(p)
  await p.focus('canvas')
  await p.keyboard.press('ArrowLeft')
  assert((await canvas(p)) !== before, 'camera rotation changes geometry projection')
  await click('wire')
  assert.equal(await p.getAttribute('[data-act="wire"]', 'aria-pressed'), 'true')
  await click('wire')
  await click('original')
  await click('auto')
  await click('auto')
  await click('zoomIn')
  await click('zoomOut')
  await p.selectOption('#samples', 'box')
  await valid(p)
  assert.match(await p.innerText('.metrics'), /20 × 20 × 20 mm/)
  assert.match(await p.innerText('.metrics'), /8 cm³/)
  assert.match(await p.innerText('.metrics'), /24 cm²/)
  const initial = await total()
  await click('color:orange')
  assert.equal(await total(), initial)
  await click('material:TPU')
  assert.notEqual(await total(), initial)
  await click('quality:fine')
  await click('plus')
  await set('scale', 200)
  assert.match(await p.innerText('.metrics'), /64 cm³/)
  await p.focus('#fill')
  await p.keyboard.press('End')
  assert.equal(await p.innerText('#fillout'), '100%')
  await p.click('summary')
  const weight = Number((await p.innerText('details .spec strong')).split(' ')[0])
  assert(Math.abs(weight - 154.88) < 0.001)
  for (const [field, bad] of [
    ['qty', '101'],
    ['qty', '0'],
    ['qty', '-1'],
    ['qty', '4.1'],
    ['qty', '1e2'],
    ['scale', '501'],
    ['scale', '0'],
    ['scale', ''],
  ]) {
    const old = await p.inputValue('#' + field)
    await set(field, bad)
    assert.equal(await p.inputValue('#' + field), bad)
    assert(await p.isDisabled('[data-act=export]'))
    assert(await p.isDisabled('[data-act=saveQuote]'))
    await set(field, old)
  }
  await click('settingsReset')
  const pending = p.waitForEvent('download')
  await click('downloadSTL')
  const result = await pending,
    bytes = fs.readFileSync(await result.path())
  assert.equal(bytes.readUInt32LE(80), 12)
  assert.equal(bytes.length, 684)
  const input = async (name, buffer) =>
    p.setInputFiles('#file', { name, mimeType: 'application/octet-stream', buffer })
  await input('=File.STL', bytes)
  await valid(p)
  assert.equal(await total(), initial)
  assert.equal(await p.innerText('#filename'), '=File.STL')
  const tetra = [
    [
      [0, 0, 0],
      [0, 20, 0],
      [20, 0, 0],
    ],
    [
      [0, 0, 0],
      [20, 0, 0],
      [0, 0, 20],
    ],
    [
      [0, 0, 0],
      [0, 0, 20],
      [0, 20, 0],
    ],
    [
      [20, 0, 0],
      [0, 20, 0],
      [0, 0, 20],
    ],
  ]
  function ascii(faces) {
    return Buffer.from(
      'solid abc\n' +
        faces
          .map(
            (v) =>
              'facet normal 0 0 0\nouter loop\n' +
              v.map((x) => 'vertex ' + x.join(' ')).join('\n') +
              '\nendloop\nendfacet',
          )
          .join('\n') +
        '\nendsolid abc\n',
    )
  }
  const csvWait = p.waitForEvent('download')
  await click('export')
  await click('csv')
  const csv = fs.readFileSync(await (await csvWait).path(), 'utf8')
  assert(csv.includes("'=File.STL") && csv.includes('PLA') && csv.includes('8 cm³'))
  const pdf = await p.pdf({ format: 'A4' })
  assert(pdf.length > 5000)
  await click('close')
  const broken = Buffer.from(bytes)
  broken.writeFloatLE(NaN, 96)
  for (const [name, buf] of [
    ['wrong.txt', bytes],
    ['damaged.stl', broken],
    ['short.stl', bytes.subarray(0, 600)],
    ['fake.stl', Buffer.from('solid broken')],
    ['holes.stl', ascii(tetra.slice(1))],
    ['flipped.stl', ascii([...tetra.slice(0, 3), [...tetra[3]].reverse()])],
    ['duplicate.stl', ascii([...tetra, tetra[2]])],
  ]) {
    await input(name, buf)
    await wait('[data-act=discard]')
    assert(await p.isDisabled('[data-act=saveQuote]'))
    assert.equal(await total(), '—')
  }
  await input('tetra.stl', ascii(tetra))
  await valid(p)
  assert.match(await p.innerText('.metrics'), /1.333 cm³/)
  const large = ascii(tetra.map((tri) => tri.map((pt) => pt.map((x) => x * 20))))
  await input('large.stl', large)
  await wait('.err:has-text("250")')
  await set('scale', 50)
  await valid(p)
  assert.match(await p.innerText('.metrics'), /200 × 200 × 200 mm/)
  await input('A.stl', bytes)
  await input('last.stl', ascii(tetra))
  await valid(p)
  assert.match(await p.innerText('.metrics'), /0.167 cm³/)
  console.log('3D view, ASCII, binary, bad geometry, dimensions, settings, totals, PDF and CSV')
  await click('settingsReset')
  const q = await ctx.newPage()
  await q.goto(base + '#quotes')
  await q.waitForSelector('.history')
  await click('saveQuote')
  await wait('dialog .sheet')
  await click('close')
  await q.waitForSelector('.history article')
  await nav(q, 'estimate')
  await valid(q)
  await Promise.all([p, q].map((page) => act(page, 'saveQuote')))
  for (const page of [p, q]) {
    await page.waitForSelector('dialog .sheet')
    await act(page, 'close')
  }
  await nav(p, 'quotes')
  await p.waitForFunction(() => document.querySelectorAll('.history article').length === 3)
  assert.equal(await p.locator('.history h2').filter({ hasText: 'last.stl' }).count(), 2)
  await p.reload()
  await wait('.history article')
  await click('open:1')
  assert.match(await p.innerText('.sheet'), /last.stl/)
  await click('close')
  await click('delete:2')
  await click('confirm')
  await p.waitForFunction(() => document.querySelectorAll('.history article').length === 2)
  await audit(p)
  await nav(p, 'estimate')
  await valid(p)
  await p.selectOption('#samples', 'box')
  await valid(p)
  const amounts = await p.evaluate(async () => {
    const { charge, calculate, defaults } = await import('./estimate.js')
    const opt = { ...defaults(), fill: 100 }
    const materialAt = (value) =>
      calculate({ size: [10, 10, 10], count: 12, area: 600, volume: (value / 2.4 / 1.24) * 1000 }, opt)
        .filament
    return [
      charge(239.00000000000003),
      charge(239.000001),
      charge(238.999999),
      materialAt(2 + Number.EPSILON * 4),
      materialAt(2.000001),
      charge(0.00002),
    ]
  })
  assert.deepEqual(amounts, [239, 240, 239, 2, 3, 1])
  for (const [mat, quality, qty, scale, fill, cost] of [
    ['TPU', 'normal', 20, 150, 0, 441],
    ['ABS', 'normal', 45, 100, 75, 972],
    ['PETG', 'draft', 60, 150, 0, 819],
    ['PLA', 'draft', 20, 100, 30, 239],
  ]) {
    await click('material:' + mat)
    await click('quality:' + quality)
    await set('scale', scale)
    await set('qty', qty)
    await p.locator('#fill').evaluate((el, value) => {
      el.value = value
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, fill)
    if (!(await p.locator('details').evaluate((el) => el.open))) await p.click('summary')
    assert.equal(await p.locator('details .spec strong').last().innerText(), 'NT$' + cost)
  }
  assert.equal(await total(), 'NT$542')
  assert.equal(await p.locator('details .spec strong').nth(3).innerText(), 'NT$223')
  await click('saveQuote')
  await wait('dialog .sheet')
  assert.equal(await p.innerText('.sheet .total strong'), 'NT$542')
  await click('close')
  await nav(p, 'quotes')
  await p.reload()
  await wait('.history article')
  await click('open:4')
  assert.equal(await p.innerText('.sheet .total strong'), 'NT$542')
  await p.emulateMedia({ media: 'print' })
  assert.match(await p.innerText('.sheet'), /NT\$239/)
  assert.match(await p.innerText('.sheet'), /NT\$223/)
  assert.match(await p.innerText('.sheet'), /NT\$542/)
  assert((await p.pdf({ format: 'A4' })).length > 5000)
  await p.emulateMedia({ media: 'screen' })
  const fileReady = p.waitForEvent('download')
  await click('csv')
  const exported = fs.readFileSync(await (await fileReady).path(), 'utf8')
  for (const entry of ['"材料費","223"', '"列印工時費","239"', '"預估總價","542"'])
    assert(exported.includes(entry))
  await click('close')
  await nav(p, 'estimate')
  await valid(p)
  await p.selectOption('#samples', 'box')
  await valid(p)
  console.log('four material rounding regressions, fractions, stored total, print and CSV')
  for (const width of [320, 390, 768, 1024, 1440]) {
    await p.setViewportSize({ width, height: 830 })
    for (const [idx, lang] of ['zh-Hant', 'en', 'ja'].entries()) {
      await p.selectOption('#lang', String(idx))
      await valid(p)
      assert.equal(await p.getAttribute('html', 'lang'), lang)
      await check(p)
      await click('export')
      await check(p)
      await p.keyboard.press('Escape')
      await nav(p, 'quotes')
      await check(p)
      await nav(p, 'estimate')
      await check(p)
    }
  }
  await p.reload()
  await wait('#lang')
  assert.equal(await p.getAttribute('html', 'lang'), 'ja')
  console.log('3 languages x 5 widths, concurrent save, persisted quotes, reload and delete')
  const sw = await ctx.newPage()
  await sw.addInitScript(() => {
    const fn = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : fn.call(this, type, ...args)
    }
  })
  await sw.goto(base)
  await valid(sw)
  await sw.selectOption('#samples', 'box')
  await valid(sw)
  const raw = await canvas(sw)
  await sw.focus('canvas')
  await sw.keyboard.press('ArrowRight')
  assert(raw !== (await canvas(sw)), 'software rotation')
  console.log('software rendering without WebGL')
  const mobile = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 320, height: 820 },
  })
  mobile.on('pageerror', (e) => errors.push(e.message))
  mobile.setDefaultTimeout(7500)
  await mobile.goto(base)
  await valid(mobile)
  for (const [n, lang] of [
    [20, '0'],
    [50, '1'],
    [95, '2'],
  ]) {
    const label = 'X'.repeat(n) + '.stl'
    await mobile.selectOption('#lang', lang)
    await mobile.setInputFiles('#file', {
      name: label,
      mimeType: 'application/octet-stream',
      buffer: bytes,
    })
    await valid(mobile)
    assert.equal(await mobile.innerText('#filename'), label)
    assert.equal(await mobile.getAttribute('#filename', 'title'), label)
    for (const width of [320, 390, 768, 830, 1024, 1440]) {
      await mobile.setViewportSize({ width, height: 820 })
      await check(mobile)
      const bounds = await mobile.locator('[data-act=settingsReset]').boundingBox()
      assert(bounds.x >= 0 && bounds.x + bounds.width <= width)
    }
    await mobile.setViewportSize({ width: 320, height: 810 })
    await mobile.tap('[data-act=settingsReset]')
    await act(mobile, 'saveQuote')
    await mobile.waitForSelector('.sheet')
    assert.equal(await mobile.innerText('.sheet h2'), label)
    await check(mobile)
    await act(mobile, 'close')
    await nav(mobile, 'quotes')
    await check(mobile)
    assert.equal(await mobile.locator('.history h2').first().innerText(), label)
    await mobile.setViewportSize({ width: 768, height: 860 })
    await check(mobile)
    await nav(mobile, 'estimate')
  }
  await mobile.close()
  console.log('mobile physical viewport widths, long STL names, controls, saved sheets and history')
  const retryPage = await ctx.newPage()
  await retryPage.addInitScript(() => {
    const failures = Number(sessionStorage.getItem('failures') ?? '2')
    if (failures > 0) {
      sessionStorage.setItem('failures', String(failures - 1))
      indexedDB.open = () => {
        throw Error('blocked')
      }
    }
  })
  await retryPage.goto(base)
  for (const remaining of ['1', '0']) {
    await retryPage.waitForSelector('[data-act=retry]')
    assert.equal(await retryPage.evaluate(() => sessionStorage.getItem('failures')), remaining)
    await Promise.all([retryPage.waitForEvent('load'), act(retryPage, 'retry')])
  }
  await retryPage.waitForSelector('#lang')
  console.log('manual recovery after two failed storage initializations')

  assert.deepEqual(errors, [])
  console.log('PASS', base)
}
test()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => browser?.close())
