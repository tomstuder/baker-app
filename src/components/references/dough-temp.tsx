import { useState } from 'react'
import { Thermometer } from 'lucide-react'
import { Chip } from '@/components/filter-chip'
import { NumberInput } from '@/components/number-input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { convertTemp, convertTempDelta, ddtTerms, FRICTION_F, waterFlag, waterTemp, type MixMethod, type TempUnit } from '@/lib/ddt'

const round = (n: number, step = 1) => Math.round(n / step) * step
const fmt = (n: number) => (Number.isFinite(n) ? String(Math.round(n)) : '–')
/** Keeps one decimal (25.5°C) so the worked formula adds up. */
const fmt1 = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 10) / 10) : '–')

// Quick-reference chart: kitchen temperatures down the side, target dough temperatures across.
const CHART: Record<TempUnit, { kitchen: number[]; ddt: number[] }> = {
  F: { kitchen: [64, 66, 68, 70, 72, 74, 76, 78, 80], ddt: [75, 76, 78, 80] },
  C: { kitchen: [18, 19, 20, 21, 22, 23, 24, 25, 26, 27], ddt: [24, 25, 26, 27] },
}

const MIX_LABELS: Record<MixMethod, string> = { hand: 'By hand', mixer: 'Stand mixer' }

/** "92°F · 33°C", with the unit you're working in first. */
function both(v: number, unit: TempUnit) {
  const other: TempUnit = unit === 'F' ? 'C' : 'F'
  return `${fmt(v)}°${unit} · ${fmt(convertTemp(v, unit, other))}°${other}`
}

export function DoughTempCard() {
  const [unit, setUnit] = useState<TempUnit>('F')
  const [ddt, setDdt] = useState(78)
  const [room, setRoom] = useState(72)
  const [flour, setFlour] = useState(72)
  const [preferment, setPreferment] = useState(72)
  const [sourdough, setSourdough] = useState(true)
  const [friction, setFriction] = useState<number>(FRICTION_F.hand)

  const presetFriction = (m: MixMethod) => round(convertTempDelta(FRICTION_F[m], 'F', unit))
  const switchUnit = (to: TempUnit) => {
    if (to === unit) return
    const step = to === 'C' ? 0.5 : 1
    const t = (v: number) => (Number.isFinite(v) ? round(convertTemp(v, unit, to), step) : v)
    setDdt(t(ddt))
    setRoom(t(room))
    setFlour(t(flour))
    setPreferment(t(preferment))
    const preset = (Object.keys(FRICTION_F) as MixMethod[]).find((m) => friction === presetFriction(m))
    setFriction(preset ? round(convertTempDelta(FRICTION_F[preset], 'F', to)) : Number.isFinite(friction) ? round(convertTempDelta(friction, unit, to), step) : friction)
    setUnit(to)
  }

  const input = { ddt, room, flour, preferment: sourdough ? preferment : undefined, friction }
  const water = waterTemp(input)
  const terms = ddtTerms(input)
  const flag = Number.isFinite(water) ? waterFlag(water, unit) : undefined
  const chart = CHART[unit]

  return (
    <Card className="md:col-span-2">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Thermometer className="size-4 text-primary" />
          Desired dough temperature
        </CardTitle>
        <CardDescription>The water temperature that brings your dough to its target after mixing.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Dough">
            <Chip active={sourdough} onClick={() => setSourdough(true)}>
              Levain or preferment
            </Chip>
            <Chip active={!sourdough} onClick={() => setSourdough(false)}>
              Straight dough
            </Chip>
            <span className="ml-auto flex gap-2" role="group" aria-label="Units">
              {(['F', 'C'] as const).map((u) => (
                <Chip key={u} active={unit === u} onClick={() => switchUnit(u)}>
                  °{u}
                </Chip>
              ))}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <TempField id="ddt-target" label="Target dough" value={ddt} onChange={setDdt} unit={unit} />
            <TempField id="ddt-room" label="Room" value={room} onChange={setRoom} unit={unit} />
            <TempField id="ddt-flour" label="Flour" value={flour} onChange={setFlour} unit={unit} />
            {sourdough && <TempField id="ddt-preferment" label="Levain" value={preferment} onChange={setPreferment} unit={unit} />}
            <TempField id="ddt-friction" label="Friction" value={friction} onChange={setFriction} unit={unit} />
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Mixing">
            {(Object.keys(FRICTION_F) as MixMethod[]).map((m) => (
              <Chip key={m} active={friction === presetFriction(m)} onClick={() => setFriction(presetFriction(m))}>
                {MIX_LABELS[m]} <span className="text-muted-foreground">{presetFriction(m)}°</span>
              </Chip>
            ))}
          </div>

          <div className="rounded-lg bg-muted/60 px-3 py-2">
            <p className="text-xs text-muted-foreground">Water temperature</p>
            <p className="text-lg font-semibold tabular-nums">≈ {both(water, unit)}</p>
            <p className="mt-1 font-mono text-xs text-muted-foreground tabular-nums">
              {fmt1(ddt)} × {terms.length} − ({terms.map(fmt1).join(' + ')}) = {fmt1(water)}°{unit}
            </p>
          </div>
          {flag === 'hot' && <p className="text-xs text-primary">That's hot enough to stress the levain or yeast. Mix the water into the flour first, then add them.</p>}
          {flag === 'cold' && <p className="text-xs text-primary">That's colder than tap water gets. Use ice water, chill the flour, or mix for less time.</p>}

          <div className="space-y-1.5 text-xs text-muted-foreground">
            <p>
              <span className="font-semibold text-foreground">Formula:</span> water = target × {sourdough ? 4 : 3} − (room + flour{sourdough ? ' + levain' : ''} + friction). The
              multiplier is the number of temperatures: 4 with a levain or preferment, 3 without.
            </p>
            <p>
              <span className="font-semibold text-foreground">Friction</span> is the heat mixing adds. Hand mixing and folds add a few degrees and a stand mixer about{' '}
              {presetFriction('mixer')}°{unit}, but every mixer differs: take the dough's temperature after mixing and adjust next time.
            </p>
          </div>
        </div>

        <div className="min-w-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="mb-2 text-left text-xs text-muted-foreground">
                Water temperature when the room, flour{sourdough ? ' and levain are' : ' are'} all at kitchen temperature, with friction of {fmt(friction)}°{unit}
              </caption>
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th scope="col" className="py-1.5 pr-2 text-left font-normal">
                    Kitchen
                  </th>
                  {chart.ddt.map((d) => (
                    <th key={d} scope="col" className={cn('px-1 py-1.5 text-right font-normal', d === ddt && 'text-primary')}>
                      Dough {d}°
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {chart.kitchen.map((k) => (
                  <tr key={k} className={cn('border-b last:border-0', k === room && 'bg-muted/60')}>
                    <th scope="row" className="py-1.5 pr-2 text-left font-medium">
                      {k}°{unit}
                    </th>
                    {chart.ddt.map((d) => {
                      const w = waterTemp({ ddt: d, room: k, flour: k, preferment: sourdough ? k : undefined, friction })
                      const f = waterFlag(w, unit)
                      return (
                        <td key={d} className={cn('px-1 py-1.5 text-right font-mono', d === ddt && 'bg-primary/10', f && 'text-primary')}>
                          {fmt(w)}°{f === 'hot' ? '*' : f === 'cold' ? '†' : ''}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            * Above {unit === 'F' ? '105°F' : '41°C'}: mix the water into the flour before adding the levain or yeast. † Below {unit === 'F' ? '40°F' : '4°C'}: use ice water.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

function TempField({ id, label, value, onChange, unit }: { id: string; label: string; value: number; onChange: (v: number) => void; unit: TempUnit }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <NumberInput id={id} value={value} onChange={onChange} suffix={`°${unit}`} className="w-full" />
    </div>
  )
}
