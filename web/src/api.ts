import { accessToken, API_BASE, cloud } from './cloud'

// Thin wrapper around the Flask API. Every call sends the session cookie; a 401 bounces to the PIN screen.

export type Flow = 'spend' | 'income' | 'refund' | 'transfer' | 'growth' | 'ignore'

export interface Account {
  account_id: string
  item_id: string | null
  source: 'plaid' | 'venmo' | 'manual'
  institution: string | null
  name: string
  mask: string | null
  type: 'depository' | 'investment' | 'credit' | 'loan' | 'other'
  subtype: string | null
  balance: number | null
  updated_at: string
  liab_kind: string | null
  apr: number | null
  min_payment: number | null
  next_due: string | null
  item_status: string | null
}

export interface Item {
  item_id: string
  institution: string | null
  status: string
  error: string | null
  last_synced: string | null
}

export interface Holding {
  account_id: string
  ticker: string | null
  name: string | null
  quantity: number
  value: number | null
  cost_basis: number | null
}

export interface Totals {
  income: number
  spend: number
  spend_gross: number
  refunds: number
  saved: number
  savings_rate: number | null
  invested: number
  growth: number
  paychecks: number
  retirement?: number
  invested_roth?: number
  invested_other?: number
  extra_principal?: number
  months?: number
}

export interface InvestAccount {
  account_id: string; institution: string; name: string; kind: 'roth' | '401k' | 'roth401k' | 'ira' | 'hsa' | 'brokerage'
  value: number; cost_basis: number | null; put_in: number; dividends: number; fees: number
  gain_all_time: number | null; gain_all_time_pct: number | null; gain_range: number | null
}
export interface Investments {
  accounts: InvestAccount[]
  retirement_estimate: { value: number; put_in: number } | null
  total: { value: number; put_in: number; put_in_payroll?: number; put_in_cash?: number; dividends: number; fees: number; gain_all_time: number; cost_basis: number; gain_range: number | null }
  tracking_since: string | null
}

export interface Summary {
  net_worth: number
  assets: number
  debts: number
  home: { home_value: number; mortgage: number; equity: number; mortgage_linked: boolean } | null
  this_month: Totals
  review_count: number
  accounts: Account[]
  holdings: Holding[]
  items: Item[]
  last_sync: string | null
  env: string
}

export interface Txn {
  txn_id: string
  date: string
  name: string
  amount: number // positive = money out
  pending: number
  account_id: string
  institution: string | null
  account_name: string | null
  flow: Flow
  kind: string
  category: string
  review: number
  reason: string
  pair_id: string | null
  note: string | null
  extra_principal: number
}
export interface TxnTotals { n: number; money_out: number; money_in: number; net_spend: number; extra_principal: number; invested: number }

export interface CategoryRow { category: string; amount: number; n: number }
export interface AccountFlow extends Totals {
  account_id: string; institution: string; name: string; type: string
  transfers_in: number; transfers_out: number; net_change: number; balance: number | null; n: number
}
export interface Coverage { account_id: string; institution: string; name: string; source?: string; first: string | null; last: string | null; n: number; opened?: string | null; opened_marked?: boolean }
export interface Rule { id: number; pattern: string; account_id: string | null; direction: string | null; set_flow: string | null; set_category: string | null }

export interface Employer {
  employer: string; deposits: number; first: string; last: string; active: boolean
  frequency: string | null; typical_paycheck: number; annualized: number | null; last_12_months: number
  accounts: string[]; history: { date: string; amount: number }[]
  bonuses: { date: string; total: number; bonus: number }[]
}
export interface PayPeriod {
  effective: string; gross_annual: number; net_per_paycheck: number
  retirement_pct: number; employer_match_pct: number; pay_frequency: string
}
export interface IncomeSettings {
  gross_annual?: number; net_per_paycheck?: number; retirement_pct?: number; employer_match_pct?: number
  pay_frequency?: string; employer?: string; match_notes?: string; notes?: string; annual_net?: number
  effective?: string
}
type PayLines = { gross: number; retirement: number; taxes_and_other: number; take_home: number; employer_match: number }
export interface IncomeCheck {
  settings: IncomeSettings
  breakdown: { periods_per_year: number; per_paycheck: PayLines; per_year: PayLines; effective_tax_rate: number | null } | null
  ytd: { paychecks: number; take_home: number; expected_take_home?: number; gross?: number; retirement?: number; employer_match?: number }
  detected: Employer[]
  warning: string | null
  history: PayPeriod[]
  upcoming?: (PayPeriod & { estimated?: boolean; breakdown: IncomeCheck['breakdown']; take_home_change: number | null })[]
  expected?: ExpectedIncome[]
}
export interface ExpectedIncome { id: string; date: string; label: string; gross: number; net_low: number; net_high: number; account_id?: string | null; received: boolean }

export interface EscrowReview {
  balance: number; balance_date: string; steps: { date: string; label: string; amount: number; balance: number }[]
  after_tax: number; tax_paid_on?: string | null; tax_in_balance?: boolean; insurance_annual: number; insurance_next_due: string | null; next_year_bills: number
  cushion: number; shortage: number; surplus: number; refund: number
  new_escrow_monthly: number; change_monthly: number; shortage_monthly: number
}
export interface TaxUnit { name: string; rate: number; exempt_pct?: number; exempt_flat?: number }
export interface TaxBill { year: number; market: number; assessed: number; total: number; paid_on?: string | null; units?: { name: string; taxable: number; amount: number }[] }
export interface TaxYearProjection { year: number; market: number; assessed: number; capped: boolean; total: number; monthly: number }
export interface PropertyTax {
  config: { account?: string; address?: string; county?: string; paid_by: 'escrow' | 'self'; due?: string; homestead_since?: number | null; cap_pct?: number; rate_change_pct?: number; units: TaxUnit[]; bills: TaxBill[] } | null
  bills?: TaxBill[]
  latest?: (TaxBill & { units: { name: string; taxable: number; amount: number; rate?: number }[]; effective_rate: number; effective_rate_market: number | null; monthly: number; due: string }) | null
  combined_rate?: number
  next?: { low: TaxYearProjection; base: TaxYearProjection; high: TaxYearProjection } | null
  projection?: { low: TaxYearProjection[]; base: TaxYearProjection[]; high: TaxYearProjection[] } | null
  escrow?: { taxes_monthly: number; collected_per_year: number; last_bill: number; shortfall: number; next_taxes_monthly: number; next_escrow_monthly: number; change_monthly: number; shortage_spread_monthly: number } | null
  review?: EscrowReview | null
  assumptions?: { home_value_now: number | null; growth: { base: number; low: number; high: number }; cap_pct: number; rate_change_pct: number }
  home_value?: { value: number; source: string; area: string | null; fetched: string | null } | null
}

export interface Range { start?: string; end?: string; accounts?: string[] }

export async function api<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const isForm = opts.body instanceof FormData
  const token = cloud ? await accessToken() : null
  const headers: Record<string, string> = { ...(isForm ? {} : { 'Content-Type': 'application/json' }), ...((opts.headers as Record<string, string>) || {}) }
  if (token) headers.Authorization = `Bearer ${token}`
  const r = await fetch(API_BASE + path, { credentials: cloud ? 'omit' : 'same-origin', ...opts, headers })
  if (r.status === 401) {
    if (cloud) window.dispatchEvent(new Event('fh:signed-out'))  // App shows the sign-in screen
    else window.location.href = '/login'
    throw new Error('locked')
  }
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error((body as { error?: string }).error || `Request failed (${r.status})`)
  return body as T
}

export function qs(params: Record<string, string | number | undefined | null | string[]>) {
  const u = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue
    u.set(k, Array.isArray(v) ? v.join(',') : String(v))
  }
  const s = u.toString()
  return s ? `?${s}` : ''
}

export const post = <T,>(path: string, body: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(body) })
export const put = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) })
export const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) })
export const del = <T,>(path: string) => api<T>(path, { method: 'DELETE' })

export interface MortgageRow { n: number; date: string; principal: number; interest: number; balance: number; extra?: number; projected?: boolean; rate?: number; your_pi?: number; subsidy?: number }
export interface MortgagePayment { txn_id: string | null; date: string; amount: number; institution: string; scheduled: number; extra: number }
export interface Mortgage {
  config: {
    lender: string; servicer: string; original_amount: number; note_rate: number; term_months: number
    closing_date: string; first_payment: string; buydown_rates: number[]; escrow_monthly: number; pmi_monthly: number
    taxes_monthly?: number; insurance_monthly?: number; original_value: number
    escrow_balance?: number | null; escrow_balance_date?: string | null; insurance_annual?: number | null; insurance_next_due?: string | null; appraised_value?: number; current_value?: number | null
    checkpoints: { date: string; balance: number }[]
  } | null
  balance: number; original_balance_now: number; ahead_by: number; paid_off_pct: number
  principal_paid: number; interest_paid: number; extra_principal: number; total_paid: number
  paid_through_payment: number; paid_through_date: string | null
  payoff_original: string; payoff_projected: string; months_saved: number
  interest_original: number; interest_projected: number; interest_saved: number
  note_pi: number; current_due: number; rate_now: number
  payment_steps?: { from: string; payment_number: number; rate: number; principal_interest: number; escrow: number; total: number; change: number }[]
  home_value: number; equity: number; ltv: number
  pmi: { request_at_balance: number; auto_at_balance: number; request_date_projected: string | null; auto_date_projected: string | null; request_date_original: string | null; monthly: number }
  payments: MortgagePayment[]
  original: MortgageRow[]
  actual: MortgageRow[]
  years: { year: string; principal: number; interest: number; extra: number; end_balance: number }[]
}

export interface BudgetRow {
  category: string; budget: number | null; spent: number; left: number | null
  suggested: number | null; avg6: number | null; history: { month: string; amount: number }[]
  status: 'ok' | 'ahead_of_pace' | 'over' | null
}
export interface BudgetMonth {
  month: string; pace: number; days: number; elapsed: number; rows: BudgetRow[]
  total_budget: number; budgeted_spent: number; unbudgeted_spent: number; money_back: number; net_spent: number
  take_home: number | null; left_after_budget: number | null
}
export type GoalType = 'emergency' | 'roth' | 'investing' | 'mortgage' | 'custom'
export interface Goal {
  id: string; type: GoalType; name: string; target: number | null; target_date: string | null
  config: { months?: number; accounts?: string[]; kind?: 'pmi' | 'payoff'; starting?: number }
  progress: { current: number; target: number | null; pct?: number | null; remaining?: number; detail: string
    monthly_needed: number | null; on_track: boolean | null; projected_date?: string }
}
export interface Windfall {
  id: string; txn_id: string | null; date: string; label: string; amount: number; source: string
  status: string; plan: { target: string; amount: number }[] | null
  suggested: { target: string; label: string; pct: number; amount: number }[]
}
export interface Windfalls { split: { target: string; pct: number }[]; items: Windfall[] }
