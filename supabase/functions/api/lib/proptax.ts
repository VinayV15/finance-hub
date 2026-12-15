// Property tax: the bills you've had, what next year's will likely be, and what that does to escrow.
//
// How a Texas bill works: the appraisal district sets a market value as of Jan 1. With a homestead, the taxable
// ("assessed") value can rise at most 10% a year, starting the year after the first homestead year. Each taxing
// unit (school district, city, county, ...) takes its own exemption off that value and applies its own rate per
// $100. Bills go out in October and are due January 31.
//
// Everything here is pure (no database), so it can be checked on its own; the route passes in the stored config,
// the home value estimate, and the mortgage escrow figures.
import { round, sum } from './util.ts'

export interface TaxUnit {
  name: string
  rate: number            // $ per $100 of taxable value
  exempt_pct?: number     // percent of the assessed value taken off (Texas counties/cities: up to 20)
  exempt_flat?: number    // dollars taken off after the percent (school homestead, over-65, ...)
}
export interface TaxBill {
  year: number
  market: number          // appraisal district market value, Jan 1 of that year
  assessed: number        // value after the homestead cap
  total: number           // base tax on the bill
  paid_on?: string | null
  units?: { name: string; taxable: number; amount: number }[]
}
export interface PropTaxConfig {
  account?: string
  address?: string
  county?: string
  paid_by: 'escrow' | 'self'
  due?: string            // 'MM-DD' the bill is due, e.g. '01-31' (of the year after the tax year)
  homestead_since?: number | null // first tax year with a homestead exemption
  cap_pct?: number        // homestead cap, % a year (Texas: 10)
  rate_change_pct?: number // assumed change in combined rates per year (0 = this year's rates)
  units: TaxUnit[]
  bills: TaxBill[]
}

export function taxFor(units: TaxUnit[], assessed: number) {
  const rows = units.map((u) => {
    const taxable = Math.max(0, assessed * (1 - (u.exempt_pct || 0) / 100) - (u.exempt_flat || 0))
    return { name: u.name, rate: u.rate, taxable: round(taxable, 2), amount: round(taxable * u.rate / 100, 2) }
  })
  return { units: rows, total: round(sum(rows.map((r) => r.amount)), 2) }
}

/** Assessed value for a year: market, held to the homestead cap once it applies. */
function capped(cfg: PropTaxConfig, year: number, market: number, prevAssessed: number | null) {
  const capOn = cfg.homestead_since != null && year > cfg.homestead_since && prevAssessed != null
  const cap = capOn ? prevAssessed! * (1 + (cfg.cap_pct ?? 10) / 100) : Infinity
  return { assessed: Math.min(market, cap), capped: market > cap }
}

const effRate = (units: TaxUnit[], assessed: number) => (assessed ? taxFor(units, assessed).total / assessed : 0)

/**
 * Bills for the next few years under three market paths, starting from the latest bill.
 *  low:  market value stays flat (the appraisal district holds the value)
 *  base: market follows the home value estimate now, then the area's long-run growth
 *  high: market rises fast enough that the homestead cap is what limits the bill
 */
export function project(cfg: PropTaxConfig, homeValueNow: number | null, growth: { base: number; low: number; high: number }, years = 5) {
  const last = [...cfg.bills].sort((a, b) => a.year - b.year).pop()
  if (!last || !cfg.units.length) return null
  const paths = {
    low: (_y: number, prev: number) => prev * (1 + growth.low / 100),
    base: (y: number, prev: number) => (y === last.year + 1 && homeValueNow ? homeValueNow : prev * (1 + growth.base / 100)),
    high: (_y: number, prev: number) => prev * (1 + growth.high / 100),
  }
  const out: Record<string, any[]> = {}
  for (const [name, next] of Object.entries(paths)) {
    let market = last.market, assessed = last.assessed
    const rows = []
    for (let y = last.year + 1; y <= last.year + years; y++) {
      market = next(y, market)
      const c = capped(cfg, y, market, assessed)
      assessed = c.assessed
      const rateScale = (1 + (cfg.rate_change_pct || 0) / 100) ** (y - last.year)
      const units = cfg.units.map((u) => ({ ...u, rate: u.rate * rateScale }))
      const t = taxFor(units, assessed)
      rows.push({ year: y, market: round(market, -2), assessed: round(assessed, -2), capped: c.capped, total: round(t.total, 0), monthly: round(t.total / 12, 2) })
    }
    out[name] = rows
  }
  return out
}

export interface EscrowInputs {
  monthly: number                     // the whole escrow part of the payment (tax + insurance + PMI)
  taxes_monthly: number | null
  insurance_monthly?: number | null
  pmi_monthly?: number | null
  balance?: number | null             // escrow account balance from the servicer
  balance_date?: string | null
  insurance_annual?: number | null    // premium the servicer pays each year (default: insurance_monthly x 12)
  insurance_next_due?: string | null  // next date the servicer pays it
}

const addMonth1 = (iso: string) => { const [y, m] = iso.split('-').map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01` }

/**
 * The yearly escrow review, the way servicers do it (RESPA): after this year's tax is paid, the account must cover
 * the next 12 months of tax + insurance and never drop below a cushion of 2 months (1/6 of a year's bills).
 * Deposits are the tax + insurance part of each monthly payment (PMI goes in and straight back out).
 */
export function escrowReview(e: EscrowInputs, taxBill: { amount: number; due: string; paid_on?: string | null }, nextTax: number) {
  if (e.balance == null || !e.balance_date || e.taxes_monthly == null) return null
  const insMonthly = e.insurance_monthly || 0
  const insAnnual = e.insurance_annual || round(insMonthly * 12, 2)
  const deposit = e.taxes_monthly + insMonthly
  const steps: { date: string; label: string; amount: number; balance: number }[] = []
  let bal = e.balance
  const add = (date: string, label: string, amount: number) => { bal = round(bal + amount, 2); steps.push({ date, label, amount: round(amount, 2), balance: bal }) }
  // Walk from the balance date through the bill's due date: monthly deposits on the 1st, the insurance premium if it
  // comes due first, then the tax bill. If the tax was paid on or before the balance date, the balance already
  // reflects it; if paid after, it comes out on the day it was paid.
  const paidBefore = !!taxBill.paid_on && taxBill.paid_on <= e.balance_date
  const events: [string, string, number][] = []
  for (let d = addMonth1(e.balance_date); d <= taxBill.due; d = addMonth1(d)) events.push([d, 'Escrow deposit', deposit])
  if (e.insurance_next_due && e.insurance_next_due > e.balance_date && e.insurance_next_due <= taxBill.due) events.push([e.insurance_next_due, 'Homeowners insurance', -insAnnual])
  if (!paidBefore) events.push([taxBill.paid_on || taxBill.due, 'Property tax', -taxBill.amount])
  events.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  for (const [d, l, a] of events) add(d, l, a)
  const afterTax = bal
  const yearBills = nextTax + insAnnual
  const cushion = round(yearBills / 6, 2)
  const shortage = round(Math.max(0, cushion - afterTax), 2)
  const surplus = round(Math.max(0, afterTax - cushion), 2)
  const base = round(yearBills / 12, 2)
  const pmi = e.pmi_monthly || 0
  const newMonthly = round(base + pmi + shortage / 12, 2)
  return {
    balance: e.balance, balance_date: e.balance_date, steps, after_tax: afterTax,
    tax_paid_on: taxBill.paid_on || null, tax_in_balance: paidBefore, // true: the opening balance is already after the tax
    insurance_annual: insAnnual, insurance_next_due: e.insurance_next_due ?? null,
    next_year_bills: round(yearBills, 2), cushion, shortage, surplus,
    refund: surplus >= 50 ? surplus : 0, // RESPA: a surplus of $50 or more comes back as a check
    new_escrow_monthly: newMonthly, change_monthly: round(newMonthly - e.monthly, 2),
    shortage_monthly: round(shortage / 12, 2),
  }
}

/** Everything the page needs. `escrow` is the mortgage's monthly escrow and the part of it set aside for taxes. */
export function summary(cfg: PropTaxConfig | null, opts: {
  homeValueNow: number | null
  growth: { base: number; low: number; high: number }
  escrow?: EscrowInputs | null
}) {
  if (!cfg) return { config: null }
  const bills = [...cfg.bills].sort((a, b) => a.year - b.year)
  const last = bills[bills.length - 1] || null
  const current = last ? taxFor(cfg.units, last.assessed) : null
  const proj = project(cfg, opts.homeValueNow, opts.growth)
  const next = proj ? { low: proj.low[0], base: proj.base[0], high: proj.high[0] } : null

  let escrow: any = null
  const e = opts.escrow
  if (cfg.paid_by === 'escrow' && e && e.taxes_monthly != null && last) {
    const collected = round(e.taxes_monthly * 12, 2)
    const nextBase = next ? next.base.total : last.total
    const newTaxesMonthly = round(nextBase / 12, 2)
    escrow = {
      taxes_monthly: e.taxes_monthly,
      collected_per_year: collected,
      last_bill: last.total,
      // What the last bill leaves the escrow account short (+) or over (-) for a year of collections.
      shortfall: round(last.total - collected, 2),
      // Servicers spread a shortage over the next 12 payments, on top of the new monthly amount.
      next_taxes_monthly: newTaxesMonthly,
      next_escrow_monthly: round(e.monthly - e.taxes_monthly + newTaxesMonthly, 2),
      change_monthly: round(newTaxesMonthly - e.taxes_monthly, 2),
      shortage_spread_monthly: round(Math.max(0, last.total - collected) / 12, 2),
    }
  }

  const dueMd = cfg.due || '01-31'
  const review = cfg.paid_by === 'escrow' && e && last
    ? escrowReview(e, { amount: last.total, due: `${last.year + 1}-${dueMd}`, paid_on: last.paid_on }, next ? next.base.total : last.total)
    : null
  return {
    review,
    config: cfg,
    bills,
    latest: last ? {
      ...last,
      units: last.units?.length ? last.units : current!.units,
      effective_rate: round(effRate(cfg.units, last.assessed) * 100, 3),
      effective_rate_market: last.market ? round(last.total / last.market * 100, 3) : null,
      monthly: round(last.total / 12, 2),
      due: `${last.year + 1}-${dueMd}`,
    } : null,
    combined_rate: round(sum(cfg.units.map((u) => u.rate)), 6),
    next,
    projection: proj,
    escrow,
    assumptions: {
      home_value_now: opts.homeValueNow,
      growth: opts.growth,
      cap_pct: cfg.cap_pct ?? 10,
      rate_change_pct: cfg.rate_change_pct || 0,
    },
  }
}

/** Checks a config sent from the page; throws a message the user can act on. */
export function clean(b: any): PropTaxConfig {
  const n = (v: any, what: string) => { const x = Number(String(v ?? '').replace(/[$,%\s]/g, '')); if (!Number.isFinite(x)) throw new Error(`${what} must be a number.`); return x }
  if (!Array.isArray(b?.units) || !b.units.length) throw new Error('Add at least one taxing unit.')
  const units: TaxUnit[] = b.units.map((u: any) => {
    if (!String(u.name || '').trim()) throw new Error('Every taxing unit needs a name.')
    const rate = n(u.rate, `${u.name} rate`)
    if (rate <= 0 || rate > 5) throw new Error(`${u.name}: enter the rate per $100 of value, e.g. 0.579948.`)
    return { name: String(u.name).trim(), rate, exempt_pct: u.exempt_pct ? n(u.exempt_pct, `${u.name} exemption %`) : 0, exempt_flat: u.exempt_flat ? n(u.exempt_flat, `${u.name} exemption`) : 0 }
  })
  const bills: TaxBill[] = (b.bills || []).map((x: any) => {
    const year = Math.trunc(n(x.year, 'Tax year'))
    if (year < 1990 || year > 2100) throw new Error('Tax year looks wrong.')
    const market = n(x.market, `${year} market value`), assessed = x.assessed ? n(x.assessed, `${year} assessed value`) : market
    return { year, market, assessed, total: n(x.total, `${year} bill total`), paid_on: x.paid_on || null, units: Array.isArray(x.units) ? x.units : undefined }
  })
  const years = bills.map((x) => x.year)
  if (new Set(years).size !== years.length) throw new Error('Each tax year can only be entered once.')
  return {
    account: String(b.account || '').trim() || undefined,
    address: String(b.address || '').trim() || undefined,
    county: String(b.county || '').trim() || undefined,
    paid_by: b.paid_by === 'self' ? 'self' : 'escrow',
    due: /^\d{2}-\d{2}$/.test(b.due || '') ? b.due : '01-31',
    homestead_since: b.homestead_since ? Math.trunc(n(b.homestead_since, 'Homestead year')) : null,
    cap_pct: b.cap_pct != null && b.cap_pct !== '' ? n(b.cap_pct, 'Homestead cap') : 10,
    rate_change_pct: b.rate_change_pct ? n(b.rate_change_pct, 'Rate change') : 0,
    units,
    bills,
  }
}
