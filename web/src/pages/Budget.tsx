import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, CircleCheck, Gauge, TriangleAlert, type LucideIcon } from 'lucide-react'
import { post, put, qs, type BudgetMonth, type BudgetRow } from '../api'
import { money, periodLabel } from '../format'
import { useFetch, useRange, useToast } from '../hooks'
import { Num, Ring } from '../components/Viz'

const shiftMonth = (m: string, n: number) => {
  const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

const STATUS: Record<'over' | 'ahead_of_pace' | 'ok', { Icon: LucideIcon; label: string; tone: 'bad' | 'warn' | 'good' }> = {
  over: { Icon: TriangleAlert, label: 'Over', tone: 'bad' },
  ahead_of_pace: { Icon: Gauge, label: 'Ahead of pace', tone: 'warn' },
  ok: { Icon: CircleCheck, label: 'On track', tone: 'good' },
}

/** One category: spent vs. limit, with a tick showing where you'd be if you spent evenly all month. */
function Bar({ r, pace, onEdit, onOpen }: { r: BudgetRow; pace: number; onEdit: (v: string) => void; onOpen: () => void }) {
  const [val, setVal] = useState(r.budget != null ? String(r.budget) : '')
  useEffect(() => setVal(r.budget != null ? String(r.budget) : ''), [r.budget])
  const b = r.budget || 0
  const st = r.status ? STATUS[r.status] : null
  const fill = r.status === 'over' ? 'var(--neg)' : r.status === 'ahead_of_pace' ? 'var(--warn)' : 'var(--pos)'
  return (
    <div className="row wrap budget-row">
      {b > 0 && (
        <Ring value={r.spent / b} pace={pace < 1 ? pace : null} size={56} stroke={5} color={fill}
              label={`${Math.round((r.spent / b) * 100)}% of ${r.category} budget used`}>
          <span className="ring-pct">{Math.round((r.spent / b) * 100)}%</span>
        </Ring>
      )}
      <div className="row-main">
        <button className="budget-name" onClick={onOpen} title="See these transactions">{r.category}<ChevronRight size={14} aria-hidden /></button>
        <div className="small muted row-meta">
          {b ? <span>{money(r.spent, { cents: false })} of {money(b, { cents: false })} · {r.left! >= 0 ? `${money(r.left, { cents: false })} left` : `${money(-r.left!, { cents: false })} over`}</span>
            : <span>{money(r.spent, { cents: false })} spent · no budget{r.suggested ? ` (suggested ${money(r.suggested, { cents: false })})` : ''}</span>}
          {st && <span className={`status ${st.tone}`}><st.Icon size={14} aria-hidden />{st.label}</span>}
        </div>
        {r.avg6 != null && <div className="small muted">6-month average {money(r.avg6, { cents: false })}</div>}
      </div>
      <label className="field budget-limit">Monthly limit
        <input className="input" inputMode="decimal" value={val} placeholder={r.suggested ? String(r.suggested) : '—'}
               onChange={(e) => setVal(e.target.value)} onBlur={() => val !== (r.budget != null ? String(r.budget) : '') && onEdit(val)}
               onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </label>
    </div>
  )
}

export function Budget() {
  const toast = useToast()
  const [month, setMonth] = useState(thisMonth())
  const { data, reload } = useFetch<BudgetMonth>(`/api/budget${qs({ month })}`)
  const nav = useNavigate()
  const range = useRange()
  const open = (category: string) => {
    const [y, m] = month.split('-').map(Number)
    const end = new Date(y, m, 0).getDate()
    range.setAccounts([])
    range.setCustom(`${month}-01`, `${month}-${String(end).padStart(2, '0')}`)
    nav(`/transactions${qs({ category, flows: 'spend,refund' })}`)
  }
  const save = async (category: string, value: string) => {
    try { await put(`/api/budget${qs({ month })}`, { [category]: value.trim() }); reload(); toast(value.trim() ? `${category} set to $${value}.` : `${category} budget removed.`) }
    catch (e) { toast((e as Error).message, true) }
  }
  const fill = async () => {
    try { await post(`/api/budget/suggest${qs({ month })}`, {}); reload(); toast('Filled in suggested budgets. Adjust any of them.') }
    catch (e) { toast((e as Error).message, true) }
  }
  if (!data) return <div className="empty">Loading…</div>
  const budgeted = data.rows.filter((r) => r.budget)
  const unbudgeted = data.rows.filter((r) => !r.budget)
  const over = budgeted.filter((r) => r.status === 'over')
  const isCurrent = month === thisMonth()

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Budget</h1>
          <div className="muted small">Monthly limits per category. Each month starts fresh.</div>
        </div>
        <div className="month-nav">
          <button className="btn small" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={16} aria-hidden /></button>
          <b>{periodLabel(month)}</b>
          <button className="btn small" onClick={() => setMonth(shiftMonth(month, 1))} disabled={isCurrent} aria-label="Next month"><ChevronRight size={16} aria-hidden /></button>
        </div>
      </div>

      <div className="tiles">
        <div className="tile"><div className="label">Budgeted</div><div className="value">{money(data.total_budget, { cents: false })}</div>
          <div className="sub">{data.take_home ? `of ${money(data.take_home, { cents: false })} monthly take-home` : 'set your pay on the Income page'}</div></div>
        <div className="tile"><div className="label"><i className="swatch" style={{ background: 'var(--s-spend)' }} />Spent so far</div>
          <div className="value">{money(data.budgeted_spent + data.unbudgeted_spent, { cents: false })}</div>
          <div className="sub">{money(data.money_back, { cents: false })} came back (paybacks, refunds) · net {money(data.net_spent, { cents: false })}</div></div>
        <div className="tile tile-ring"><div>
          <div className="label">Left in budgets</div>
          <div className={`value ${data.total_budget - data.budgeted_spent < 0 ? 'neg' : ''}`}><Num v={data.total_budget - data.budgeted_spent} /></div>
          <div className="sub">{isCurrent ? `${data.days - data.elapsed} days left in the month` : 'month closed'}</div></div>
          {data.total_budget > 0 && (
            <Ring value={data.budgeted_spent / data.total_budget} pace={isCurrent ? data.pace : null} size={70}
                  color={data.budgeted_spent > data.total_budget ? 'var(--neg)' : data.budgeted_spent / data.total_budget > (isCurrent ? data.pace : 1) ? 'var(--warn)' : 'var(--pos)'}
                  label={`${Math.round((data.budgeted_spent / data.total_budget) * 100)}% of all budgets used`}>
              <span className="ring-pct">{Math.round((data.budgeted_spent / data.total_budget) * 100)}%</span>
            </Ring>
          )}</div>
        {data.left_after_budget != null && <div className="tile"><div className="label"><i className="swatch" style={{ background: 'var(--s-invest)' }} />Not budgeted = can save</div>
          <div className={`value ${data.left_after_budget < 0 ? 'neg' : 'pos'}`}>{money(data.left_after_budget, { cents: false })}</div>
          <div className="sub">take-home minus all budgets, per month</div></div>}
      </div>

      {over.length > 0 && <div className="alert"><span><TriangleAlert size={16} aria-hidden /><span>Over budget: {over.map((r) => `${r.category} (${money(-r.left!, { cents: false })} over)`).join(', ')}</span></span></div>}

      {budgeted.length === 0 ? (
        <div className="card">
          <h2>Start with suggested budgets</h2>
          <p className="muted small">Each suggestion is the middle value of your last 6 full months for that category, rounded up to $10, so one unusual month doesn't throw it off.</p>
          <button className="btn primary" onClick={fill}>Fill in suggested budgets</button>
        </div>
      ) : (
        <div className="card">
          <div className="group-head"><h2>Your budgets</h2><span className="muted small">the tick on each ring shows where even spending would put you today</span></div>
          {budgeted.map((r) => <Bar key={r.category} r={r} pace={isCurrent ? data.pace : 1} onEdit={(v) => save(r.category, v)} onOpen={() => open(r.category)} />)}
        </div>
      )}

      {unbudgeted.length > 0 && (
        <div className="card section">
          <div className="group-head"><h2>No budget yet</h2>{budgeted.length > 0 && unbudgeted.some((r) => r.suggested) && <button className="btn small" onClick={fill}>Fill suggestions</button>}</div>
          {unbudgeted.map((r) => <Bar key={r.category} r={r} pace={isCurrent ? data.pace : 1} onEdit={(v) => save(r.category, v)} onOpen={() => open(r.category)} />)}
        </div>
      )}
    </>
  )
}
