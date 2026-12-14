import { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { TriangleAlert } from 'lucide-react'
import { GradDefs } from '../components/Charts'
import { AXIS, GRID } from '../components/chartStyle'
import { del, post, put, type IncomeCheck } from '../api'
import { money, moneyShort, motionOK, niceDate, pct } from '../format'
import { useFetch, useToast } from '../hooks'

const FREQS = [
  { v: 'weekly', label: 'Weekly' },
  { v: 'biweekly', label: 'Every 2 weeks' },
  { v: 'semimonthly', label: 'Twice a month' },
  { v: 'monthly', label: 'Monthly' },
]

const LINES = [
  { key: 'gross', label: 'Gross pay', note: 'salary before anything comes out' },
  { key: 'retirement', label: 'Your 401(k)', note: 'comes out before taxes', minus: true },
  { key: 'taxes_and_other', label: 'Taxes & other deductions', note: 'federal, Social Security, Medicare, insurance…', minus: true },
  { key: 'take_home', label: 'Take-home', note: 'what lands in your bank accounts', strong: true },
] as const

interface PlanCheck {
  linked: boolean; first_deposit?: string | null; issues: string[]
  plans: { account_id: string; name: string; institution: string; balance: number; kind: string }[]
  paydays: { date: string; expected: number | null; expected_yours: number | null; expected_match: number | null; actual: number; actual_yours: number | null; actual_match: number | null; gap: number | null; status: 'ok' | 'off' | 'missing' | 'pending' | 'unknown' }[]
  ytd: { total: number; yours: number | null; match: number | null; expected: number; split_known: boolean } | null
}
const STATUS: Record<string, string> = { ok: 'Matches', off: 'Off', missing: 'No deposit', pending: 'On its way', unknown: 'No settings' }

/** Did each payday's 401(k) deposit match what the pay settings say (your % + match)? */
function PlanCheckCard() {
  const { data } = useFetch<PlanCheck>('/api/retirement_check')
  if (!data || !data.linked) return null
  const y = data.ytd!
  return (
    <div className="card section">
      <div className="group-head"><h2>401(k) check</h2><span className="muted small">{data.plans.map((p) => `${p.institution} ${p.kind === 'roth401k' ? 'Roth 401(k)' : '401(k)'}`).join(', ')} · data since {data.first_deposit ? niceDate(data.first_deposit) : '—'}</span></div>
      <div className="tiles" style={{ marginBottom: 'var(--s-5)' }}>
        <div className="tile"><div className="label">Deposited this year</div><div className="value">{money(y.total, { cents: false })}</div>
          <div className="sub">{y.split_known ? `${money(y.yours, { cents: false })} yours + ${money(y.match, { cents: false })} match` : 'the plan doesn\'t label which part is the match'}</div></div>
        <div className="tile"><div className="label">Your settings expect</div><div className="value">{money(y.expected, { cents: false })}</div><div className="sub">for the same paydays</div></div>
        <div className="tile"><div className="label">Difference</div><div className={`value ${Math.abs(y.total - y.expected) > Math.max(25, y.expected * 0.03) ? 'neg' : ''}`}>{money(y.total - y.expected, { cents: false, sign: true })}</div>
          <div className="sub">{Math.abs(y.total - y.expected) <= Math.max(25, y.expected * 0.03) ? 'on track' : 'check your 401(k) % and match above'}</div></div>
      </div>
      {data.issues.map((i) => <div key={i} className="alert" style={{ marginBottom: 'var(--s-3)' }}><span><TriangleAlert size={16} aria-hidden /><span>{i}</span></span></div>)}
      <div className="table-wrap">
        <table className="data">
          <thead><tr><th>Payday</th><th className="r">Expected</th><th className="r">Deposited</th><th className="r">Gap</th><th>Status</th></tr></thead>
          <tbody>
            {data.paydays.slice(0, 12).map((p) => (
              <tr key={p.date}>
                <td>{niceDate(p.date)}</td>
                <td className="r">{money(p.expected)}{p.expected_match ? <div className="muted small">{money(p.expected_yours)} + {money(p.expected_match)} match</div> : null}</td>
                <td className="r">{money(p.actual)}{p.actual_match != null ? <div className="muted small">{money(p.actual_yours)} + {money(p.actual_match)} match</div> : null}</td>
                <td className={`r ${p.status === 'off' || p.status === 'missing' ? 'neg' : ''}`}>{p.gap == null ? '—' : money(p.gap, { sign: true })}</td>
                <td><span className={`badge ${p.status === 'off' || p.status === 'missing' ? 'warn' : ''}`}>{STATUS[p.status]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** A raise that hasn't started and income you're expecting (a bonus). Both feed the cash forecast. */
function ComingUp({ data, reload }: { data: IncomeCheck; reload: () => void }) {
  const toast = useToast()
  const blankRaise = { effective: '', gross_annual: '', net_per_paycheck: '', retirement_pct: String(data.settings.retirement_pct ?? ''), employer_match_pct: String(data.settings.employer_match_pct ?? '') }
  const [raise, setRaise] = useState(blankRaise)
  const [bonus, setBonus] = useState({ date: '', label: 'Annual bonus', gross: '', net_low: '', net_high: '' })
  const upcoming = data.upcoming || [], expected = (data.expected || []).filter((x) => !x.received)
  const now = data.breakdown?.per_paycheck.take_home

  const addRaise = async () => {
    try { await post('/api/income/history', { ...raise, pay_frequency: data.settings.pay_frequency || 'biweekly', estimated: true }); setRaise(blankRaise); toast('Saved. It takes over on its start date.'); reload() }
    catch (e) { toast((e as Error).message, true) }
  }
  const addBonus = async () => {
    try { await post('/api/expected_income', bonus); setBonus({ date: '', label: 'Annual bonus', gross: '', net_low: '', net_high: '' }); toast('Saved. The forecast counts it until it arrives.'); reload() }
    catch (e) { toast((e as Error).message, true) }
  }

  return (
    <div className="grid two section">
      <div className="card">
        <h2>Raise coming up</h2>
        <p className="muted small">A new salary with a start date. Until then your current pay stays in effect; on that date it becomes your pay and the old one moves to past pay.</p>
        {upcoming.map((u) => (
          <div className="row" key={u.effective}>
            <div className="row-main">
              <div className="row-title">{money(u.gross_annual, { cents: false })} from {niceDate(u.effective)}</div>
              <div className="muted small">{money(u.net_per_paycheck)} take-home per check{u.estimated ? ' (estimated — update after the first paycheck)' : ''} · {u.retirement_pct}% 401(k)</div>
            </div>
            <div className="row-amt">{u.take_home_change != null ? <span className="pos">{money(u.take_home_change, { sign: true })}/check</span> : null}
              {u.take_home_change != null && now ? <div className="muted small">{money(u.take_home_change * (data.breakdown?.periods_per_year || 26) / 12, { cents: false, sign: true })}/mo</div> : null}</div>
            <button className="link-btn" onClick={async () => { await del(`/api/income/history/${u.effective}`); reload() }}>Remove</button>
          </div>
        ))}
        <div className="form-grid">
          <label className="field">Starts<input className="input" type="date" value={raise.effective} onChange={(e) => setRaise({ ...raise, effective: e.target.value })} /></label>
          <label className="field">New salary<input className="input" inputMode="decimal" value={raise.gross_annual} onChange={(e) => setRaise({ ...raise, gross_annual: e.target.value })} /></label>
          <label className="field">Take-home / check<input className="input" inputMode="decimal" value={raise.net_per_paycheck} onChange={(e) => setRaise({ ...raise, net_per_paycheck: e.target.value })} /></label>
          <label className="field">401(k) %<input className="input" inputMode="decimal" value={raise.retirement_pct} onChange={(e) => setRaise({ ...raise, retirement_pct: e.target.value })} /></label>
          <button className="btn" onClick={addRaise}>Add</button>
        </div>
      </div>
      <div className="card">
        <h2>Income you're expecting</h2>
        <p className="muted small">A bonus or other one-time pay you haven't received. The cash forecast counts the low end until it shows up in your accounts.</p>
        {expected.length === 0 ? <div className="empty">Nothing expected.</div> : expected.map((x) => (
          <div className="row" key={x.id}>
            <div className="row-main">
              <div className="row-title">{x.label} · {niceDate(x.date)}</div>
              <div className="muted small">{money(x.gross, { cents: false })} gross</div>
            </div>
            <div className="row-amt">{x.net_low === x.net_high ? money(x.net_low, { cents: false }) : `${money(x.net_low, { cents: false })} – ${money(x.net_high, { cents: false })}`}<div className="muted small">take-home</div></div>
            <button className="link-btn" onClick={async () => { await del(`/api/expected_income/${encodeURIComponent(x.id)}`); reload() }}>Remove</button>
          </div>
        ))}
        <div className="form-grid">
          <label className="field">Date<input className="input" type="date" value={bonus.date} onChange={(e) => setBonus({ ...bonus, date: e.target.value })} /></label>
          <label className="field">What<input className="input" value={bonus.label} onChange={(e) => setBonus({ ...bonus, label: e.target.value })} /></label>
          <label className="field">Gross<input className="input" inputMode="decimal" value={bonus.gross} onChange={(e) => setBonus({ ...bonus, gross: e.target.value })} /></label>
          <label className="field">Take-home, low<input className="input" inputMode="decimal" value={bonus.net_low} onChange={(e) => setBonus({ ...bonus, net_low: e.target.value })} placeholder="blank = 22% + FICA" /></label>
          <label className="field">Take-home, high<input className="input" inputMode="decimal" value={bonus.net_high} onChange={(e) => setBonus({ ...bonus, net_high: e.target.value })} /></label>
          <button className="btn" onClick={addBonus}>Add</button>
        </div>
      </div>
    </div>
  )
}

export function Income() {
  const toast = useToast()
  const { data, reload } = useFetch<IncomeCheck>('/api/income')
  const [f, setF] = useState({ gross_annual: '', net_per_paycheck: '', retirement_pct: '', employer_match_pct: '', pay_frequency: 'biweekly', employer: '', match_notes: '', notes: '', effective: '' })
  const blankPast = { effective: '', gross_annual: '', net_per_paycheck: '', retirement_pct: '', employer_match_pct: '' }
  const [past, setPast] = useState(blankPast)
  useEffect(() => {
    if (!data) return
    const s = data.settings
    const active = data.detected.find((e) => e.active)
    setF({
      gross_annual: s.gross_annual ? String(s.gross_annual) : '',
      net_per_paycheck: s.net_per_paycheck ? String(s.net_per_paycheck) : active ? String(active.typical_paycheck) : '',
      retirement_pct: s.retirement_pct != null ? String(s.retirement_pct) : '',
      employer_match_pct: s.employer_match_pct != null ? String(s.employer_match_pct) : '',
      pay_frequency: s.pay_frequency || 'biweekly',
      employer: s.employer || active?.employer || '',
      match_notes: s.match_notes || '',
      notes: s.notes || '',
      effective: s.effective || '',
    })
  }, [data])
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })

  const save = async () => {
    try { await put('/api/income', f); toast('Saved.'); reload() } catch (e) { toast((e as Error).message, true) }
  }

  const addPast = async () => {
    try { await post('/api/income/history', past); setPast(blankPast); toast('Saved.'); reload() } catch (e) { toast((e as Error).message, true) }
  }
  const removePast = async (eff: string) => { await del(`/api/income/history/${eff}`); reload() }
  const upcomingDates = new Set((data?.upcoming || []).map((u) => u.effective))
  const history = (data?.history || []).filter((h) => h.effective !== (data?.settings.effective || '') && !upcomingDates.has(h.effective))
  const bonuses = (data?.detected || []).flatMap((e) => e.bonuses.map((x) => ({ ...x, employer: e.employer }))).sort((a, z) => z.date.localeCompare(a.date))

  const b = data?.breakdown
  const ytd = data?.ytd
  return (
    <>
      <div className="page-head"><h1>Income</h1></div>

      {ytd && (
        <div className="tiles">
          <div className="tile"><div className="label"><i className="swatch" style={{ background: 'var(--s-income)' }} />Take-home this year</div>
            <div className="value">{money(ytd.take_home)}</div><div className="sub">{ytd.paychecks} paychecks</div></div>
          {ytd.gross != null && <div className="tile"><div className="label">Gross pay this year</div><div className="value">{money(ytd.gross, { cents: false })}</div><div className="sub">before 401(k) & taxes</div></div>}
          {ytd.retirement != null && <div className="tile"><div className="label"><i className="swatch" style={{ background: 'var(--s-invest)' }} />401(k) this year</div>
            <div className="value">{money((ytd.retirement || 0) + (ytd.employer_match || 0), { cents: false })}</div>
            <div className="sub">{money(ytd.retirement, { cents: false })} you + {money(ytd.employer_match, { cents: false })} employer match (est.)</div></div>}
        </div>
      )}
      {data?.warning && <div className="alert"><span><TriangleAlert size={16} aria-hidden /><span>{data.warning}</span></span></div>}

      {data && <ComingUp data={data} reload={reload} />}

      <div className="grid two">
        <div className="card">
          <h2>Your pay</h2>
          <div className="form-grid">
            <label className="field">Salary per year (before taxes)<input className="input" inputMode="decimal" value={f.gross_annual} onChange={set('gross_annual')} placeholder="e.g. 75000" /></label>
            <label className="field">Take-home per paycheck<input className="input" inputMode="decimal" value={f.net_per_paycheck} onChange={set('net_per_paycheck')} placeholder="e.g. 2200.00" /></label>
            <label className="field">Paid<select className="input" value={f.pay_frequency} onChange={set('pay_frequency')}>{FREQS.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}</select></label>
            <label className="field">Your 401(k) %<input className="input" inputMode="decimal" value={f.retirement_pct} onChange={set('retirement_pct')} placeholder="5" /></label>
            <label className="field">Employer match %<input className="input" inputMode="decimal" value={f.employer_match_pct} onChange={set('employer_match_pct')} placeholder="4" /></label>
            <label className="field">Employer<input className="input" value={f.employer} onChange={set('employer')} /></label>
            <label className="field">In effect since<input className="input" type="date" value={f.effective} onChange={set('effective')} /></label>
          </div>
          <label className="field" style={{ marginTop: 'var(--s-4)' }}>How the match works<input className="input" value={f.match_notes} onChange={set('match_notes')} placeholder="you 5%, they match 4%" /></label>
          <label className="field">Notes (bonuses, raises…)<input className="input" value={f.notes} onChange={set('notes')} /></label>
          <div className="form-actions"><button className="btn primary" onClick={save}>Save</button></div>
        </div>

        <div className="card">
          <h2>Where each paycheck goes</h2>
          {!b ? <div className="empty">Enter your salary and take-home to see the breakdown.</div> : (
            <>
              <div className="table-wrap">
              <table className="data">
                <thead><tr><th><span className="sr-only">Line</span></th><th className="r">Per paycheck</th><th className="r">Per year</th></tr></thead>
                <tbody>
                  {LINES.map((l) => (
                    <tr key={l.key}>
                      <td>{'strong' in l ? <b>{l.label}</b> : l.label}<div className="muted small">{l.note}</div></td>
                      <td className="r">{'minus' in l ? '−' : ''}{money(b.per_paycheck[l.key])}</td>
                      <td className="r">{'minus' in l ? '−' : ''}{money(b.per_year[l.key], { cents: false })}</td>
                    </tr>
                  ))}
                  <tr>
                    <td>{data?.settings.employer || 'Employer'} 401(k) match<div className="muted small">added on top, never hits your bank</div></td>
                    <td className="r">+{money(b.per_paycheck.employer_match)}</td>
                    <td className="r">+{money(b.per_year.employer_match, { cents: false })}</td>
                  </tr>
                </tbody>
              </table>
              </div>
              <p className="small muted" style={{ marginTop: 'var(--s-4)' }}>Taxes & deductions are {pct(b.effective_tax_rate)} of gross. Retirement saving: {money(b.per_year.retirement + b.per_year.employer_match, { cents: false })}/yr total.</p>
            </>
          )}
        </div>
      </div>

      <PlanCheckCard />

      <div className="grid two section">
        <div className="card">
          <h2>Past pay</h2>
          <p className="muted small">Earlier salaries, so 401(k) and take-home for past years use what you actually earned then.</p>
          {history.length > 0 && (
            <div className="table-wrap">
            <table className="data">
              <thead><tr><th>From</th><th className="r">Salary</th><th className="r">Take-home</th><th className="r">401(k)</th><th className="r">Match</th><th></th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.effective}>
                    <td>{niceDate(h.effective)}</td><td className="r">{money(h.gross_annual, { cents: false })}</td>
                    <td className="r">{money(h.net_per_paycheck)}</td><td className="r">{h.retirement_pct}%</td><td className="r">{h.employer_match_pct}%</td>
                    <td className="r"><button className="link-btn" onClick={() => removePast(h.effective)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
          <div className="form-grid">
            <label className="field">From<input className="input" type="date" value={past.effective} onChange={(e) => setPast({ ...past, effective: e.target.value })} /></label>
            <label className="field">Salary<input className="input" inputMode="decimal" value={past.gross_annual} onChange={(e) => setPast({ ...past, gross_annual: e.target.value })} /></label>
            <label className="field">Take-home / check<input className="input" inputMode="decimal" value={past.net_per_paycheck} onChange={(e) => setPast({ ...past, net_per_paycheck: e.target.value })} /></label>
            <label className="field">401(k) %<input className="input" inputMode="decimal" value={past.retirement_pct} onChange={(e) => setPast({ ...past, retirement_pct: e.target.value })} /></label>
            <label className="field">Match %<input className="input" inputMode="decimal" value={past.employer_match_pct} onChange={(e) => setPast({ ...past, employer_match_pct: e.target.value })} /></label>
            <button className="btn" onClick={addPast}>Add</button>
          </div>
        </div>
        <div className="card">
          <h2>Bonuses</h2>
          <p className="muted small">Paydays well above your usual paycheck. The extra is estimated as that day's total minus a normal paycheck.</p>
          {bonuses.length === 0 ? <div className="empty">None found.</div> : bonuses.map((x) => (
            <div className="row" key={x.date}>
              <div className="row-main"><div className="row-title">{niceDate(x.date)}</div><div className="muted small">{x.employer} · deposit was {money(x.total)}</div></div>
              <div className="row-amt">≈ {money(x.bonus, { cents: false })}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card section">
        <h2>Paychecks the app found</h2>
        <p className="muted small">A paycheck split between two accounts on the same day counts as one. Off-schedule deposits (reimbursements, bonuses) aren't counted here.</p>
        {!data ? <div className="empty">Loading…</div> : data.detected.length === 0 ? <div className="empty">No paychecks detected yet.</div> : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Employer</th><th>Status</th><th>How often</th><th className="r">Typical paycheck</th><th className="r">Last 12 months</th><th>Lands in</th></tr></thead>
              <tbody>
                {data.detected.map((e) => (
                  <tr key={e.employer}>
                    <td><b>{e.employer}</b><div className="muted small">{niceDate(e.first)} – {niceDate(e.last)} · {e.deposits} deposits</div></td>
                    <td>{e.active ? <span className="badge income"><i className="chip-dot" aria-hidden />Current</span> : <span className="badge">Past</span>}</td>
                    <td>{e.frequency || '—'}</td>
                    <td className="r">{money(e.typical_paycheck)}</td>
                    <td className="r">{money(e.last_12_months, { cents: false })}</td>
                    <td className="small">{e.accounts.join(' + ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {data?.detected.filter((e) => e.active).map((e) => (
        <div className="card section" key={e.employer}>
          <h2>{e.employer} paychecks</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={e.history.slice(-26)} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              <GradDefs />
              <CartesianGrid {...GRID} />
              <XAxis dataKey="date" tickFormatter={niceDate} {...AXIS} minTickGap={16} tickMargin={8} />
              <YAxis tickFormatter={moneyShort} {...AXIS} width={56} />
              <Tooltip cursor={{ fill: 'var(--surface-2)', opacity: 0.6 }} content={({ active, payload }) => active && payload?.length ? (
                <div className="tt"><div className="tt-head">{niceDate(String(payload[0].payload.date))}</div>
                  <div className="tt-row"><span>Deposited</span><b className="num">{money(Number(payload[0].value))}</b></div></div>) : null} />
              <Bar isAnimationActive={motionOK} animationDuration={500} dataKey="amount" fill="url(#g-income)" radius={[3, 3, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ))}
    </>
  )
}
