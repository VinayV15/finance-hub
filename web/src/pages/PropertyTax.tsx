import { useEffect, useMemo, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Plus, Trash2 } from 'lucide-react'
import { AXIS, GRID } from '../components/chartStyle'
import { put, type Mortgage, type PropertyTax as PT, type TaxBill, type TaxUnit } from '../api'
import { money, moneyShort, motionOK, niceDate } from '../format'
import { useFetch, useToast } from '../hooks'

type Row = Record<string, string>
const unitRow = (u?: TaxUnit): Row => ({ name: u?.name ?? '', rate: u ? String(u.rate) : '', exempt_pct: u?.exempt_pct ? String(u.exempt_pct) : '', exempt_flat: u?.exempt_flat ? String(u.exempt_flat) : '' })
const billRow = (b?: TaxBill): Row => ({ year: b ? String(b.year) : '', market: b ? String(b.market) : '', assessed: b ? String(b.assessed) : '', total: b ? String(b.total) : '', paid_on: b?.paid_on ?? '' })
const exemptText = (u: TaxUnit) => [u.exempt_pct ? `${u.exempt_pct}% homestead` : '', u.exempt_flat ? `${money(u.exempt_flat, { cents: false })} off` : ''].filter(Boolean).join(' + ') || 'none'

function TT({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="tt">
      <div className="tt-head">{label} tax year</div>
      {payload.map((p) => <div className="tt-row" key={p.name}><span><i className="swatch" style={{ background: p.color }} />{p.name}</span><b className="num">{money(p.value, { cents: false })}</b></div>)}
    </div>
  )
}

/** The escrow account: today's balance, the tax and insurance it pays, and what the yearly review will do. */
function EscrowCard({ data, reload }: { data: PT; reload: () => void }) {
  const toast = useToast()
  const { data: m } = useFetch<Mortgage>('/api/mortgage')
  const [f, setF] = useState({ escrow_balance: '', escrow_balance_date: '', insurance_annual: '', insurance_next_due: '' })
  useEffect(() => {
    const c = m?.config
    if (!c) return
    const anniversary = c.closing_date ? `${new Date().getFullYear()}-${c.closing_date.slice(5)}` : ''
    setF({
      escrow_balance: c.escrow_balance != null ? String(c.escrow_balance) : '',
      escrow_balance_date: c.escrow_balance_date ?? '',
      insurance_annual: c.insurance_annual != null ? String(c.insurance_annual) : c.insurance_monthly ? (c.insurance_monthly * 12).toFixed(2) : '',
      insurance_next_due: c.insurance_next_due ?? anniversary,
    })
  }, [m?.config])
  const save = async () => {
    try { await put('/api/mortgage', f); toast('Saved.'); reload() } catch (e) { toast((e as Error).message, true) }
  }
  const r = data.review
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })

  return (
    <div className="grid two section">
      <div className="card">
        <h2>Escrow account</h2>
        <p className="muted small">The balance from your servicer's site or statement, and when the servicer next pays your homeowners insurance premium. Leave the renewal date empty if this year's premium is already paid.</p>
        <div className="form-grid">
          <label className="field">Escrow balance<input className="input" inputMode="decimal" value={f.escrow_balance} onChange={set('escrow_balance')} /></label>
          <label className="field">As of<input className="input" type="date" value={f.escrow_balance_date} onChange={set('escrow_balance_date')} /></label>
          <label className="field">Insurance premium / year<input className="input" inputMode="decimal" value={f.insurance_annual} onChange={set('insurance_annual')} /></label>
          <label className="field">Next premium paid on<input className="input" type="date" value={f.insurance_next_due} onChange={set('insurance_next_due')} /></label>
        </div>
        <div className="form-actions"><button className="btn primary" onClick={save}>Save</button></div>
        {r && (
          <div className="table-wrap" style={{ marginTop: 'var(--s-5)' }}>
            <table className="data">
              <thead><tr><th>Date</th><th>What</th><th className="r">Amount</th><th className="r">Balance</th></tr></thead>
              <tbody>
                <tr><td>{niceDate(r.balance_date)}</td><td>{r.tax_in_balance && r.tax_paid_on ? `Balance (tax paid ${niceDate(r.tax_paid_on)})` : 'Balance today'}</td><td className="r">—</td><td className="r">{money(r.balance)}</td></tr>
                {r.steps.map((s, i) => (
                  <tr key={i}><td>{niceDate(s.date)}</td><td>{s.label}</td><td className={`r ${s.amount < 0 ? 'neg' : ''}`}>{money(s.amount, { sign: true })}</td><td className="r">{money(s.balance)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="card">
        <h2>Expected escrow review</h2>
        {!r ? <div className="empty">Enter your escrow balance to see what the next review will do.</div> : (
          <>
            <p className="muted small">{r.tax_paid_on ? `This year's tax was paid ${niceDate(r.tax_paid_on)}. At the review, the account` : 'After the tax is paid, the account'} has to cover the next 12 months of tax and insurance ({money(r.next_year_bills, { cents: false })}) and keep a 2-month cushion ({money(r.cushion, { cents: false })}). A shortage is spread over 12 payments; a surplus of $50 or more is refunded.</p>
            <div className="tiles" style={{ marginTop: 'var(--s-4)' }}>
              <div className="tile"><div className="label">{r.tax_paid_on ? (data.latest ? `Balance on ${niceDate(data.latest.due)}` : 'Balance at the review') : 'Left after the tax payment'}</div><div className="value">{money(r.after_tax, { cents: false })}</div>
                <div className={`sub ${r.shortage ? 'neg' : 'pos'}`}>{r.shortage ? `${money(r.shortage, { cents: false })} below the cushion` : `${money(r.surplus, { cents: false })} above the cushion`}</div></div>
              <div className="tile"><div className="label">New escrow payment</div><div className="value">{money(r.new_escrow_monthly)}</div>
                <div className={`sub ${r.change_monthly > 0 ? 'neg' : 'pos'}`}>{money(r.change_monthly, { sign: true })}/mo{r.shortage ? ` · includes ${money(r.shortage_monthly)} shortage catch-up` : ''}</div></div>
              {r.refund > 0 && <div className="tile"><div className="label">Refund check</div><div className="value pos">{money(r.refund, { cents: false })}</div><div className="sub">surplus over the cushion</div></div>}
            </div>
            <p className="muted small" style={{ marginTop: 'var(--s-3)' }}>Uses the {data.next?.base.year} expected tax bill ({money(data.next?.base.total, { cents: false })}). Servicers round and time things slightly differently, so treat this as within about $20/mo.</p>
          </>
        )}
      </div>
    </div>
  )
}

export function PropertyTax() {
  const toast = useToast()
  const { data, reload } = useFetch<PT>('/api/property_tax')
  const [editing, setEditing] = useState(false)
  const [meta, setMeta] = useState({ account: '', county: '', paid_by: 'escrow', homestead_since: '', cap_pct: '10', rate_change_pct: '0' })
  const [units, setUnits] = useState<Row[]>([unitRow()])
  const [bills, setBills] = useState<Row[]>([billRow()])

  useEffect(() => {
    const c = data?.config
    if (!c) return
    setMeta({ account: c.account ?? '', county: c.county ?? '', paid_by: c.paid_by, homestead_since: c.homestead_since ? String(c.homestead_since) : '', cap_pct: String(c.cap_pct ?? 10), rate_change_pct: String(c.rate_change_pct ?? 0) })
    setUnits(c.units.map(unitRow))
    setBills([...c.bills].sort((a, b) => b.year - a.year).map(billRow))
  }, [data?.config])

  const chart = useMemo(() => {
    const p = data?.projection, last = data?.latest
    if (!p || !last) return []
    return [{ year: String(last.year), low: last.total, base: last.total, high: last.total },
      ...p.base.map((r, i) => ({ year: String(r.year), low: p.low[i].total, base: r.total, high: p.high[i].total }))]
  }, [data])

  if (!data) return <div className="empty">Loading…</div>

  const save = async () => {
    try {
      await put('/api/property_tax', { ...meta, units: units.filter((u) => u.name || u.rate), bills: bills.filter((b) => b.year || b.total) })
      toast('Saved.'); setEditing(false); reload()
    } catch (e) { toast((e as Error).message, true) }
  }
  const setRow = (list: Row[], set: (r: Row[]) => void, i: number, k: string) => (e: React.ChangeEvent<HTMLInputElement>) => set(list.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)))

  const c = data.config, last = data.latest, next = data.next, esc = data.escrow
  const showEditor = editing || !c

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Property tax</h1>
          <div className="muted small">
            {c ? <>{c.county ? `${c.county} County` : ''}{c.account ? ` · account ${c.account}` : ''} · {c.paid_by === 'escrow' ? 'paid from your mortgage escrow' : 'you pay it directly'}</> : 'Enter your tax bill to track it and estimate next year.'}
          </div>
        </div>
        {c && <button className="btn" onClick={() => setEditing(!editing)}>{editing ? 'Close' : 'Edit bill & rates'}</button>}
      </div>

      {last && (
        <div className="tiles">
          <div className="tile"><div className="label">{last.year} bill</div><div className="value">{money(last.total)}</div>
            <div className="sub">{last.paid_on ? `paid ${niceDate(last.paid_on)}` : `due ${niceDate(last.due)}`} · {money(last.monthly)}/mo</div></div>
          <div className="tile"><div className="label">Effective rate</div><div className="value">{last.effective_rate.toFixed(2)}%</div>
            <div className="sub">of {money(last.assessed, { cents: false })} assessed value · {data.combined_rate?.toFixed(4)} per $100 before exemptions</div></div>
          {next && <div className="tile"><div className="label">{next.base.year} estimate</div><div className="value">{money(next.base.total, { cents: false })}</div>
            <div className="sub">range {money(next.low.total, { cents: false })} – {money(next.high.total, { cents: false })} · {money(next.base.total - last.total, { cents: false, sign: true })} vs {last.year}</div></div>}
          {esc && <div className="tile"><div className="label">Escrow for taxes</div><div className="value">{money(esc.taxes_monthly)}<span className="muted small"> /mo</span></div>
            <div className={`sub ${esc.shortfall > 0 ? 'neg' : ''}`}>{money(esc.collected_per_year, { cents: false })}/yr collected · {esc.shortfall > 0 ? `${money(esc.shortfall)} short of the ${last.year} bill` : `${money(-esc.shortfall)} more than the ${last.year} bill`}</div></div>}
        </div>
      )}

      {showEditor && (
        <div className="card section">
          <h2>{c ? 'Edit bill & rates' : 'Set up property tax'}</h2>
          <p className="muted small">Copy these from your bill on the county tax office site: each taxing unit, its rate per $100, and the exemption it applies. Add a row for each year's bill.</p>
          <div className="form-grid">
            <label className="field">Tax account<input className="input" value={meta.account} onChange={(e) => setMeta({ ...meta, account: e.target.value })} /></label>
            <label className="field">County<input className="input" value={meta.county} onChange={(e) => setMeta({ ...meta, county: e.target.value })} /></label>
            <label className="field">Paid by<select className="input" value={meta.paid_by} onChange={(e) => setMeta({ ...meta, paid_by: e.target.value })}><option value="escrow">Mortgage escrow</option><option value="self">Me, directly</option></select></label>
            <label className="field">Homestead since (tax year)<input className="input" inputMode="numeric" value={meta.homestead_since} onChange={(e) => setMeta({ ...meta, homestead_since: e.target.value })} placeholder="e.g. 2026" /></label>
            <label className="field">Homestead cap, % a year<input className="input" inputMode="decimal" value={meta.cap_pct} onChange={(e) => setMeta({ ...meta, cap_pct: e.target.value })} /></label>
            <label className="field">Rate change, % a year<input className="input" inputMode="decimal" value={meta.rate_change_pct} onChange={(e) => setMeta({ ...meta, rate_change_pct: e.target.value })} /></label>
          </div>

          <h3 style={{ marginTop: 'var(--s-6)' }}>Taxing units</h3>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Unit</th><th className="r">Rate per $100</th><th className="r">Exemption %</th><th className="r">Exemption $</th><th><span className="sr-only">Remove</span></th></tr></thead>
              <tbody>
                {units.map((u, i) => (
                  <tr key={i}>
                    <td><input className="input" value={u.name} onChange={setRow(units, setUnits, i, 'name')} aria-label="Unit name" placeholder="City of Austin" /></td>
                    <td className="r"><input className="input w-amount" inputMode="decimal" value={u.rate} onChange={setRow(units, setUnits, i, 'rate')} aria-label="Rate per $100" placeholder="0.579948" /></td>
                    <td className="r"><input className="input w-amount" inputMode="decimal" value={u.exempt_pct} onChange={setRow(units, setUnits, i, 'exempt_pct')} aria-label="Exemption percent" placeholder="20" /></td>
                    <td className="r"><input className="input w-amount" inputMode="decimal" value={u.exempt_flat} onChange={setRow(units, setUnits, i, 'exempt_flat')} aria-label="Exemption dollars" placeholder="140000" /></td>
                    <td className="r"><button className="link-btn" onClick={() => setUnits(units.filter((_, j) => j !== i))} aria-label={`Remove ${u.name || 'unit'}`}><Trash2 size={16} aria-hidden /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="link-btn with-ico" style={{ marginTop: 'var(--s-3)' }} onClick={() => setUnits([...units, unitRow()])}><Plus size={16} aria-hidden /><span>Add unit</span></button>

          <h3 style={{ marginTop: 'var(--s-6)' }}>Bills</h3>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Tax year</th><th className="r">Market value</th><th className="r">Assessed value</th><th className="r">Bill total</th><th>Paid on</th><th><span className="sr-only">Remove</span></th></tr></thead>
              <tbody>
                {bills.map((b, i) => (
                  <tr key={i}>
                    <td><input className="input" style={{ width: 88 }} inputMode="numeric" value={b.year} onChange={setRow(bills, setBills, i, 'year')} aria-label="Tax year" /></td>
                    <td className="r"><input className="input w-amount" inputMode="decimal" value={b.market} onChange={setRow(bills, setBills, i, 'market')} aria-label="Market value" /></td>
                    <td className="r"><input className="input w-amount" inputMode="decimal" value={b.assessed} onChange={setRow(bills, setBills, i, 'assessed')} aria-label="Assessed value" /></td>
                    <td className="r"><input className="input w-amount" inputMode="decimal" value={b.total} onChange={setRow(bills, setBills, i, 'total')} aria-label="Bill total" /></td>
                    <td><input className="input" type="date" value={b.paid_on} onChange={setRow(bills, setBills, i, 'paid_on')} aria-label="Paid on" /></td>
                    <td className="r"><button className="link-btn" onClick={() => setBills(bills.filter((_, j) => j !== i))} aria-label={`Remove ${b.year || 'bill'}`}><Trash2 size={16} aria-hidden /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="link-btn with-ico" style={{ marginTop: 'var(--s-3)' }} onClick={() => setBills([billRow(), ...bills])}><Plus size={16} aria-hidden /><span>Add year</span></button>
          <div className="form-actions"><button className="btn primary" onClick={save}>Save</button></div>
        </div>
      )}

      {last && c && (
        <div className="grid two section">
          <div className="card">
            <h2>Where the {last.year} bill goes</h2>
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Taxing unit</th><th className="r">Taxable value</th><th className="r">Rate</th><th className="r">Tax</th><th className="r">Share</th></tr></thead>
                <tbody>
                  {last.units.map((u) => {
                    const unit = c.units.find((x) => x.name === u.name)
                    return (
                      <tr key={u.name}>
                        <td>{u.name}<div className="muted small">exemption: {unit ? exemptText(unit) : '—'}</div></td>
                        <td className="r">{money(u.taxable, { cents: false })}</td>
                        <td className="r">{unit ? unit.rate.toFixed(4) : '—'}</td>
                        <td className="r">{money(u.amount)}</td>
                        <td className="r">{Math.round((u.amount / last.total) * 100)}%</td>
                      </tr>
                    )
                  })}
                  <tr><td><b>Total</b></td><td /><td className="r">{data.combined_rate?.toFixed(4)}</td><td className="r"><b>{money(last.total)}</b></td><td className="r">100%</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2>Next five years</h2>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={chart} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="year" {...AXIS} tickMargin={8} />
                <YAxis tickFormatter={moneyShort} {...AXIS} width={56} domain={['auto', 'auto']} />
                <Tooltip content={<TT />} cursor={{ stroke: 'var(--line-strong)' }} />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} iconType="plainline" />
                <Line isAnimationActive={motionOK} animationDuration={500} name="Capped rise" dataKey="high" stroke="var(--s-spend)" strokeWidth={1.5} strokeDasharray="5 4" dot={false} />
                <Line isAnimationActive={motionOK} animationDuration={500} name="Expected" dataKey="base" stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} />
                <Line isAnimationActive={motionOK} animationDuration={500} name="Value holds flat" dataKey="low" stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="5 4" dot={false} />
              </LineChart>
            </ResponsiveContainer>
            <ul className="muted small fc-how">
              <li><b>Expected:</b> next year's value is today's home value estimate{data.home_value ? ` (${money(data.home_value.value, { cents: false })}, ${data.home_value.source === 'index' ? `${data.home_value.area || 'area'} price index` : data.home_value.source})` : ''}, then {data.assumptions?.growth.base.toFixed(1)}% a year, the area's long-run growth.</li>
              <li><b>Capped rise:</b> the appraisal goes up the full {data.assumptions?.cap_pct}% homestead cap every year.</li>
              <li><b>Value holds flat:</b> the appraisal district keeps this year's value.</li>
              <li>Rates stay at this year's{data.assumptions?.rate_change_pct ? `, changing ${data.assumptions.rate_change_pct}% a year` : ''}; each unit sets new rates every August–September.</li>
            </ul>
          </div>
        </div>
      )}

      {c?.paid_by === 'escrow' && last && <EscrowCard data={data} reload={reload} />}

      {esc && last && next && !data.review && (
        <div className="card section">
          <h2>What it does to your mortgage payment</h2>
          <p className="muted small">Your servicer reviews escrow once a year and resets the monthly amount to cover the latest bill. A shortage is usually spread over the next 12 payments.</p>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Escrow line</th><th className="r">Now</th><th className="r">After review (expected)</th><th className="r">Change</th></tr></thead>
              <tbody>
                <tr><td>Property tax set aside</td><td className="r">{money(esc.taxes_monthly)}</td><td className="r">{money(esc.next_taxes_monthly)}</td><td className="r">{money(esc.change_monthly, { sign: true })}</td></tr>
                <tr><td>Shortage catch-up<div className="muted small">{last.year} bill minus a year of collections</div></td><td className="r">—</td><td className="r">{money(esc.shortage_spread_monthly)}</td><td className="r">{money(esc.shortage_spread_monthly, { sign: true })}</td></tr>
                <tr><td><b>Total escrow</b><div className="muted small">tax + insurance + PMI</div></td><td className="r">{money(esc.next_escrow_monthly - esc.change_monthly)}</td><td className="r"><b>{money(esc.next_escrow_monthly + esc.shortage_spread_monthly)}</b></td><td className="r">{money(esc.change_monthly + esc.shortage_spread_monthly, { sign: true })}</td></tr>
              </tbody>
            </table>
          </div>
          <p className="muted small" style={{ marginTop: 'var(--s-3)' }}>Based on the {next.base.year} expected bill. If the appraisal rises to the cap, the tax set-aside would be about {money(next.high.monthly)}/mo instead.</p>
        </div>
      )}
    </>
  )
}
