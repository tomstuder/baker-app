/**
 * Bake pricing: what a batch costs (ingredients, materials, your time) and a suggested price per
 * piece with a markup. Pure functions; `components/references/pricing.tsx` is UI only.
 *
 * Blank number fields arrive as NaN. Blank costs count as 0, like the calculator. An ingredient whose
 * pack unit and amount unit can't be converted (grams vs millilitres vs "each") is left out of the
 * total and flagged, rather than guessed.
 */

export type Unit = 'g' | 'kg' | 'oz' | 'lb' | 'ml' | 'l' | 'each'
type Kind = 'mass' | 'volume' | 'count'

const UNIT_INFO: Record<Unit, { kind: Kind; factor: number }> = {
  g: { kind: 'mass', factor: 1 },
  kg: { kind: 'mass', factor: 1000 },
  oz: { kind: 'mass', factor: 28.349523125 },
  lb: { kind: 'mass', factor: 453.59237 },
  ml: { kind: 'volume', factor: 1 },
  l: { kind: 'volume', factor: 1000 },
  each: { kind: 'count', factor: 1 },
}

export const UNITS = Object.keys(UNIT_INFO) as Unit[]
export const CURRENCIES = ['$', '€', '£'] as const
export const ROUND_STEPS = [0, 0.25, 0.5, 1] as const
export const MARKUP_PRESETS = [50, 100, 200] as const

export type IngredientCost = {
  id: string
  name: string
  /** What you paid for the pack or bag. */
  packPrice: number
  packSize: number
  packUnit: Unit
  /** How much of it one batch uses. */
  used: number
  usedUnit: Unit
}

export type ExtraCost = { id: string; name: string; cost: number; per: 'batch' | 'piece' }

export type PricingState = {
  title: string
  currency: string
  /** Loaves or pieces one batch makes. */
  pieces: number
  ingredients: IngredientCost[]
  /** Packaging, labels, oven energy and the like. */
  extras: ExtraCost[]
  hours: number
  hourlyRate: number
  markupPct: number
  /** Round the price up to this step (0 = no rounding). */
  roundTo: number
}

export type IngredientLine = { name: string; cost: number; ok: boolean }

export type PricingResult = {
  lines: IngredientLine[]
  ingredients: number
  /** Materials charged once per batch plus per-piece materials × pieces. */
  materials: number
  labor: number
  batchCost: number
  /** NaN until the batch makes at least one piece. */
  costPerPiece: number
  pricePerPiece: number
  pricePerBatch: number
  profitPerPiece: number
  /** Profit as a share of the price (what many sellers call margin). */
  marginPct: number
  unmatchedUnits: string[]
}

const num = (n: number) => (Number.isFinite(n) ? n : 0)

/** Converts an amount between units of the same kind; NaN when the kinds differ (g → ml). */
export function convertAmount(value: number, from: Unit, to: Unit): number {
  const a = UNIT_INFO[from]
  const b = UNIT_INFO[to]
  if (!a || !b || a.kind !== b.kind) return Number.NaN
  return (value * a.factor) / b.factor
}

export function unitsMatch(a: Unit, b: Unit) {
  return UNIT_INFO[a]?.kind === UNIT_INFO[b]?.kind
}

/** Cost of the amount a batch uses. 0 while the row is blank; NaN when the units can't convert. */
export function ingredientCost(i: IngredientCost): number {
  if (!unitsMatch(i.packUnit, i.usedUnit)) return Number.NaN
  const size = convertAmount(num(i.packSize), i.packUnit, i.usedUnit)
  if (!(size > 0)) return 0
  return (num(i.packPrice) / size) * num(i.used)
}

/** Rounds up to the next step, ignoring float noise (2.5000000001 stays 2.50). */
export function roundUpTo(value: number, step: number): number {
  if (!(step > 0) || !Number.isFinite(value)) return value
  return Math.ceil(value / step - 1e-9) * step
}

export function calculatePricing(s: PricingState): PricingResult {
  const lines = s.ingredients.map((i) => {
    const cost = ingredientCost(i)
    return { name: i.name, cost, ok: Number.isFinite(cost) }
  })
  const pieces = num(s.pieces)
  const ingredients = lines.reduce((sum, l) => sum + (l.ok ? l.cost : 0), 0)
  const materials = s.extras.reduce((sum, e) => sum + num(e.cost) * (e.per === 'piece' ? pieces : 1), 0)
  const labor = num(s.hours) * num(s.hourlyRate)
  const batchCost = ingredients + materials + labor
  const costPerPiece = pieces > 0 ? batchCost / pieces : Number.NaN
  const pricePerPiece = roundUpTo(costPerPiece * (1 + num(s.markupPct) / 100), s.roundTo)
  const profitPerPiece = pricePerPiece - costPerPiece
  return {
    lines,
    ingredients,
    materials,
    labor,
    batchCost,
    costPerPiece,
    pricePerPiece,
    pricePerBatch: pricePerPiece * pieces,
    profitPerPiece,
    marginPct: pricePerPiece > 0 ? (profitPerPiece / pricePerPiece) * 100 : Number.NaN,
    unmatchedUnits: lines.flatMap((l, n) => (l.ok ? [] : [l.name.trim() || `Ingredient ${n + 1}`])),
  }
}

let seq = 0
export const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function blankIngredient(name = ''): IngredientCost {
  return { id: newId(), name, packPrice: Number.NaN, packSize: Number.NaN, packUnit: 'g', used: Number.NaN, usedUnit: 'g' }
}

export function blankExtra(): ExtraCost {
  return { id: newId(), name: '', cost: Number.NaN, per: 'piece' }
}

/** What a first-time visitor sees: nothing filled in. */
export function emptyPricing(): PricingState {
  return {
    title: '',
    currency: '$',
    pieces: Number.NaN,
    ingredients: [blankIngredient()],
    extras: [],
    hours: Number.NaN,
    hourlyRate: Number.NaN,
    markupPct: Number.NaN,
    roundTo: 0,
  }
}

/** Two country sourdough loaves, so people can see how the fields fit together. */
export function examplePricing(): PricingState {
  const ing = (name: string, packPrice: number, packSize: number, packUnit: Unit, used: number, usedUnit: Unit): IngredientCost => ({
    id: newId(),
    name,
    packPrice,
    packSize,
    packUnit,
    used,
    usedUnit,
  })
  return {
    title: 'Country sourdough',
    currency: '$',
    pieces: 2,
    ingredients: [
      ing('Bread flour', 5.99, 5, 'lb', 900, 'g'),
      ing('Whole wheat flour', 4.49, 2, 'lb', 100, 'g'),
      ing('Salt', 3.29, 26, 'oz', 20, 'g'),
      ing('Water', 0, 1, 'l', 750, 'ml'),
    ],
    extras: [
      { id: newId(), name: 'Bread bag', cost: 0.35, per: 'piece' },
      { id: newId(), name: 'Oven energy', cost: 0.8, per: 'batch' },
    ],
    hours: 0.75,
    hourlyRate: 20,
    markupPct: 50,
    roundTo: 0.5,
  }
}

// ---- Saving in the browser ----

export const PRICING_STORAGE_KEY = 'pricing:v1'

// JSON has no NaN, so blank fields are saved as null and read back as NaN.
const toNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN)
const toStr = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback)
const toUnit = (v: unknown): Unit => (typeof v === 'string' && v in UNIT_INFO ? (v as Unit) : 'g')

/** Reads saved state back, tolerating missing or odd fields; undefined if it isn't ours. */
export function parsePricing(raw: string | null): PricingState | undefined {
  if (!raw) return undefined
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return undefined
  }
  if (!data || typeof data !== 'object') return undefined
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.ingredients)) return undefined
  const rows = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [])
  return {
    title: toStr(d.title),
    currency: toStr(d.currency, '$').slice(0, 3) || '$',
    pieces: toNum(d.pieces),
    ingredients: rows(d.ingredients).map((i): IngredientCost => ({
      id: newId(),
      name: toStr(i.name),
      packPrice: toNum(i.packPrice),
      packSize: toNum(i.packSize),
      packUnit: toUnit(i.packUnit),
      used: toNum(i.used),
      usedUnit: toUnit(i.usedUnit),
    })),
    extras: rows(d.extras).map((e): ExtraCost => ({ id: newId(), name: toStr(e.name), cost: toNum(e.cost), per: e.per === 'batch' ? 'batch' : 'piece' })),
    hours: toNum(d.hours),
    hourlyRate: toNum(d.hourlyRate),
    markupPct: toNum(d.markupPct),
    roundTo: ROUND_STEPS.includes(d.roundTo as (typeof ROUND_STEPS)[number]) ? (d.roundTo as number) : 0,
  }
}

export function serializePricing(s: PricingState): string {
  // Row ids are for React only; NaN becomes null.
  return JSON.stringify(s, (key, value) => (key === 'id' ? undefined : value))
}

// ---- Exports ----

export const money = (n: number, currency = '$') => (Number.isFinite(n) ? `${currency}${n.toFixed(2)}` : '–')
const plain = (n: number, digits = 2) => (Number.isFinite(n) ? n.toFixed(digits) : '')
const amount = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : '')
const pct = (n: number) => (Number.isFinite(n) ? `${Math.round(n * 10) / 10}%` : '–')

/** A file-name-safe slug: "Country sourdough" → "country-sourdough". */
export function exportFileName(s: PricingState, ext: string, date: Date) {
  const slug = s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'bake'
  return `pricing-${slug}-${isoDate(date)}.${ext}`
}

const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/**
 * One CSV cell. Text that a spreadsheet would run as a formula (starting =, +, -, @) gets a leading
 * apostrophe, so a name typed into the page can't become a formula when the file is opened.
 * Plain numbers such as -0.50 are left alone.
 */
export function csvCell(v: string | number): string {
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  const safe = /^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v) ? `'${v}` : v
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

const csvRow = (cells: (string | number)[]) => cells.map(csvCell).join(',')

type SummaryRow = { label: string; value: number; kind: 'money' | 'pct' }

/** The summary every export shares, in order. */
export function summary(s: PricingState, r: PricingResult): SummaryRow[] {
  return [
    { label: 'Ingredients', value: r.ingredients, kind: 'money' },
    { label: 'Materials and packaging', value: r.materials, kind: 'money' },
    { label: 'Your time', value: r.labor, kind: 'money' },
    { label: 'Batch cost', value: r.batchCost, kind: 'money' },
    { label: 'Cost per piece', value: r.costPerPiece, kind: 'money' },
    { label: 'Markup', value: num(s.markupPct), kind: 'pct' },
    { label: 'Suggested price per piece', value: r.pricePerPiece, kind: 'money' },
    { label: 'Price for the batch', value: r.pricePerBatch, kind: 'money' },
    { label: 'Profit per piece', value: r.profitPerPiece, kind: 'money' },
    { label: 'Margin', value: r.marginPct, kind: 'pct' },
  ]
}

export const formatSummary = (row: SummaryRow, currency: string) => (row.kind === 'pct' ? pct(row.value) : money(row.value, currency))

/** CSV with a BOM so Excel opens € and £ correctly. */
export function pricingToCsv(s: PricingState, r: PricingResult, date = new Date()): string {
  const out: string[] = []
  out.push(csvRow(['Bake pricing', s.title || 'Untitled bake']))
  out.push(csvRow(['Date', isoDate(date)]))
  out.push(csvRow(['Currency', s.currency]))
  out.push(csvRow(['Pieces per batch', num(s.pieces)]))
  out.push('')
  out.push(csvRow(['Ingredient', 'Pack price', 'Pack size', 'Pack unit', 'Used per batch', 'Used unit', 'Cost per batch']))
  s.ingredients.forEach((i, n) => {
    const cost = r.lines[n]?.cost
    out.push(csvRow([i.name, plain(i.packPrice), amount(i.packSize), i.packUnit, amount(i.used), i.usedUnit, Number.isFinite(cost) ? plain(cost) : 'units do not match']))
  })
  if (s.extras.length) {
    out.push('')
    out.push(csvRow(['Material', 'Cost', 'Per', 'Cost per batch']))
    for (const e of s.extras) out.push(csvRow([e.name, plain(e.cost), e.per, plain(num(e.cost) * (e.per === 'piece' ? num(s.pieces) : 1))]))
  }
  out.push('')
  out.push(csvRow(['Time (hours)', amount(s.hours), 'Rate per hour', plain(s.hourlyRate)]))
  out.push('')
  out.push(csvRow(['Summary', `Amount (${s.currency} or %)`]))
  for (const row of summary(s, r)) out.push(csvRow([row.kind === 'pct' ? `${row.label} %` : row.label, plain(row.value, row.kind === 'pct' ? 1 : 2)]))
  return '\uFEFF' + out.join('\r\n') + '\r\n'
}

/** A plain-text summary that reads well in any editor or pasted into a message. */
export function pricingToText(s: PricingState, r: PricingResult, date = new Date()): string {
  const c = s.currency
  const lines: string[] = []
  const title = s.title || 'Untitled bake'
  lines.push(`Bake pricing: ${title}`)
  lines.push(`${isoDate(date)} · ${Number.isFinite(s.pieces) ? s.pieces : '–'} pieces per batch`)
  lines.push('')
  lines.push('Ingredients')
  s.ingredients.forEach((i, n) => {
    const cost = r.lines[n]?.cost
    const used = Number.isFinite(i.used) ? `${amount(i.used)} ${i.usedUnit}` : '–'
    const pack = Number.isFinite(i.packPrice) || Number.isFinite(i.packSize) ? ` (${money(i.packPrice, c)} for ${amount(i.packSize) || '–'} ${i.packUnit})` : ''
    lines.push(`  ${i.name || `Ingredient ${n + 1}`}: ${used}${pack} = ${Number.isFinite(cost) ? money(cost, c) : 'units do not match'}`)
  })
  if (s.extras.length) {
    lines.push('')
    lines.push('Materials and packaging')
    for (const e of s.extras) lines.push(`  ${e.name || 'Item'}: ${money(e.cost, c)} per ${e.per}`)
  }
  if (num(s.hours) > 0) {
    lines.push('')
    lines.push(`Your time: ${amount(s.hours)} h at ${money(num(s.hourlyRate), c)}/h`)
  }
  lines.push('')
  const rows = summary(s, r)
  const width = Math.max(...rows.map((row) => row.label.length))
  for (const row of rows) lines.push(`${(row.label + ':').padEnd(width + 2)}${formatSummary(row, c)}`)
  return lines.join('\n') + '\n'
}

/**
 * The download formats, in button order. Excel or Word can be added here later as more entries
 * (each would bring a library); the PDF is the page's print layout, so it isn't a file builder.
 */
export const FILE_EXPORTS = [
  { id: 'csv', label: 'CSV', ext: 'csv', mime: 'text/csv;charset=utf-8', build: pricingToCsv },
  { id: 'txt', label: 'TXT', ext: 'txt', mime: 'text/plain;charset=utf-8', build: pricingToText },
] as const
