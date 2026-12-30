export const materials = {
  PLA: [1.24, 2.4, 1],
  PETG: [1.27, 3.2, 1.15],
  ABS: [1.04, 3.8, 1.1],
  TPU: [1.21, 5.6, 1.7],
}
export const layers = { fine: 0.1, normal: 0.2, draft: 0.3 }
export const colors = {
  blue: '#335ee9',
  black: '#494f5b',
  white: '#f7f5ed',
  orange: '#ff702e',
  green: '#25937a',
  pink: '#e889a7',
}
export const defaults = () => ({
  material: 'PLA',
  color: 'blue',
  quality: 'normal',
  scale: '100',
  qty: '1',
  fill: 20,
})
// Ignore only numerical noise within a few floating-point steps of a whole dollar.
// The tolerance scales with the charge. Keep genuinely fractional amounts billable.
export function charge(amount) {
  const whole = Math.round(amount)
  const tolerance = 16 * Number.EPSILON * Math.abs(amount)
  return Math.abs(amount - whole) <= tolerance ? whole : Math.ceil(amount)
}
export function calculate(info, opt) {
  const { material, quality, fill, scale, qty } = opt
  if (!info) return { error: 'noModel' }
  if (![qty, scale].every((x) => /^[0-9]+$/.test(x) && Number(x) > 0) || qty > 100 || scale > 500)
    return { error: 'limit' }
  const k = scale / 100,
    size = info.size.map((x) => x * k),
    volume = (info.volume * k ** 3) / 1000,
    area = (info.area * k * k) / 100
  const stats = { size, volume, area, count: info.count }
  if (size.some((x) => x < 0.1 || x > 250)) return { error: 'bounds', stats }
  const [density, price, factor] = materials[material]
  const shell = Math.min(volume, area * 0.08)
  const used = (shell + ((volume - shell) * fill) / 100) * Number(qty)
  const weight = used * density
  const hours = ((used / 21.6) * factor * 0.2) / layers[quality] + qty * 0.15
  const filament = charge(weight * price),
    machine = charge(hours * 45),
    setup = 80
  return { stats, weight, hours, filament, machine, setup, total: filament + machine + setup }
}
