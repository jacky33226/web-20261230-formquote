import { $, icon as i, btn, esc, language, toast, database, popup, dialog, dismiss, money } from './core.js'
import { materials, layers, colors, defaults, calculate } from './estimate.js'
import { binary } from './geometry.js'
import { viewer } from './assets/scene.js'
import { messages } from './lang.js'
const { t, pick, set, selector } = language('formquote.locale', messages)
const samples = ['sample', 'box', 'cone']
let data,
  commit,
  view,
  scene,
  worker,
  stats,
  points,
  settings = defaults(),
  file = '',
  source = 'sample',
  issue = 'loading',
  saving = false,
  selection = null,
  revision = 0
const active = (k) => (k === 'estimate' ? '#estimate' : '#quotes')
const action = (a, icon, label, cls = 'outline', disabled = false) =>
  btn(a, i(icon, 17) + t(label), cls, '', disabled ? 'disabled' : '')
const tool = (a, icon, s = 18) => btn(a, i(icon, s), 'ico', t(a))
const pressed = (v) => 'aria-pressed="' + v + '"'
const val = (value, unit = '') =>
  value === undefined
    ? '—'
    : (value > 0 && value < 0.001
        ? value.toExponential(2)
        : Number(value.toFixed(3)).toLocaleString('en-US', { maximumFractionDigits: 3 })) + unit
const text = (k, v) => `<div class="line spec"><span>${t(k)}</span><strong>${v}</strong></div>`
const title = (q) => (q.source ? t(q.source) : q.file)
const dim = (s) => (s ? s.size.map((x) => val(x)).join(' × ') + ' mm' : '—')
const id = (q) => 'FQ-' + String(q.id).padStart(4, '0')
const created = (q) =>
  new Date(q.time).toLocaleString(document.documentElement.lang, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
const modelName = () => (source ? t(source) : file)
const brand = () =>
  `<span class="logo row"><img src="assets/logo.svg" alt="" width="37">Form<span>Quote</span></span>`
const modal = (key, html, cls) => popup(key, html + '<p class="err" role="alert"></p>', t('close'), cls)
const fileInput = '<input id="file" type="file" hidden accept=".stl">'
function header() {
  return `<a class="skip" href="#main">${t('skip')}</a><header><div class="wrap line"><a href="#estimate" class="home">${brand()}</a><nav>${['estimate', 'quotes'].map((k, j) => `<a href="${active(k)}" ${view === k ? 'aria-current="page"' : ''}>${i(j ? 'file-text' : 'box', 17)}${t(k)}${j ? '<b id="count">' + data.quotes.length + '</b>' : ''}</a>`).join('')}</nav>${selector()}</div></header>`
}
function studio() {
  return `<section class="preview panel" id="preview"><div class="line filehead"><div class="row grow">${i('file-box', 23)}<div class="grow"><strong id="filename"></strong><small id="filedata"></small></div></div><label class="examples"><select id="samples" aria-label="${t('choose')}">${samples.map((k) => `<option value="${k}" ${source === k ? 'selected' : ''}>${t(k)}</option>`).join('')}${!source ? `<option selected value="">${t('example')}</option>` : ''}</select>${i('chevron-down', 14)}</label></div>
 <div id="stage"><canvas id="model" tabindex="0" role="img" aria-label="${t('preview')}"></canvas>
 <div class="toptools">${tool('original', 'rotate-ccw')}${tool('wire', 'boxes')}${tool('auto', 'rotate-3d')}</div>
 <div class="zoom">${tool('zoomIn', 'plus')}${tool('zoomOut', 'minus')}</div>
 <div class="axis" aria-hidden="true"><svg viewBox="0 0 74 65"><g fill="none" stroke-width="2.4" stroke-linecap="round"><path d="M36 38V12" stroke="#3478de"/><path d="M36 38 11 49" stroke="#199e83"/><path d="m36 38 25 11" stroke="#dc5d49"/></g><circle cx="36" cy="38" r="3" fill="#53637e"/><text x="32" y="9" fill="#2655a9">Z</text><text x="2" y="58" fill="#18795c">Y</text><text x="62" y="58" fill="#ad423a">X</text></svg></div>
 <div class="tip row">${i('mouse-pointer-2', 14)}${t('viewTip')}</div>
 <div class="viewAlert" role="status"></div></div>
 <div class="metrics"></div>
 </section>
 <div class="line footnotes"><p class="muted">${t('formats')}</p>${btn('downloadSTL', i('download', 16) + t('downloadSTL'), 'link')}</div>`
}
function config() {
  const opt = settings
  return `<div class="line side-title"><h2 class="row">${i('settings-2')}${t('options')}</h2>${btn('settingsReset', i('rotate-ccw', 15) + t('settingsReset'), 'link')}</div>
 <fieldset><legend>${t('material')}</legend><div class="materials">${Object.keys(materials)
   .map((k) => btn('material:' + k, k, '', '', pressed(k === opt.material)))
   .join('')}</div><p class="muted matHint">${t(opt.material.toLowerCase())}</p></fieldset>
 <fieldset class="color"><legend>${t('color')} <small>${t(opt.color)}</small></legend><div class="swatches">${Object.entries(
   colors,
 )
   .map(([k, c]) =>
     btn('color:' + k, `<span style="background:${c}"></span>`, '', t(k), pressed(k === opt.color)),
   )
   .join('')}</div></fieldset>
 <fieldset><legend>${t('quality')}</legend><div class="layers">${Object.entries(layers)
   .map(([k, m]) =>
     btn('quality:' + k, `${t(k)}<small>${m} mm</small>`, '', '', pressed(k === opt.quality)),
   )
   .join('')}</div></fieldset>
 <div class="fill"><label class="line" for="fill">${t('fill')}<output id="fillout">${opt.fill}%</output></label><input type="range" min="0" max="100" step="5" id="fill" value="${opt.fill}"></div>
 <div class="pair"><div><label for="scale">${t('scale')}</label><span class="number"><input id="scale" inputmode="numeric" value="${esc(opt.scale)}">%</span></div><div><label for="qty">${t('qty')}</label><span class="number">${tool('minus', 'minus', 16)}<input id="qty" inputmode="numeric" value="${esc(opt.qty)}">${tool('plus', 'plus', 16)}</span></div></div>`
}
function breakdown(r) {
  return (
    text('weight', val(r.weight, ' g')) +
    text('hours', val(r.hours, ' h')) +
    text('setup', money(r.setup)) +
    text('filament', money(r.filament)) +
    text('machine', money(r.machine))
  )
}
function price() {
  const row = calculate(stats, settings)
  const m = row.stats
  const error = issue || row.error
  $('.metrics').innerHTML =
    `<div><small>${i('ruler', 16)}${t('size')}</small><strong>${dim(m)}</strong></div><div><small>${i('box', 16)}${t('volume')}</small><strong>${val(m?.volume, ' cm³')}</strong></div><div><small>${i('layers', 16)}${t('surface')}</small><strong>${val(m?.area, ' cm²')}</strong></div>`
  const opened = $('#break')?.open
  $('#bill').innerHTML =
    `${error ? `<p class="err" role="alert">${t(error)}</p>` : `<details id="break" ${opened ? 'open' : ''}><summary>${t('subtotal')}${i('chevron-down', 16)}</summary>${breakdown(row)}</details>`}
 <div class="line total"><span>${t('price')}</span><strong>${error ? '—' : money(row.total)}</strong></div>
 <div class="buttons">${action('saveQuote', 'save', 'saveQuote', 'outline', !!error || saving)}${action('export', 'file-text', 'export', 'primary', !!error)}</div>`
  $('#fillout').textContent = settings.fill + '%'
  for (const a of ['plus', 'minus'])
    $('[data-act=' + a + ']').disabled =
      !/^\d+$/.test(settings.qty) ||
      Number(settings.qty) < 1 ||
      Number(settings.qty) > 100 ||
      (a === 'plus' ? Number(settings.qty) >= 100 : Number(settings.qty) <= 1)
}
function status() {
  if (view !== 'estimate' || !$('#preview') || !data) return
  $('#filename').textContent = modelName() || t('noModel')
  $('#filename').title = modelName() || ''
  $('#filedata').textContent = stats
    ? [
        source ? t('example') : 'STL',
        stats.count.toLocaleString('en-US') + ' ' + t('faces'),
        scene.software ? t('fallback') : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : t('noModel')
  const alert = $('.viewAlert')
  alert.innerHTML = issue
    ? `<p>${t(issue)}</p>${issue !== 'loading' ? action('discard', 'refresh-cw', 'discard') : ''}`
    : ''
  alert.hidden = !issue
  $('[data-act=downloadSTL]').hidden = !source || !points
  $('#samples').innerHTML =
    samples.map((k) => `<option value="${k}" ${source === k ? 'selected' : ''}>${t(k)}</option>`).join('') +
    (!source ? `<option selected value="">${t('example')}</option>` : '')
  for (const a of document.querySelectorAll('#stage .ico')) a.disabled = !stats
  scene.color(colors[settings.color])
  scene.load(points, stats)
  marks()
  price()
}
function marks() {
  for (const [a, v] of Object.entries(scene.state()))
    $('[data-act=' + a + ']')?.setAttribute('aria-pressed', String(v))
}
function updateConfig(a) {
  const focus = document.activeElement?.dataset.act
  $('#config').innerHTML = config()
  scene.color(colors[settings.color])
  price()
  if (focus) $('[data-act="' + CSS.escape(focus) + '"]')?.focus({ preventScroll: true })
}
function historyPage() {
  return `<div class="line heading"><h1>${t('quotes')}</h1>${action('back', 'arrow-left', 'estimate')}</div><p class="muted">${t('privacy')}</p><div class="history">${data.quotes.map((q) => `<article class="panel"><div class="line"><strong>${id(q)}</strong><small>${created(q)}</small></div><h2>${esc(title(q))}</h2><p>${q.settings.material} · ${t(q.settings.color)} · ${layers[q.settings.quality]} mm · ×${Number(q.settings.qty)}</p><small>${dim(q.result.stats)}</small><div class="line"><strong>${money(q.result.total)}</strong><div class="row">${btn('delete:' + q.id, i('trash-2', 17), 'ico', t('remove') + ' ' + id(q))}${btn('open:' + q.id, t('detail') + i('arrow-right', 15), 'outline')}</div></div></article>`).join('') || `<div class="empty">${i('archive', 34)}<p>${t('empty')}</p>${action('back', 'plus', 'estimate', 'primary')}</div>`}</div>`
}
function render(translate = false) {
  if (!data) return
  const root = $('#app')
  const canvas = $('#model')
  if (!canvas || translate) {
    root.innerHTML =
      header() +
      `<main class="wrap" tabindex="-1" id="main"><div id="calculator"><div class="heading line"><h1>${t('title')}</h1><div class="row"><span class="muted hint">${t('hint')}</span>${action('import', 'file-up', 'import', 'primary')}${fileInput}</div></div>
 <div class="workspace"><div class="left">${studio()}</div><aside class="panel"><div id="config">${config()}</div><div id="bill"></div></aside></div>
 <div class="foot line"><p class="muted">${t('demo')}</p>${action('about', 'info', 'about', 'link')}</div></div><div id="history"></div></main>`
    if (canvas) {
      $('#model').replaceWith(canvas)
      canvas.setAttribute('aria-label', t('preview'))
    } else scene = viewer($('#model'))
    status()
  } else $('header').outerHTML = header().slice(header().indexOf('<header>'))
  $('#calculator').hidden = view !== 'estimate'
  $('#history').hidden = view === 'estimate'
  if (view === 'quotes') {
    $('#history').innerHTML = historyPage()
    scene.spin(false)
    marks()
  } else $('#history').replaceChildren()
}
function navigate() {
  revision++
  dismiss()
  view = location.hash === '#quotes' ? 'quotes' : 'estimate'
  render()
  if (view === 'estimate') status()
  window.scrollTo(0, 0)
}
function go(v) {
  if (location.hash !== active(v)) window.history.pushState(null, '', active(v))
  navigate()
}
function analyze(name, files) {
  worker?.terminate()
  worker = null
  stats = null
  points = null
  issue = 'loading'
  file = files?.[0]?.name || ''
  source = name
  if (!name) {
    if (files?.length !== 1 || !file.toLowerCase().endsWith('.stl')) issue = 'format'
    else if (files[0].size > 15000000) issue = 'large'
  }
  status()
  if (issue !== 'loading') return
  let task
  try {
    task = worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    const finish = (res) => {
      if (task !== worker) return
      stats = res.stats || null
      points = res.v || null
      issue = res.error || ''
      task.terminate()
      worker = null
      status()
    }
    task.onmessage = (e) => finish(e.data)
    task.onerror = () => finish({ error: 'format' })
    if (name) task.postMessage({ sample: name })
    else
      files[0]
        .arrayBuffer()
        .then((buf) => {
          if (task === worker) task.postMessage({ file: buf }, [buf])
        })
        .catch(() => finish({ error: 'format' }))
  } catch {
    issue = 'format'
    status()
  }
}
function download(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function quote() {
  const result = calculate(stats, settings)
  if (issue || result.error) throw Error(issue || result.error)
  return { settings: { ...settings }, file, source, time: Date.now(), result }
}
function rows(q) {
  const r = q.result,
    s = q.settings
  return [
    ['created', created(q)],
    ['size', dim(r.stats)],
    ['volume', val(r.stats.volume, ' cm³')],
    ['surface', val(r.stats.area, ' cm²')],
    ['faces', r.stats.count],
    ['material', s.material],
    ['color', t(s.color)],
    ['quality', layers[s.quality] + ' mm'],
    ['fill', s.fill + '%'],
    ['scale', Number(s.scale) + '%'],
    ['qty', Number(s.qty)],
    ['weight', val(r.weight, ' g')],
    ['hours', val(r.hours, ' h')],
    ['setup', r.setup],
    ['filament', r.filament],
    ['machine', r.machine],
    ['price', r.total],
  ]
}
function showQuote(q) {
  selection = q
  const s = q.settings
  modal(
    t('detail'),
    `<div class="sheet"><div class="line">${brand()}<b>${q.id ? id(q) : t('estimate')}</b></div><h2>${esc(title(q))}</h2><small>${created(q)}</small><div class="printgrid">${rows(
      q,
    )
      .slice(1, 11)
      .map(([k, v]) => text(k, v))
      .join('')}</div>
 ${breakdown(q.result)}<div class="line total"><b>${t('price')}</b><strong>${money(q.result.total)}</strong></div><p class="muted">${t('demo')}</p></div><div class="buttons noprint">${action('csv', 'download', 'csv')}${action('pdf', 'printer', 'pdf', 'primary')}</div>`,
    'wide',
  )
}
function csv(q) {
  const safe = (v) =>
    '"' +
    String(v)
      .replace(/^[\s\uFEFF]*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"'
  const fields = [
    ['FormQuote', q.id ? id(q) : t('estimate')],
    ['STL', title(q)],
    ...rows(q).map(([k, v]) => [t(k), v]),
    ['TWD', t('demo')],
  ]
  download(
    new Blob(['\uFEFF' + fields.map((r) => r.map(safe).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
    (q.id ? id(q) : 'FormQuote') + '.csv',
  )
}
async function act(a, x) {
  if (a === 'retry') return location.reload()
  if (a === 'close') return dismiss()
  if (a === 'back') return go('estimate')
  if (a === 'import') return $('#file').click()
  if (a === 'discard') return analyze('sample')
  if (a === 'downloadSTL' && source && points)
    return download(new Blob([binary(points)], { type: 'model/stl' }), source + '.stl')
  if (a === 'about')
    return modal(
      t('about'),
      `<p>${t('method')}</p><p class="muted">${t('demo')}</p><p class="muted">${t('privacy')}</p>`,
    )
  if (['material', 'color', 'quality'].includes(a)) {
    settings[a] = x
    updateConfig()
    return
  }
  if (a === 'settingsReset') {
    settings = defaults()
    updateConfig()
    return
  }
  if (a === 'plus' || a === 'minus') {
    settings.qty = String(Math.max(1, Math.min(100, Number(settings.qty) + (a === 'plus' ? 1 : -1))))
    $('#qty').value = settings.qty
    price()
    return
  }
  if (a === 'saveQuote') {
    if (saving) return
    const q = quote(),
      token = revision
    saving = true
    price()
    try {
      await commit((s) => {
        q.id = ++s.counter
        s.quotes.unshift(q)
      })
      if (token === revision && !dialog.open) showQuote(q)
    } finally {
      saving = false
      if (view === 'estimate' && data) price()
    }
    return
  }
  if (a === 'export') return showQuote(quote())
  if (a === 'open') return showQuote(data.quotes.find((q) => q.id === Number(x)))
  if (a === 'delete') {
    selection = data.quotes.find((q) => q.id === Number(x))
    return modal(
      t('remove') + ' ' + id(selection),
      `<p>${t('clear')}</p><div class="buttons">${btn('close', t('cancel'), 'outline')}${btn('confirm', t('remove'), 'primary')}</div>`,
    )
  }
  if (a === 'confirm') {
    const target = selection
    await commit((s) => {
      if (!s.quotes.some((q) => q.id === target.id)) throw Error('stale')
      s.quotes = s.quotes.filter((q) => q.id !== target.id)
    })
    if (selection === target) dismiss()
    return
  }
  if (a === 'pdf') return window.print()
  if (a === 'csv') return csv(selection)
  scene.change(a)
  marks()
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]')
  if (e.target.closest('.skip')) {
    e.preventDefault()
    $('#main').focus()
    return
  }
  const link = e.target.closest('a[href^="#"]')
  if (link) {
    e.preventDefault()
    go(link.hash.slice(1))
    return
  }
  if (!b) return
  try {
    await act(...b.dataset.act.split(':'))
  } catch (e) {
    const msg = t(messages[e.message] ? e.message : 'failed')
    if (dialog.open) $('.err', dialog).textContent = msg
    else toast(msg)
  }
})
document.addEventListener('keydown', (e) => {
  if (e.target.id !== 'model') return
  const key = {
    ArrowLeft: 'rotateL',
    ArrowRight: 'rotateR',
    '+': 'zoomIn',
    '-': 'zoomOut',
    Home: 'original',
  }[e.key]
  if (key) {
    e.preventDefault()
    scene.change(key)
  }
})
document.addEventListener('input', (e) => {
  const { id, value } = e.target
  if (['qty', 'scale', 'fill'].includes(id)) {
    settings[id] = id === 'fill' ? Number(value) : value
    price()
  }
})
document.addEventListener('change', (e) => {
  const el = e.target
  if (el.id === 'lang') {
    set(el.value)
    render(true)
  }
  if (el.id === 'samples') analyze(el.value || 'sample')
  if (el.id === 'file' && el.files.length) {
    analyze('', [...el.files])
    el.value = ''
  }
})
for (const key of ['dragover', 'drop', 'dragleave'])
  document.addEventListener(key, (e) => {
    e.preventDefault()
    if (view !== 'estimate' || dialog.open) return
    $('#preview').classList.toggle('drag', key === 'dragover')
    if (key === 'drop') analyze('', [...e.dataTransfer.files])
  })
function failure() {
  dismiss()
  data = null
  $('#app').innerHTML =
    `<main class="empty"><p>${t('failed')}</p>${btn('retry', t('retry'), 'outline')}</main>`
}
try {
  commit = await database(
    'formquote.local.v1',
    () => ({ counter: 0, quotes: [] }),
    (s) => {
      if (!s) return failure()
      data = s
      if (view === 'quotes') render()
      else if ($('#count')) $('#count').textContent = s.quotes.length
    },
  )
  navigate()
  analyze('sample')
  window.addEventListener('popstate', navigate)
} catch {
  failure()
}
