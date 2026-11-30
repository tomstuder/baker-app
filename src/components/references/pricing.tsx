import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Clock, Download, Package, Plus, Printer, RotateCcw, Sparkles, Tag, Wheat, X } from 'lucide-react'
import { Chip } from '@/components/filter-chip'
import { NumberInput } from '@/components/number-input'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  blankExtra,
  blankIngredient,
  calculatePricing,
  CURRENCIES,
  emptyPricing,
  examplePricing,
  exportFileName,
  FILE_EXPORTS,
  formatSummary,
  MARKUP_PRESETS,
  money,
  parsePricing,
  PRICING_STORAGE_KEY,
  ROUND_STEPS,
  serializePricing,
  summary,
  unitsMatch,
  UNITS,
  type ExtraCost,
  type IngredientCost,
  type PricingResult,
  type PricingState,
  type Unit,
} from '@/lib/pricing'
import { cn } from '@/lib/utils'

/** Each person's costs live only in their own browser, so a new visitor starts blank. */
function load(): PricingState {
  try {
    return parsePricing(localStorage.getItem(PRICING_STORAGE_KEY)) ?? emptyPricing()
  } catch {
    return emptyPricing()
  }
}

function downloadText(name: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Prints only the summary sheet (see `.pricing-print` in index.css); "Save as PDF" is in the print dialog. */
function printSheet() {
  const cls = 'print-pricing'
  document.body.classList.add(cls)
  const done = () => {
    document.body.classList.remove(cls)
    window.removeEventListener('afterprint', done)
  }
  window.addEventListener('afterprint', done)
  window.print()
  // Browsers that don't fire afterprint (or return before printing) still get the page back.
  setTimeout(done, 1000)
}

export function PricingCalculator() {
  const [s, setS] = useState<PricingState>(load)
  const r = useMemo(() => calculatePricing(s), [s])

  useEffect(() => {
    try {
      localStorage.setItem(PRICING_STORAGE_KEY, serializePricing(s))
    } catch {
      /* private window or storage full: the page still works, it just won't remember */
    }
  }, [s])

  const set = <K extends keyof PricingState>(key: K, value: PricingState[K]) => setS((prev) => ({ ...prev, [key]: value }))
  const setIngredient = (id: string, patch: Partial<IngredientCost>) =>
    setS((prev) => ({ ...prev, ingredients: prev.ingredients.map((i) => (i.id === id ? { ...i, ...patch } : i)) }))
  const setExtra = (id: string, patch: Partial<ExtraCost>) => setS((prev) => ({ ...prev, extras: prev.extras.map((e) => (e.id === id ? { ...e, ...patch } : e)) }))
  const c = s.currency

  const clear = () => {
    if (window.confirm('Clear every cost on this page? This only affects this browser.')) setS(emptyPricing())
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
      <div className="min-w-0 space-y-6">
        <Section icon={<Wheat className="size-4 text-primary" />} title="Ingredients" description="What you paid for each pack, and how much one batch uses.">
          <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pr-title">What are you pricing?</Label>
              <Input id="pr-title" value={s.title} onChange={(e) => set('title', e.target.value)} placeholder="Country sourdough" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pr-pieces">Pieces per batch</Label>
              <NumberInput id="pr-pieces" value={s.pieces} onChange={(v) => set('pieces', v)} step={1} className="w-full" />
            </div>
          </div>

          <ul className="space-y-3">
            {s.ingredients.map((i, n) => (
              <IngredientRow
                key={i.id}
                item={i}
                index={n}
                cost={r.lines[n]?.cost ?? 0}
                currency={c}
                onChange={(patch) => setIngredient(i.id, patch)}
                onRemove={s.ingredients.length > 1 ? () => set('ingredients', s.ingredients.filter((x) => x.id !== i.id)) : undefined}
              />
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" size="sm" onClick={() => set('ingredients', [...s.ingredients, blankIngredient()])}>
              <Plus />
              Add ingredient
            </Button>
            <p className="text-sm">
              <span className="text-muted-foreground">Ingredients per batch </span>
              <span className="font-mono font-medium">{money(r.ingredients, c)}</span>
            </p>
          </div>
          {r.unmatchedUnits.length > 0 && (
            <p className="text-xs text-primary">
              {r.unmatchedUnits.join(', ')}: the pack and the amount used need the same kind of unit (weight, volume or each), so {r.unmatchedUnits.length > 1 ? "they're" : "it's"} left out of the total.
            </p>
          )}
        </Section>

        <Section icon={<Package className="size-4 text-primary" />} title="Materials and time" description="Packaging, labels, oven energy, and what your time is worth. All optional.">
          {s.extras.length > 0 && (
            <ul className="space-y-3">
              {s.extras.map((e, n) => (
                <ExtraRow key={e.id} item={e} index={n} currency={c} onChange={(patch) => setExtra(e.id, patch)} onRemove={() => set('extras', s.extras.filter((x) => x.id !== e.id))} />
              ))}
            </ul>
          )}
          <Button variant="outline" size="sm" onClick={() => set('extras', [...s.extras, blankExtra()])}>
            <Plus />
            Add material
          </Button>

          <div className="grid grid-cols-2 gap-3 border-t pt-4 sm:max-w-sm">
            <div className="space-y-1.5">
              <Label htmlFor="pr-hours" className="flex items-center gap-1.5">
                <Clock className="size-3.5 text-muted-foreground" />
                Hands-on time
              </Label>
              <NumberInput id="pr-hours" value={s.hours} onChange={(v) => set('hours', v)} suffix="h" className="w-full" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pr-rate">Rate per hour</Label>
              <NumberInput id="pr-rate" value={s.hourlyRate} onChange={(v) => set('hourlyRate', v)} prefix={c} className="w-full" />
            </div>
          </div>
        </Section>
      </div>

      <div className="min-w-0 lg:sticky lg:top-20">
        <Section icon={<Tag className="size-4 text-primary" />} title="Price">
          <div className="space-y-1.5">
            <Label htmlFor="pr-markup">Markup on cost</Label>
            <div className="flex flex-wrap items-center gap-2">
              <NumberInput id="pr-markup" value={s.markupPct} onChange={(v) => set('markupPct', v)} suffix="%" className="w-24" />
              {MARKUP_PRESETS.map((p) => (
                <Chip key={p} active={s.markupPct === p} onClick={() => set('markupPct', p)}>
                  {p}%
                </Chip>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Round the price up to">
              <span className="text-xs text-muted-foreground">Round up to</span>
              {ROUND_STEPS.map((step) => (
                <Chip key={step} active={s.roundTo === step} onClick={() => set('roundTo', step)}>
                  {step ? money(step, c).replace(/\.00$/, '') : 'Exact'}
                </Chip>
              ))}
            </div>
            <div className="flex gap-2" role="group" aria-label="Currency">
              {CURRENCIES.map((cur) => (
                <Chip key={cur} active={c === cur} onClick={() => set('currency', cur)}>
                  {cur}
                </Chip>
              ))}
            </div>
          </div>

          <div className="rounded-lg bg-muted/60 px-3 py-3">
            <p className="text-xs text-muted-foreground">Suggested price per piece</p>
            <p className="font-heading text-3xl font-semibold tabular-nums">{money(r.pricePerPiece, c)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {Number.isFinite(r.costPerPiece)
                ? `Costs ${money(r.costPerPiece, c)} to make, so you keep ${money(r.profitPerPiece, c)}${Number.isFinite(r.marginPct) ? ` (${Math.round(r.marginPct)}% of the price)` : ''}.`
                : 'Fill in the pieces per batch to see a price per piece.'}
            </p>
          </div>

          <Breakdown s={s} r={r} />

          <div className="space-y-2 border-t pt-4">
            <p className="text-xs text-muted-foreground">Save a copy</p>
            <div className="flex flex-wrap gap-2">
              {FILE_EXPORTS.map((f) => (
                <Button key={f.id} variant="outline" size="sm" onClick={() => downloadText(exportFileName(s, f.ext, new Date()), f.build(s, r, new Date()), f.mime)}>
                  <Download />
                  {f.label}
                </Button>
              ))}
              <Button variant="outline" size="sm" onClick={printSheet}>
                <Printer />
                PDF
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">CSV opens in Excel or Sheets. PDF opens your print dialog: choose “Save as PDF”.</p>
          </div>

          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button variant="ghost" size="sm" onClick={() => setS(examplePricing())}>
              <Sparkles />
              Try an example
            </Button>
            <Button variant="ghost" size="sm" onClick={clear}>
              <RotateCcw />
              Clear
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Your costs are saved in this browser only. Nobody else sees them.</p>
        </Section>
      </div>

      {createPortal(<PrintSheet s={s} r={r} />, document.body)}
    </div>
  )
}

function Section({ icon, title, description, children }: { icon: ReactNode; title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {icon}
          {title}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  )
}

function UnitSelect({ id, value, onChange, label }: { id: string; value: Unit; onChange: (u: Unit) => void; label: string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Unit)}>
      <SelectTrigger id={id} aria-label={label} className="w-[4.5rem] shrink-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {UNITS.map((u) => (
          <SelectItem key={u} value={u}>
            {u}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function IngredientRow({
  item: i,
  index: n,
  cost,
  currency,
  onChange,
  onRemove,
}: {
  item: IngredientCost
  index: number
  cost: number
  currency: string
  onChange: (patch: Partial<IngredientCost>) => void
  onRemove?: () => void
}) {
  const id = `pr-ing-${i.id}`
  const mismatch = !unitsMatch(i.packUnit, i.usedUnit)
  return (
    <li className="space-y-3 rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <Input value={i.name} onChange={(e) => onChange({ name: e.target.value })} placeholder={`Ingredient ${n + 1}, e.g. bread flour`} aria-label={`Ingredient ${n + 1} name`} />
        {onRemove && (
          <Button variant="ghost" size="icon-sm" onClick={onRemove} aria-label={`Remove ${i.name || `ingredient ${n + 1}`}`}>
            <X />
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_auto]">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-price`}>Pack price</Label>
          <NumberInput id={`${id}-price`} value={i.packPrice} onChange={(v) => onChange({ packPrice: v })} prefix={currency} className="w-full" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-size`}>Pack size</Label>
          <div className="flex gap-1.5">
            <NumberInput id={`${id}-size`} value={i.packSize} onChange={(v) => onChange({ packSize: v })} className="min-w-0 flex-1" />
            <UnitSelect id={`${id}-size-unit`} value={i.packUnit} onChange={(u) => onChange({ packUnit: u })} label="Pack unit" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-used`}>Used per batch</Label>
          <div className="flex gap-1.5">
            <NumberInput id={`${id}-used`} value={i.used} onChange={(v) => onChange({ used: v })} className="min-w-0 flex-1" />
            <UnitSelect id={`${id}-used-unit`} value={i.usedUnit} onChange={(u) => onChange({ usedUnit: u })} label="Unit used" />
          </div>
        </div>
        <div className="space-y-1.5 sm:text-right">
          <p className="text-sm leading-none font-medium">Cost</p>
          <p className={cn('flex h-8 items-center font-mono text-sm sm:justify-end', mismatch && 'text-primary')}>{mismatch ? 'Units differ' : money(cost, currency)}</p>
        </div>
      </div>
    </li>
  )
}

function ExtraRow({ item: e, index: n, currency, onChange, onRemove }: { item: ExtraCost; index: number; currency: string; onChange: (patch: Partial<ExtraCost>) => void; onRemove: () => void }) {
  const id = `pr-extra-${e.id}`
  return (
    <li className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
      <div className="min-w-0 flex-[1_1_10rem] space-y-1.5">
        <Label htmlFor={`${id}-name`}>Item</Label>
        <Input id={`${id}-name`} value={e.name} onChange={(ev) => onChange({ name: ev.target.value })} placeholder={n === 0 ? 'Bread bag' : 'Label'} />
      </div>
      <div className="w-24 space-y-1.5">
        <Label htmlFor={`${id}-cost`}>Cost</Label>
        <NumberInput id={`${id}-cost`} value={e.cost} onChange={(v) => onChange({ cost: v })} prefix={currency} className="w-full" />
      </div>
      <div className="flex items-center gap-2">
        <div className="flex gap-1.5" role="group" aria-label="Charged">
          <Chip active={e.per === 'piece'} onClick={() => onChange({ per: 'piece' })}>
            per piece
          </Chip>
          <Chip active={e.per === 'batch'} onClick={() => onChange({ per: 'batch' })}>
            per batch
          </Chip>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onRemove} aria-label={`Remove ${e.name || `material ${n + 1}`}`}>
          <X />
        </Button>
      </div>
    </li>
  )
}

function Breakdown({ s, r }: { s: PricingState; r: PricingResult }) {
  const rows = summary(s, r).filter((row) => row.label !== 'Suggested price per piece' && row.label !== 'Markup')
  return (
    <dl className="divide-y text-sm">
      {rows.map((row) => (
        <div key={row.label} className={cn('flex justify-between gap-4 py-1.5', row.label === 'Batch cost' && 'font-semibold')}>
          <dt className={row.label === 'Batch cost' ? undefined : 'text-muted-foreground'}>{row.label}</dt>
          <dd className="font-mono tabular-nums">{formatSummary(row, s.currency)}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Hidden on screen; when you press PDF it's the only thing printed, in plain black on white. */
function PrintSheet({ s, r }: { s: PricingState; r: PricingResult }) {
  const c = s.currency
  // Read once when the tab opens (not on every render); a printout shows the day it was made.
  const [today] = useState(() => new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }))
  return (
    <div className="pricing-print" aria-hidden>
      <h1>{s.title || 'Bake pricing'}</h1>
      <p className="meta">
        {today}
        {Number.isFinite(s.pieces) ? ` · ${s.pieces} pieces per batch` : ''}
      </p>
      <p className="price">
        {money(r.pricePerPiece, c)} <span>suggested price per piece</span>
      </p>
      <h2>Ingredients</h2>
      <table>
        <thead>
          <tr>
            <th>Ingredient</th>
            <th>Pack</th>
            <th>Used</th>
            <th>Cost</th>
          </tr>
        </thead>
        <tbody>
          {s.ingredients.map((i, n) => (
            <tr key={i.id}>
              <td>{i.name || `Ingredient ${n + 1}`}</td>
              <td>{Number.isFinite(i.packPrice) ? `${money(i.packPrice, c)} / ${Number.isFinite(i.packSize) ? i.packSize : '–'} ${i.packUnit}` : '–'}</td>
              <td>{Number.isFinite(i.used) ? `${i.used} ${i.usedUnit}` : '–'}</td>
              <td>{r.lines[n]?.ok ? money(r.lines[n].cost, c) : 'units differ'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {s.extras.length > 0 && (
        <>
          <h2>Materials and packaging</h2>
          <table>
            <tbody>
              {s.extras.map((e, n) => (
                <tr key={e.id}>
                  <td>{e.name || `Item ${n + 1}`}</td>
                  <td>
                    {money(e.cost, c)} per {e.per}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <h2>Summary</h2>
      <table>
        <tbody>
          {summary(s, r).map((row) => (
            <tr key={row.label}>
              <td>{row.label}</td>
              <td>{formatSummary(row, c)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="foot">kitchen.tomstuder.com</p>
    </div>
  )
}
