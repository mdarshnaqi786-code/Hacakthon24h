import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { features, scenarios, sample, initialApps, initialEvents, affordability, addEvent, integrity, demoHash, money, dateAt, dateLabel, stamp } from './demo'
import type { Role, Risk, RiskExplanation, Application, Status, Form } from './demo'
import { api, connected, loadLoans, toApp, appPayload, walletAuth, errorText, RequestError } from './api'
import type { Session, Ticket } from './api'

const paths: Record<string, string> = {
  logo: 'M12 2 3.5 6.5v10L12 22l8.5-5.5v-10L12 2ZM3.5 6.5 12 12l8.5-5.5M12 12v10M8 4.2l8.4 5.3v5',
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  user: 'M20 21v-2a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  shield: 'M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Zm-3-10 2 2 4-4',
  file: 'M6 2h8l4 4v16H6zM14 2v5h4M9 12h6m-6 4h6',
  plusfile: 'M6 2h8l4 4v16H6zM14 2v5h4M12 10v7m-3.5-3.5h7',
  activity: 'M2 12h5l3-8 4 16 3-8h5',
  target: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-4 0a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-4 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  wallet: 'M20 8V5H4v14h16v-4m-7-7h9v7h-9zM16 11.5h.1',
  history: 'M3 12a9 9 0 1 1 3 6.7M3 5v7h7m2-5v5l3 2',
  chain: 'm10 13 4-4m-6 7-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 10a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1',
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm-2-6h4l1 3 2 1 3-1 2 4-2 2v2l2 2-2 4-3-1-2 1-1 3h-4l-1-3-2-1-3 1-2-4 2-2v-2L2 9l2-4 3 1 2-1z',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  chevron: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6m0-10h.01',
  spark: 'M12 2 9.5 9.5 2 12l7.5 2.5L12 22l2.5-7.5L22 12l-7.5-2.5L12 2Z',
  chart: 'M3 3v18h19M8 16v-4m5 4V8m5 8V4',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8',
  check: 'm5 12 4 4L19 6',
  close: 'm6 6 12 12M18 6 6 18',
  menu: 'M3 6h18M3 12h18M3 18h18',
  swap: 'M3 7h17m-4-4 4 4-4 4m5 6H4m4-4-4 4 4 4',
  layers: 'm12 2 10 6-10 6L2 8l10-6ZM2 12l10 6 10-6M2 16l10 6 10-6',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c6 6 6 14 0 20-6-6-6-14 0-20Z',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',
}
function Icon({ name, size = 19 }: { name: string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d={paths[name] ?? paths.file} /></svg>
}
const navs: Record<Role, [string, string, string][][]> = {
  Borrower: [[['Overview', 'overview', 'overview'], ['My Profile', 'user', 'profile'], ['Identity Verification', 'shield', 'identity'], ['Apply for Loan', 'plusfile', 'apply']], [['AI Credit Assessment', 'activity', 'assessment'], ['Loan Recommendations', 'target', 'recommendation'], ['My Loans', 'wallet', 'loans'], ['Repayment History', 'history', 'repayments']], [['Blockchain Records', 'chain', 'ledger'], ['Documents', 'folder', 'documents'], ['Settings', 'settings', 'settings']]],
  Lender: [[['Overview', 'overview', 'overview'], ['Loan Applications', 'file', 'applications'], ['Risk Analysis', 'activity', 'assessment'], ['Approved Loans', 'check', 'approved'], ['Rejected Loans', 'close', 'rejected']], [['Smart Contracts', 'layers', 'contract'], ['Blockchain Transactions', 'chain', 'ledger'], ['Document Verification', 'folder', 'documents'], ['Reports', 'chart', 'reports']]],
  Admin: [[['Overview', 'overview', 'overview'], ['Demo Users', 'users', 'users'], ['Blockchain Explorer', 'chain', 'ledger'], ['IPFS Documents', 'folder', 'documents'], ['Reports & Analytics', 'chart', 'reports']], [['Smart Contracts', 'layers', 'contract'], ['Loan Applications', 'file', 'applications']]],
  Auditor: [[['Overview', 'overview', 'overview'], ['Blockchain Explorer', 'chain', 'ledger'], ['Reports & Analytics', 'chart', 'reports']]],
}
const btnBase = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-semibold focus-visible:outline-brand disabled:opacity-60'
function Button({ children, onClick, kind = 'primary', type = 'button', disabled = false }: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'secondary' | 'danger'; type?: 'button' | 'submit'; disabled?: boolean }) {
  return <button type={type} onClick={onClick} disabled={disabled} className={`${btnBase} ${kind === 'primary' ? 'bg-brand text-white hover:bg-blue-800' : kind === 'danger' ? 'bg-red-700 text-white hover:bg-red-800' : 'border border-line bg-white text-ink hover:bg-slate-50'}`}>{children}</button>
}
function Card({ children, className = '' }: { children: ReactNode; className?: string }) { return <section className={`min-w-0 rounded-xl border border-line bg-white shadow-[0_2px_4px_#102a4305] ${className}`}>{children}</section> }
function Badge({ children, tone = 'blue' }: { children: ReactNode; tone?: string }) {
  const style = ({ blue: 'bg-blue-50 text-blue-800', green: 'bg-emerald-50 text-emerald-800', amber: 'bg-amber-50 text-amber-900', red: 'bg-red-50 text-red-800', slate: 'bg-slate-100 text-slate-700' } as Record<string, string>)[tone]
  return <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}>{children}</span>
}
const tone = (s: string) => ['Approved', 'Low', 'Verified'].includes(s) ? 'green' : ['Pending', 'Medium'].includes(s) ? 'amber' : ['Rejected', 'High', 'Failed'].includes(s) ? 'red' : 'slate'
function Intro({ title, desc, actions, eyebrow }: { title: string; desc: string; actions?: ReactNode; eyebrow?: string }) {
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div className="min-w-0">{eyebrow && <div className="mb-2 flex items-center gap-2 font-semibold text-brand"><Icon name="spark" size={16} />{eyebrow}</div>}<h1 className="text-[29px] font-bold leading-tight tracking-[-0.045em] sm:text-[34px]">{title}</h1><p className="mt-2 max-w-3xl leading-relaxed text-muted">{desc}</p></div>{actions}</div>
}
function Notice({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'error' | 'success' }) {
  return <div role={kind === 'error' ? 'alert' : 'status'} className={`flex items-start gap-3 rounded-lg border px-4 py-3 leading-relaxed ${kind === 'error' ? 'border-red-200 bg-red-50 text-red-900' : kind === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-blue-200/80 bg-[#edf4ff] text-[#23447a]'}`}><span className="mt-0.5"><Icon name={kind === 'success' ? 'check' : 'info'} size={18} /></span><div className="min-w-0 [overflow-wrap:anywhere]">{children}</div></div>
}
function Metric({ title, value, detail, icon, color = 'blue' }: { title: string; value: ReactNode; detail: string; icon: string; color?: string }) {
  const styles: Record<string, string> = { blue: 'bg-blue-50 text-blue-700', violet: 'bg-indigo-50 text-indigo-700', teal: 'bg-teal-50 text-teal-800', amber: 'bg-amber-50 text-amber-800' }
  return <Card className="p-[17px]"><div className="flex items-center justify-between gap-2"><span className="font-medium text-muted">{title}</span><span className={`grid size-9 shrink-0 place-items-center rounded-lg ${styles[color]}`}><Icon name={icon} size={18} /></span></div><div className="mt-2 text-[26px] font-bold leading-tight tracking-[-0.035em]">{value}</div><p className="mt-2 text-sm leading-snug text-muted">{detail}</p></Card>
}
function Heading({ title, desc, aside }: { title: string; desc?: string; aside?: ReactNode }) {
  return <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-lg font-bold tracking-tight">{title}</h2>{desc && <p className="mt-1 leading-relaxed text-muted">{desc}</p>}</div>{aside}</div>
}
const fieldClass = 'min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 text-ink outline-brand'
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="grid content-start gap-2 font-medium">{label}{children}</label> }
function Table({ columns, rows }: { columns: string[]; rows: ReactNode[][] }) {
  return <div className="overflow-x-auto"><table className="w-full text-left"><thead className="bg-slate-50 text-muted"><tr>{columns.map(c => <th scope="col" key={c} className="px-4 py-3 font-semibold">{c}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i} className="border-t border-line">{row.map((cell, j) => <td key={j} className="px-4 py-3 align-middle">{cell}</td>)}</tr>)}</tbody></table>{!rows.length && <p className="p-6 text-muted">No records match this view.</p>}</div>
}
function Logo({ light = false }: { light?: boolean }) {
  return <span className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-brand text-white shadow-sm"><Icon name="logo" size={23} /></span><span><span className={`block text-lg font-bold leading-tight tracking-tight ${light ? 'text-white' : 'text-ink'}`}>SmartLend <span className={light ? 'text-[#91b7ff]' : 'text-brand'}>AI</span></span><span className={`block text-xs font-medium ${light ? 'text-[#adc2dc]' : 'text-muted'}`}>Intelligent lending</span></span></span>
}
function Gauge({ risk, probabilityValue }: { risk: Risk; probabilityValue?: number | null }) {
  const raw = typeof probabilityValue === 'number' ? probabilityValue : scenarios[risk].probability
  const probability = Math.max(0, Math.min(100, Number(raw.toFixed(1))))
  const angle = Math.PI * (1 - probability / 100)
  return <svg viewBox="0 0 280 157" role="img" aria-label={`${typeof probabilityValue === 'number' ? 'Predicted' : 'Illustrative'} ${risk.toLowerCase()} risk, ${probability}% on a 0 to 100 percent scale`} className="mx-auto mt-4 w-full max-w-[270px]">
    <path d="M35 130 A105 105 0 0 1 245 130" pathLength="100" fill="none" stroke="#e8eef8" strokeWidth="16" strokeLinecap="round"/>
    <path d="M35 130 A105 105 0 0 1 245 130" pathLength="100" fill="none" stroke="#3565dc" strokeWidth="16" strokeLinecap="round" strokeDasharray={`${probability} 100`}/>
    <circle cx={140 + 105 * Math.cos(angle)} cy={130 - 105 * Math.sin(angle)} r="5" fill="white"/>
    <text x="140" y="98" textAnchor="middle" fill="#10233d" fontSize="37" fontWeight="800">{probability}%</text>
    <text x="140" y="122" textAnchor="middle" fill="#52627a" fontSize="14">{typeof probabilityValue === 'number' ? 'Predicted probability' : 'Illustrative probability'}</text>
    <text x="35" y="155" textAnchor="middle" fill="#52627a" fontSize="13">0%</text><text x="245" y="155" textAnchor="middle" fill="#52627a" fontSize="13">100%</text>
  </svg>
}
function Shap({ risk, explanations, modelName }: { risk: Risk; explanations?: RiskExplanation[]; modelName?: string | null }) {
  const [expanded, setExpanded] = useState(false)
  const items = explanations?.length
    ? explanations.map(e => ({ name: e.feature, label: e.label, effect: e.effect_pp }))
    : features.map((f, i) => ({ name: f.name, label: f.label, effect: scenarios[risk].effects[i] }))
  const maxScale = Math.max(8, ...items.map(x => Math.abs(x.effect)))
  return <Card className="p-5 sm:p-6"><Heading title="SHAP Feature Contributions" desc={explanations?.length ? 'How borrower financial features influenced the model prediction.' : 'How individual factors could influence a prediction.'} aside={<Badge tone="slate">{explanations?.length ? (modelName || 'ML Model') : 'Illustrative SHAP'}</Badge>} />
    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted"><span className="flex items-center gap-2"><i className="size-2.5 rounded-sm bg-[#109788]" /> Decreases risk</span><span className="flex items-center gap-2"><i className="size-2.5 rounded-sm bg-[#df6d65]" /> Increases risk</span></div>
    <div className="mt-4 grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_43px] gap-x-2 sm:gap-x-3">
      {items.slice(0, expanded ? items.length : 5).map(item => <div className="contents" key={item.name}><div className="flex min-h-[35px] items-center py-1 leading-tight" title={item.name}>{item.label}</div><div className="relative border-b border-dashed border-slate-100"><div className="absolute inset-y-0 left-1/2 border-l border-slate-300" /><div className={`absolute top-1/2 h-3 -translate-y-1/2 rounded-sm ${item.effect < 0 ? 'right-1/2 bg-[#109788]' : 'left-1/2 bg-[#df6d65]'}`} style={{ width: `${Math.min(50, Math.abs(item.effect) / maxScale * 50)}%` }} /></div><div className={`self-center text-right font-semibold tabular-nums ${item.effect < 0 ? 'text-teal-800' : 'text-red-800'}`}>{item.effect > 0 ? '+' : item.effect < 0 ? '−' : ''}{Math.abs(item.effect).toFixed(1)}</div></div>)}
      <div /><div className="mt-1 flex justify-between text-xs text-muted"><span>−{maxScale.toFixed(0)} pp</span><span>0</span><span>+{maxScale.toFixed(0)} pp</span></div><div />
    </div>
    <div className="mt-3 border-t border-line pt-1"><button className="flex min-h-11 items-center gap-2 font-semibold text-brand" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>{expanded ? 'Show main features' : `View all ${items.length} features`}<Icon name="down" size={15} /></button></div>
  </Card>
}
function Assessment({ risk, setRisk, app, go, created, onAssess, busy = false }: { risk: Risk; setRisk: (s: Risk) => void; app: Application; go: (p: string) => void; created: string; onAssess?: (id: string) => void; busy?: boolean }) {
  const saved = connected && app.id !== 'Demo draft' ? app.riskAssessment : undefined
  const isCompleted = saved?.status === 'Completed' && !!saved.risk
  const displayRisk: Risk = isCompleted && saved.risk ? saved.risk : risk
  const displayProb = isCompleted && typeof saved.probabilityPercent === 'number' ? saved.probabilityPercent : scenarios[displayRisk].probability
  return <>
    <Intro eyebrow="Credit Intelligence" title="AI-Powered Credit Risk Analysis" desc="Understand the factors behind credit risk and see how they influence a lending assessment." actions={!isCompleted ? <Field label="Illustrative scenario"><select className={fieldClass} value={risk} onChange={e => setRisk(e.target.value as Risk)}>{Object.keys(scenarios).map(s => <option key={s} value={s}>{s} risk scenario</option>)}</select></Field> : <Badge tone={tone(displayRisk)}>{app.id} · Saved Assessment</Badge>} />
    {isCompleted ? <Notice kind="info"><strong>Model-based assessment for {app.id}.</strong> Computed from submitted application financials using the trained {saved.model || 'ML'} model. Not a binding credit decision.</Notice>
      : saved ? <Notice kind={saved.status === 'Failed' ? 'error' : 'info'}><strong>AI assessment {saved.status.toLowerCase()} for {app.id}.</strong> {saved.error || 'No model prediction has been recorded yet.'} {onAssess && <button className="ml-2 min-h-11 font-semibold underline" disabled={busy} onClick={() => onAssess(app.id)}>{busy ? 'Assessing…' : 'Retry AI Assessment'}</button>}</Notice>
      : <Notice><strong>Illustrative data only.</strong> These scenarios are synthetic. No trained model is connected, and this is not a lending decision.</Notice>}
    <div className="my-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Metric title="Risk category" value={<span className={displayRisk === 'Low' ? 'text-emerald-800' : displayRisk === 'High' ? 'text-red-800' : 'text-amber-800'}>{displayRisk} Risk</span>} detail={isCompleted ? 'ML model classification' : 'Illustrative classification'} icon="shield" color="amber"/>
      <Metric title="Default probability" value={`${displayProb}%`} detail={isCompleted ? 'Predicted two-year risk' : 'Sample two-year risk'} icon="activity"/>
      <Metric title={isCompleted ? 'Active model' : 'Planned model'} value={<span className="text-[20px]">{isCompleted ? (saved.model || 'Scikit-learn') : 'Random Forest'}</span>} detail={isCompleted ? 'FastAPI ML service · Connected' : 'Classifier · Not connected'} icon="layers" color="violet"/>
      <Metric title={isCompleted ? 'Assessed on' : 'Scenario displayed'} value={<span className="text-[20px]">{dateLabel(isCompleted && saved.assessedAt ? saved.assessedAt : created)}</span>} detail={isCompleted ? `Loan ${app.id}` : 'Demo session timestamp'} icon="clock" color="teal"/>
    </div>
    <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <Shap risk={displayRisk} explanations={isCompleted ? saved.explanations : undefined} modelName={isCompleted ? saved.model : undefined} />
      <Card className="p-5 sm:p-6"><Heading title="Risk Probability" desc="Two-year serious delinquency" /><Gauge risk={displayRisk} probabilityValue={isCompleted ? displayProb : undefined} />{!isCompleted && <div className="mt-3 flex flex-wrap justify-center gap-2">{(Object.keys(scenarios) as Risk[]).map(s => <button key={s} aria-pressed={risk === s} onClick={() => setRisk(s)} className={`min-h-11 rounded-lg border px-3 font-medium ${risk === s ? 'border-blue-200 bg-blue-50 text-blue-800' : 'border-line text-muted hover:bg-slate-50'}`}>{s}</button>)}</div>}<p className="mt-3 text-center text-muted">{isCompleted ? 'Model risk bands · statistical estimate only' : 'Demo risk bands · no calibrated confidence'}</p></Card>
    </div>
    <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <Card className="p-5 sm:p-6"><Heading title="Financial Risk Explanation" aside={<Badge tone={tone(displayRisk)}>{displayRisk} risk{isCompleted ? '' : ' example'}</Badge>} /><p className="mt-3 leading-relaxed text-muted">{isCompleted ? (saved.note || `Top contributing factors above reflect how ${app.id}'s financial and repayment-history features shifted the predicted probability relative to the training baseline.`) : (displayRisk === 'Low' ? 'In this example, no recent missed payments and low revolving utilization align with a lower illustrative risk.' : displayRisk === 'High' ? 'In this example, high credit utilization and repeated missed payments align with a higher illustrative risk.' : 'In this example, higher revolving utilization and a recent missed payment add risk, while monthly income and no 90-day delinquencies offset some of it.') + ' These bars show the intended SHAP display; they are not measured feature effects.'}</p><button onClick={() => go('reports')} className="mt-3 flex min-h-11 items-center gap-2 font-semibold text-brand">View model evaluation <Icon name="arrow" size={16} /></button></Card>
      <Card className="p-5 sm:p-6"><Heading title="Loan Affordability" desc={`Budget estimate for ${app.id}, separate from model risk.`} /><p className="mt-3 text-2xl font-bold">{money(affordability(app).suggested)}</p><button onClick={() => go('recommendation')} className="mt-2 flex min-h-11 items-center gap-2 font-semibold text-brand">View recommendation <Icon name="arrow" size={16} /></button></Card>
    </div>
    <Card className="mt-5 p-5 sm:p-6"><Heading title="Financial Health Overview" desc={`${isCompleted ? 'Submitted' : 'Synthetic'} application budget · ${app.id}`} /><Bars data={[['Monthly income', app.income], ['Monthly expenses', app.expense], ['Existing monthly debt', app.debt]]} /></Card>
    <Card className="mt-5 overflow-hidden"><div className="p-5 sm:p-6"><Heading title="Dataset Feature Snapshot" desc="Give Me Some Credit · Eight included inputs from the data dictionary; age and dependents are excluded."/><p className="mt-3 text-muted"><strong className="text-ink">SeriousDlqin2yrs</strong> is the binary target: 1 indicates serious delinquency (90+ days past due or worse) within two years; 0 indicates no such event.</p></div><Table columns={['Dataset feature', isCompleted ? 'Derived model input' : 'Scenario value', 'Definition']} rows={features.map((f, i) => { const matched = isCompleted ? saved.explanations.find(e => e.feature === f.name) : undefined; const val = matched ? (f.name === 'MonthlyIncome' ? money(matched.value) : `${matched.value}${f.unit}`) : (f.name === 'MonthlyIncome' ? money(scenarios[displayRisk].values[i]) : `${scenarios[displayRisk].values[i]}${f.unit}`); return [<code className="break-all text-sm text-blue-800">{f.name}</code>, val, f.note] })}/></Card>
  </>
}
function Bars({ data }: { data: [string, number][] }) {
  const max = Math.max(1, ...data.map(d => d[1]))
  return <div className="mt-5 grid gap-4">{data.map(([label, n], i) => <div key={label}><div className="mb-1.5 flex justify-between gap-3"><span>{label}</span><strong>{money(n)}</strong></div><div className="h-2.5 rounded-full bg-slate-100"><div className={`h-full rounded-full ${i ? 'bg-teal-600' : 'bg-brand'}`} style={{ width: `${Math.max(0, n) / max * 100}%` }} /></div></div>)}</div>
}
function Recommendation({ app }: { app: Application }) {
  const [details, setDetails] = useState(false)
  const a = affordability(app)
  return <><Intro title="Your Personalized Loan Recommendation" desc={`Budget-based estimate for ${app.id} · Not a guarantee of approval.`} /><Notice>No model or lender decision is used in this calculation. It applies a synthetic 12% annual interest rate and a demo budget rule.</Notice><div className="my-5 grid gap-4 sm:grid-cols-3"><Metric title="Requested loan" value={money(app.amount)} detail="Synthetic application" icon="file"/><Metric title="Suggested affordable loan" value={money(a.suggested)} detail={a.suggested === app.amount ? 'Within demo budget' : a.suggested ? 'Below requested amount' : 'No affordable amount identified'} icon="target" color="teal"/><Metric title="Suggested tenure" value={`${app.tenure} months`} detail="Uses requested repayment term" icon="clock" color="violet"/></div><div className="grid gap-5 lg:grid-cols-2"><Card className="p-6"><Heading title="Loan Amount Comparison" /><Bars data={[['Requested loan', app.amount], ['Suggested loan', a.suggested]]} /></Card><Card className="p-6"><Heading title="Why This Recommendation?" /><p className="my-4 text-muted">After expenses and debt payments, your illustrative budget has <strong>{money(a.disposable)}</strong> left each month. The estimated monthly installment is <strong>{money(a.installment)}</strong>, or <strong>{a.disposable > 0 ? (a.installment / a.disposable * 100).toFixed(1) + '%' : 'not applicable'}</strong> of disposable income.</p><Button kind="secondary" onClick={() => setDetails(!details)}>{details ? 'Hide Detailed Calculation' : 'View Detailed Calculation'}</Button>{details && <div className="mt-4"><Notice>{money(app.income)} income − {money(app.expense)} expenses − {money(app.debt)} debt = {money(a.disposable)} disposable income. Cap: 36% of positive disposable income ({money(a.maxPayment)}). At 1% monthly interest for {app.tenure} months, the requested loan would cost {money(a.requestedPayment)}/month. The suggested principal is capped at the requested amount and rounded down where needed.</Notice></div>}</Card></div></>
}
function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const el = ref.current; el?.showModal(); return () => el?.close() }, [])
  return <dialog ref={ref} aria-labelledby="modal-title" onCancel={e => { e.preventDefault(); close() }} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border border-line bg-white p-6 text-ink shadow-xl backdrop:bg-slate-950/55"><div className="mb-4 flex items-center justify-between gap-3"><h2 id="modal-title" className="text-xl font-bold">{title}</h2><button aria-label="Close dialog" className="grid size-11 place-items-center rounded-lg hover:bg-slate-100" onClick={close}><Icon name="close" /></button></div>{children}</dialog>
}
function Landing({ enter, auth }: { enter: () => void; auth: (mode: string) => void }) {
  const items = [['activity', 'AI Assessment', 'Inspect dataset inputs and see an illustrative SHAP explanation.'], ['chain', 'Blockchain Security', 'Explore a local, hash-linked audit trail and see how changes are detected.'], ['layers', 'Smart Contracts', 'Walk through approval, simulated disbursement and repayment rules.'], ['folder', 'IPFS Storage', 'Preview content-addressed document storage without sending files to a network.']]
  return <div id="home"><header className="border-b border-line bg-white"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4"><Logo/><nav aria-label="Landing navigation" className="flex flex-wrap gap-x-5">{['Home', 'About', 'Features', 'How It Works', 'Security'].map(x => <a key={x} className="flex min-h-11 items-center font-medium text-muted hover:text-brand" href={`#${x.toLowerCase().replaceAll(' ', '-')}`}>{x}</a>)}</nav><Button onClick={() => auth('Login')}>Demo login</Button></div></header>
    <section id="about" className="bg-[#10243e] text-white"><div className="mx-auto grid max-w-7xl items-center gap-10 px-6 py-18 lg:grid-cols-[1.2fr_1fr] lg:py-25"><div><Badge>HACKATHON PROTOTYPE</Badge><h1 className="mt-5 max-w-3xl text-4xl font-bold leading-[1.09] tracking-[-0.05em] sm:text-6xl">Smarter Lending. Transparent Decisions. Trusted Finance.</h1><p className="mt-5 max-w-xl text-base leading-relaxed text-blue-100">Explore explainable credit-risk assessment, budget-based loan recommendations and a simulated blockchain-secured lending workflow.</p><div className="mt-7 flex flex-wrap gap-3"><Button onClick={() => auth('Register')}>Get Started <Icon name="arrow" size={16}/></Button><Button kind="secondary" onClick={enter}>Explore Platform</Button></div></div><div className="rounded-xl border border-blue-200/25 bg-white p-6 text-ink"><Heading title="Credit Intelligence Preview" desc="Synthetic demo · No model connected" aside={<Badge tone="amber">Medium Risk</Badge>}/><Gauge risk="Medium"/></div></div></section>
    <section id="features" className="mx-auto max-w-7xl px-6 py-14"><Intro title="A clearer picture of credit" desc="Explore the technology concepts behind the SmartLend demo."/><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{items.map(([icon, title, desc]) => <Card key={title} className="p-5"><div className="mb-4 grid size-11 place-items-center rounded-lg bg-blue-50 text-brand"><Icon name={icon}/></div><Heading title={title} desc={desc}/></Card>)}</div></section>
    <section id="how-it-works" className="mx-auto max-w-7xl px-6 pb-12"><Heading title="How It Works"/><div className="mt-4 grid gap-4 sm:grid-cols-3">{['Verify a demo identity', 'Apply with sample financials', 'Explore review and repayment'].map((s, i) => <Card key={s} className="flex items-center gap-3 p-5"><Badge>0{i + 1}</Badge><strong>{s}</strong></Card>)}</div></section>
    <section id="security" className="mx-auto max-w-7xl px-6 pb-12"><Notice><strong>Security and trust.</strong> All identities, transactions and contract actions are simulated. Do not enter private information or upload real financial documents.</Notice></section><footer className="border-t border-line bg-white px-6 py-6 text-center text-muted">SmartLend AI · Synthetic lending sandbox</footer></div>
}
function Auth({ mode, setMode, enter, onSession, back }: { mode: string; setMode: (s: string) => void; enter: (role: Role, name?: string, email?: string) => void; onSession: (s: Session) => void; back: () => void }) {
  const [role, setRole] = useState<Role>('Borrower')
  const [error, setError] = useState('')
  const register = mode === 'Register'
  const [busy, setBusy] = useState(false)
  async function signIn(action: () => Promise<Session>) {
    setBusy(true); setError('')
    try { onSession(await action()) } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    if (register && (data.get('password') !== data.get('confirm') || !String(data.get('name')).trim())) { setError('Enter a sample name and make sure the passwords match.'); return }
    if (connected) {
      void signIn(() => api(register ? '/auth/register' : '/auth/login', undefined, 'POST', { email: data.get('email'), password: data.get('password'), ...(register ? { name: data.get('name') } : {}) }))
    } else enter(role, register ? String(data.get('name')).trim() : undefined, String(data.get('email')))
  }
  return <main className="mx-auto max-w-lg px-5 py-10"><button onClick={back} className="mb-6 min-h-11 text-brand">← Back to home</button><Card className="p-6 sm:p-8"><Logo/><div className="mt-6"><Intro title={register ? 'Create a demo account' : 'Sign in to the demo'} desc={connected ? 'Use synthetic values only. Your account role is assigned on the server.' : 'Use synthetic values only. No account credentials are stored or checked.'} /></div><Notice>{connected ? 'New accounts are registered as Borrowers. Staff accounts are provisioned separately.' : 'Demo identity verification is completed in the borrower workspace.'}</Notice><form className="mt-5 grid gap-4" onSubmit={submit}>
    {register && <Field label="Full name"><input name="name" className={fieldClass} required placeholder="Sample name"/></Field>}
    <Field label="Demo email"><input name="email" type="email" className={fieldClass} required defaultValue={connected ? '' : 'aarav@example.test'}/></Field>
    <Field label="Demo password"><input name="password" type="password" className={fieldClass} minLength={connected ? (register ? 12 : 1) : 6} defaultValue={connected ? '' : 'demo1234'} required /></Field>
    {register && <Field label="Confirm demo password"><input name="confirm" type="password" className={fieldClass} minLength={connected ? 12 : 6} required /></Field>}
    {!connected && <Field label="Workspace role"><select className={fieldClass} value={role} onChange={e => setRole(e.target.value as Role)}>{['Borrower', 'Lender', 'Admin'].map(r => <option key={r}>{r}</option>)}</select></Field>}
    {error && <Notice kind="error">{error}</Notice>}<Button type="submit" disabled={busy}>{busy ? 'Connecting…' : register ? 'Create Account' : 'Login'}</Button>
    {connected && !register && <Button kind="secondary" disabled={busy} onClick={() => void signIn(() => walletAuth('login'))}>Sign in with MetaMask</Button>}
  </form><button className="mt-3 min-h-11 font-semibold text-brand" onClick={() => { setError(''); setMode(register ? 'Login' : 'Register') }}>{register ? 'Already have a demo account? Login' : 'Create Account'}</button></Card></main>
}
const groups: { title: string; fields: [keyof Form, string][] }[] = [
  { title: 'Personal demo profile', fields: [['name', 'Full name'], ['email', 'Email'], ['occupation', 'Occupation category'], ['employment', 'Employment type']] },
  { title: 'Financial information', fields: [['income', 'Monthly income (₹)'], ['expense', 'Monthly expenses (₹)'], ['debt', 'Existing monthly debt (₹)'], ['history', 'Repayment history'], ['stability', 'Income stability']] },
  { title: 'Loan information', fields: [['amount', 'Requested amount (₹)'], ['tenure', 'Tenure (months)'], ['purpose', 'Loan purpose']] },
  { title: 'Supporting documents', fields: [] },
]
function LoanForm({ form, setForm, savedDocs, setDocs, verified, go, save, submit, busy = false }: { form: Form; setForm: (f: Form) => void; savedDocs: string[]; setDocs: (f: string[]) => void; verified: boolean; go: (s: string) => void; save: () => void; submit: () => void; busy?: boolean }) {
  const [step, setStep] = useState(0)
  return <><Intro title="Apply for a Loan" desc="Complete this four-step application using synthetic information only."/><div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">{groups.map((g, i) => <div key={g.title} aria-current={i === step ? 'step' : undefined} className={`border-t-4 px-2 py-3 font-semibold ${i <= step ? 'border-brand text-brand' : 'border-line text-muted'}`}>{i + 1}. {g.title}</div>)}</div>
    {!verified && <div className="mb-4"><Notice>Verify a demo identity before submitting. <button className="min-h-11 font-semibold underline" onClick={() => go('identity')}>Go to identity verification</button></Notice></div>}
    <Card className="p-6"><Heading title={groups[step].title} desc={`Step ${step + 1} of ${groups.length}`} /><form className="mt-5" onSubmit={e => { e.preventDefault(); step < 3 ? setStep(step + 1) : submit() }}><div className="grid gap-4 sm:grid-cols-2">{groups[step].fields.map(([key, label]) => <Field key={key} label={label}><input className={fieldClass} required value={form[key]} type={key === 'email' ? 'email' : typeof form[key] === 'number' ? 'number' : 'text'} min={['amount', 'income', 'tenure'].includes(key) ? 1 : 0} max={key === 'tenure' ? 120 : undefined} onChange={e => setForm({ ...form, [key]: typeof form[key] === 'number' ? Number(e.target.value) : e.target.value })}/></Field>)}
    {step === 3 && ['Financial supporting document', 'Sample income proof', 'Additional supporting document'].map((label, i) => <Field key={label} label={label}><input className={fieldClass} type="file" onChange={e => { const files = [...savedDocs]; files[i] = e.target.files?.[0]?.name ?? ''; setDocs(files) }}/>{savedDocs[i] && <span className="break-all text-muted">{savedDocs[i]}</span>}</Field>)}</div>
    {step === 3 && <p className="mt-4 text-muted">{connected ? 'Sample file selections are not stored by the API.' : 'Optional. Only sample filenames are attached here; contents are not uploaded.'}</p>}<div className="mt-6 flex flex-wrap gap-3">{step > 0 && <Button kind="secondary" onClick={() => setStep(step - 1)}>Back</Button>}<Button kind="secondary" onClick={save}>Save Draft</Button><Button type="submit" disabled={busy || (step === 3 && !verified)}>{busy ? 'Saving…' : step < 3 ? 'Continue' : 'Submit Application'}<Icon name="arrow" size={16}/></Button></div></form></Card>
  </>
}
function Applications({ apps, select, fixed }: { apps: Application[]; select: (a: Application) => void; fixed?: Status }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [sort, setSort] = useState('Newest')
  const rows = apps.filter(a => (fixed ? a.status === fixed : filter === 'All' || a.status === filter) && `${a.id} ${a.name}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => sort === 'Largest amount' ? b.amount - a.amount : b.date.localeCompare(a.date))
  return <Card className="overflow-hidden"><div className="grid gap-3 p-5 sm:grid-cols-3"><Field label="Search applications"><input type="search" className={fieldClass} placeholder="Name or application ID" value={query} onChange={e => setQuery(e.target.value)}/></Field>{!fixed && <Field label="Status"><select className={fieldClass} value={filter} onChange={e => setFilter(e.target.value)}>{['All', 'Pending', 'Approved', 'Rejected'].map(s => <option key={s}>{s}</option>)}</select></Field>}<Field label="Sort by"><select className={fieldClass} value={sort} onChange={e => setSort(e.target.value)}><option>Newest</option><option>Largest amount</option></select></Field></div><Table columns={['Application ID', 'Borrower', 'Requested', 'Illustrative risk', 'Recommended', 'Date', 'Status', 'Action']} rows={rows.map(a => [<strong>{a.id}</strong>, a.name, money(a.amount), <Badge tone={tone(a.risk ?? '')}>{a.risk ?? 'Not assessed'}</Badge>, money(affordability(a).suggested), dateLabel(a.date), <Badge tone={tone(a.status)}>{a.status}</Badge>, <button className="min-h-11 whitespace-nowrap font-semibold text-brand" onClick={() => select(a)}>View Details</button>])}/></Card>
}
function Review({ app, decide, go, onAssess, busy = false }: { app: Application; decide: (status: Status, reason: string) => void; go: (s: string) => void; onAssess?: (id: string) => void; busy?: boolean }) {
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState<Status | null>(null)
  const [error, setError] = useState(false)
  const saved = app.riskAssessment
  const hasSavedPrediction = saved?.status === 'Completed' && !!saved.risk
  return <><Intro title={`Application Review · ${app.id}`} desc={`${app.name} · Submitted ${dateLabel(app.date)}`} actions={<Badge tone={tone(app.status)}>{app.status}</Badge>}/>
    <div className="grid gap-5 xl:grid-cols-2"><Card className="p-6"><Heading title="Borrower Demo Profile"/><dl className="mt-4 grid grid-cols-2 gap-4">{[['Name', app.name], ['Email', app.email], ['Employment', `${app.occupation} · ${app.employment}`], ['Identity', app.verified ? 'Demo verified' : 'Not verified'], ['Monthly income', money(app.income)], ['Monthly expenses', money(app.expense)], ['Existing monthly debt', money(app.debt)], ['Repayment history', app.history], ['Requested loan', money(app.amount)], ['Affordable amount', money(affordability(app).suggested)], ['Tenure', `${app.tenure} months`], ['Purpose', app.purpose]].map(([k, v]) => <div className="min-w-0" key={k}><dt className="text-muted">{k}</dt><dd className="mt-1 break-words font-semibold">{v}</dd></div>)}</dl><p className="mt-4 break-words"><strong>Supporting documents:</strong> {app.docs.join(', ') || 'No sample documents attached'}</p></Card>{hasSavedPrediction && saved.risk ? <Shap risk={saved.risk} explanations={saved.explanations} modelName={saved.model} /> : app.risk ? <Shap risk={app.risk}/> : <Card className="p-6"><Heading title="Risk Assessment" desc={saved ? `Assessment status: ${saved.status}. ${saved.error || 'No prediction has been recorded yet.'}` : 'No prediction or SHAP values are available for submitted applications. The model is not connected.'} aside={saved ? <Badge tone={tone(saved.status)}>{saved.status}</Badge> : undefined}/><div className="mt-4 flex flex-wrap gap-3">{onAssess && <Button kind="secondary" disabled={busy} onClick={() => onAssess(app.id)}>{busy ? 'Assessing…' : 'Retry AI Assessment'}</Button>}<button className="min-h-11 font-semibold text-brand" onClick={() => go('assessment')}>Explore illustrative scenarios</button></div></Card>}</div>
    <Card className="mt-5 p-6"><Heading title="Lender Decision" desc={hasSavedPrediction && saved.risk ? `${saved.risk} risk · ${saved.probabilityPercent ?? 0}% predicted probability (${saved.model || 'ML model'}), statistical estimate only.` : app.risk ? `${app.risk} risk · ${scenarios[app.risk].probability}% illustrative probability, not measured by a model.` : 'Record a simulated decision and explain the reason.'}/>{app.status === 'Pending' ? <><div className="my-4"><Field label="Decision reason (required)"><textarea value={reason} onChange={e => { setReason(e.target.value); setError(false) }} placeholder="Explain the simulated decision" className={fieldClass}/></Field></div>{error && <Notice kind="error">Enter a decision reason to continue.</Notice>}<div className="mt-3 flex flex-wrap gap-3">{(['Approved', 'Rejected'] as Status[]).map(s => <Button key={s} kind={s === 'Rejected' ? 'danger' : 'primary'} onClick={() => reason.trim() ? setPending(s) : setError(true)}>{s === 'Approved' ? 'Approve Loan' : 'Reject Loan'}</Button>)}</div></> : <div className="mt-4 space-y-3"><p>{app.reason ?? 'Sample decision already recorded.'}</p>{app.status === 'Approved' && <Button onClick={() => go('contract')}>Open Smart Contract</Button>}</div>}</Card>
    {pending && <Modal title={`Confirm ${pending === 'Approved' ? 'approval' : 'rejection'}`} close={() => setPending(null)}><p className="mb-5 break-words text-muted">Decision for {app.id}: {reason}</p><div className="flex flex-wrap gap-3"><Button kind="secondary" onClick={() => setPending(null)}>Cancel</Button><Button disabled={busy} onClick={() => { decide(pending, reason.trim()); setPending(null) }}>Confirm decision</Button></div></Modal>}
  </>
}
type LedgerEvent = typeof initialEvents[number]
function Ledger({ events, setEvents, readOnly }: { events: LedgerEvent[]; setEvents: (e: LedgerEvent[]) => void; readOnly: boolean }) {
  const [message, setMessage] = useState('')
  const [focus, setFocus] = useState<number | null>(null)
  const invalid = events.filter((_, i) => !integrity(events, i).valid)
  const selected = focus === null ? null : events[focus]
  const compare = focus === null ? null : integrity(events, focus)
  function tamper() { const i = events.length - 1; if (i < 0) return; setEvents(events.map((e, j) => i === j ? { ...e, action: e.action + ' [modified]' } : e)); setFocus(i); setMessage('') }
  return <><Intro title="Blockchain Explorer" desc="Inspect a simulated hash-linked ledger. No Ethereum network is connected." actions={<div className="flex flex-wrap gap-2"><Button kind="secondary" onClick={() => { setMessage(invalid.length ? `${invalid.length} record(s) failed verification.` : `All ${events.length} records verified.`); setFocus(invalid.length ? events.indexOf(invalid[0]) : null) }}>Verify All Records</Button>{!readOnly && <Button onClick={tamper}>Simulate Record Tampering</Button>}</div>}/>
    {invalid.length > 0 && <Notice kind="error"><strong>INTEGRITY VERIFICATION FAILED – RECORD MODIFICATION DETECTED.</strong></Notice>}{message && <div className="mt-3"><Notice kind={invalid.length ? 'error' : 'success'}>{message}</Notice></div>}
    <div className="my-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Metric title="Recorded events" value={events.length} detail="Local demo ledger" icon="layers"/><Metric title="Verified records" value={events.length - invalid.length} detail="Intact hash links" icon="shield" color="teal"/><Metric title="Modified record alerts" value={invalid.length} detail="Integrity mismatches" icon="info" color="amber"/><Metric title="Latest block number" value={events.at(-1)?.id ?? '—'} detail="Simulated sequence ID" icon="chain" color="violet"/></div>
    {selected && compare && <div className="mb-5"><Notice kind={compare.valid ? 'success' : 'error'}><strong>Record #{selected.id} {compare.valid ? 'verified' : 'failed verification'}.</strong> Stored original hash: <code>{selected.hash}</code> · Recomputed hash: <code>{compare.computed}</code></Notice></div>}
    <Card className="overflow-hidden"><div className="p-5"><Heading title="Transaction History"/></div><Table columns={['Transaction ID', 'Loan ID', 'Event type', 'Timestamp', 'Previous hash', 'Current hash', 'Verification', 'Action']} rows={events.map((e, i) => [`#${e.id}`, e.loan, e.action, stamp(e.date), <code>{e.prev}</code>, <code>{e.hash}</code>, integrity(events, i).valid ? <Badge tone="green">Intact</Badge> : <Badge tone="red">Modified</Badge>, <button className="min-h-11 font-semibold text-brand" onClick={() => { setFocus(i); setMessage('') }}>Verify Record</button>]).reverse()}/></Card>
  </>
}
type DemoDoc = { id: string; name: string; type: string; size: number; date: string; hash: string; bytes: string; file?: File }
const firstBytes = 'SmartLend demo agreement for SL-1038. No actual lending or legal terms.'
const initialDoc: DemoDoc = { id: `demo-cid-${demoHash(firstBytes).slice(2)}`, name: 'Demo Loan Agreement.txt', type: 'Loan agreement · text/plain', size: new Blob([firstBytes]).size, date: dateAt(-14), hash: demoHash(firstBytes), bytes: firstBytes }
function Documents({ docs, setDocs }: { docs: DemoDoc[]; setDocs: (docs: DemoDoc[]) => void }) {
  const [file, setFile] = useState<File>()
  const [kind, setKind] = useState('Loan agreement')
  const [result, setResult] = useState<{ ok: boolean; text: string; download?: DemoDoc }>()
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(false)
  const [integrities, setIntegrities] = useState<Record<string, boolean>>({})
  async function upload() {
    if (!file) return
    if (file.size > 5_000_000) { setResult({ ok: false, text: 'Choose a synthetic file smaller than 5 MB.' }); return }
    setBusy(true)
    try {
      const bytes = Array.from(new Uint8Array(await file.arrayBuffer()), b => String.fromCharCode(b)).join('')
      const hash = demoHash(bytes)
      const id = `demo-cid-${hash.slice(2)}`
      if (!docs.some(d => d.id === id)) setDocs([...docs, { id, hash, bytes, file, type: `${kind} · ${file.type || 'Unknown format'}`, name: file.name, size: file.size, date: dateAt() }])
      setResult({ ok: true, text: `Stored in this browser session. Demo content identifier: ${id}` })
    } catch { setResult({ ok: false, text: 'Unable to read the selected sample file.' }) } finally { setBusy(false) }
  }
  function download(d: DemoDoc) {
    const url = URL.createObjectURL(d.file ?? new Blob([d.bytes], { type: 'text/plain' }))
    const a = document.createElement('a'); a.href = url; a.download = d.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <><Intro title="IPFS Document Management" desc="Preview content-addressed storage with sample files. No IPFS node is connected."/><Notice>Do not choose real documents. This prototype keeps files in memory for this session only.</Notice><Card className="my-5 p-5"><Heading title="Upload a Demo Document"/><div className="mt-4 grid gap-4 sm:grid-cols-2"><Field label="Document category"><select className={fieldClass} value={kind} onChange={e => setKind(e.target.value)}><option>Loan agreement</option><option>Supporting document</option></select></Field><Field label="Select sample file"><input type="file" className={fieldClass} onChange={e => setFile(e.target.files?.[0])}/></Field></div><div className="mt-4 flex flex-wrap items-center gap-4"><Button disabled={!file || busy} onClick={upload}><Icon name="upload" size={16}/>{busy ? 'Reading sample file…' : 'Upload to IPFS (Demo)'}</Button><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={fail} onChange={e => setFail(e.target.checked)}/> Simulate retrieval or integrity failure</label></div></Card>
    {result && <div className="mb-5"><Notice kind={result.ok ? 'success' : 'error'}>{result.text}{result.download && <button className="ml-2 min-h-11 font-semibold underline" onClick={() => download(result.download!)}>Download sample</button>}</Notice></div>}
    <Card className="overflow-hidden"><Table columns={['Document', 'Type and size', 'Uploaded', 'Demo CID', 'Verification', 'Actions']} rows={docs.map(d => [<strong className="break-words">{d.name}</strong>, `${d.type} · ${Math.max(.1, d.size / 1024).toFixed(1)} KB`, stamp(d.date), <code>{d.id}</code>, integrities[d.id] === undefined ? <Badge tone="slate">Not checked</Badge> : <Badge tone={integrities[d.id] ? 'green' : 'red'}>{integrities[d.id] ? 'Verified' : 'Failed'}</Badge>, <div className="grid min-w-36"><button className="min-h-11 text-left font-semibold text-brand" onClick={() => setResult(fail ? { ok: false, text: `Simulated retrieval failure for ${d.id}.` } : { ok: true, text: `Retrieved ${d.name} from session memory.`, download: d })}>Retrieve Document</button><button className="min-h-11 text-left font-semibold text-brand" onClick={() => { const readHash = demoHash(d.bytes + (fail ? ' simulated change' : '')); setIntegrities({ ...integrities, [d.id]: d.hash === readHash }); setResult({ ok: d.hash === readHash, text: `Original hash: ${d.hash} · Retrieved hash: ${readHash} · ${d.hash === readHash ? 'Integrity verified' : 'Verification failed'}.` }) }}>Verify Document Integrity</button></div>])}/></Card>
  </>
}
function Contract({ app, apps, select, events, change, go, onDisburse, busy }: { app: Application; apps: Application[]; select: (id: string) => void; events: LedgerEvent[]; change: (a: Application, event: string, ok?: boolean) => void; go: (s: string) => void; onDisburse?: (id: string) => void; busy?: boolean }) {
  const [payment, setPayment] = useState(5000)
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>()
  const steps = ['Application Submitted', 'Lender Approval', 'Disbursement Condition Verified', 'Simulated Disbursement', 'Repayment Initiated', 'Repayment Updated', 'Loan Completed']
  const stage = app.disbursed ? app.outstanding === 0 ? 7 : app.repayments.length ? 6 : 4 : app.status === 'Approved' ? 3 : 1
  function fail(text: string) { setNotice({ ok: false, text }); change(app, text, false) }
  function disburse() {
    if (app.status !== 'Approved' || !app.verified) { fail('Disbursement failed: lender approval and verified demo identity are required.'); return }
    if (app.disbursed) { fail('Disbursement failed: this loan was already disbursed.'); return }
    change({ ...app, disbursed: app.approved, outstanding: app.approved }, 'Simulated disbursement')
    setNotice({ ok: true, text: `Simulated disbursement of ${money(app.approved)} recorded.` })
  }
  function repay(amount: number) {
    if (!app.disbursed || amount <= 0 || amount > app.outstanding) { fail(!app.disbursed ? 'Repayment failed: loan has not been disbursed.' : 'Repayment failed: amount must be positive and not exceed the outstanding balance.'); return }
    change({ ...app, outstanding: app.outstanding - amount, repayments: [...app.repayments, { amount, date: dateAt() }] }, app.outstanding === amount ? 'Loan completed' : 'Repayment updated')
    setNotice({ ok: true, text: `Simulated repayment of ${money(amount)} recorded.` })
  }
  return <><Intro title="Smart Contract Loan Lifecycle" desc="Demonstrate contract rules without deploying code or moving funds." actions={<Field label="Demo loan"><select className={fieldClass} value={app.id} onChange={e => { select(e.target.value); setNotice(undefined) }}>{apps.map(a => <option key={a.id} value={a.id}>{a.id} · {a.status}</option>)}</select></Field>}/>
    <Card className="p-5"><Heading title="Loan Lifecycle" aside={<Badge tone={tone(app.status)}>{app.status}</Badge>}/><ol className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{steps.map((s, i) => <li key={s} className={`flex items-center gap-2 rounded-lg border px-3 py-3 ${i < stage ? 'border-teal-200 bg-teal-50 text-teal-900' : 'border-line text-muted'}`}><span className="grid size-6 shrink-0 place-items-center rounded-full bg-white font-semibold">{i < stage ? <Icon name="check" size={15}/> : i + 1}</span>{s}</li>)}</ol></Card>
    <div className="my-5 grid gap-4 sm:grid-cols-3"><Metric title="Approved amount" value={money(app.approved)} detail={`Loan ${app.id}`} icon="file"/><Metric title="Disbursed amount" value={money(app.disbursed)} detail="No funds transferred" icon="wallet" color="violet"/><Metric title="Outstanding balance" value={money(app.outstanding)} detail="Simulated principal balance" icon="target" color="teal"/></div>
    <Card className="p-5"><Heading title="Transaction Controls" desc={onDisburse ? 'MongoDB-backed simulation. No contract is deployed and borrowers record their own repayments.' : `Demo contract address: ${demoHash(app.id)} · Simulated principal only`}/><div className="my-4 flex flex-wrap items-end gap-3"><Button kind="secondary" disabled={app.status !== 'Pending'} onClick={() => go('review')}>Approve Loan</Button><Button disabled={busy || (!!onDisburse && (app.status !== 'Approved' || !!app.disbursed))} onClick={() => onDisburse ? onDisburse(app.id) : disburse()}>Simulate Disbursement</Button>{!onDisburse && <><form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); repay(payment) }}><Field label="Repayment amount (₹)"><input type="number" min={1} required className={`${fieldClass} sm:w-36`} value={payment} onChange={e => setPayment(Number(e.target.value))}/></Field><Button type="submit">Make Repayment</Button></form><Button kind="secondary" onClick={() => app.disbursed ? repay(app.outstanding + 1) : app.status === 'Approved' ? fail('Invalid transaction rejected: repayment requires disbursement.') : disburse()}>Test Invalid Transaction</Button></>}</div>{notice && <Notice kind={notice.ok ? 'success' : 'error'}>{notice.text}</Notice>}</Card>
    <Card className="mt-5 overflow-hidden"><div className="p-5"><Heading title="Contract Event History" aside={<Button kind="secondary" onClick={() => go('ledger')}>Open Blockchain Explorer</Button>}/></div><Table columns={['Event', 'Timestamp', 'Status']} rows={events.filter(e => e.loan === app.id).slice().reverse().map(e => [e.action, stamp(e.date), <Badge tone={e.ok ? 'green' : 'red'}>{e.ok ? 'Recorded' : 'Failed'}</Badge>])}/></Card>
  </>
}
function Reports({ apps }: { apps: Application[] }) {
  const recent = Array.from({ length: 4 }, (_, i) => { const start = -7 * (3 - i); return { label: i === 3 ? 'Last 7 days' : `${-start + 7}–${-start + 1} days ago`, count: apps.filter(a => Math.max(0, Math.floor((Date.now() - new Date(a.date).getTime()) / 86400000)) >= -start && Math.floor((Date.now() - new Date(a.date).getTime()) / 86400000) < -start + 7).length } })
  const disbursed = apps.filter(a => a.disbursed > 0)
  const summary = [
    { title: 'Risk Category Distribution', rows: (['Low', 'Medium', 'High', 'Not assessed'] as const).map(label => ({ label, count: apps.filter(a => (a.risk ?? 'Not assessed') === label).length })) },
    { title: 'Application Trends', rows: recent },
    { title: 'Approval and Rejection', rows: ['Approved', 'Rejected', 'Pending'].map(label => ({ label, count: apps.filter(a => a.status === label).length })) },
    { title: 'Repayment Completion', rows: [{ label: 'Completed', count: disbursed.filter(a => !a.outstanding).length }, { label: 'In progress', count: disbursed.filter(a => a.outstanding > 0).length }] },
  ]
  return <><Intro title="Reports & Model Evaluation" desc="Review activity from the demo workspace and see what will be measured once a model is connected."/><Notice>No fitted model, held-out predictions or labels are available here. Metrics and the confusion matrix are intentionally left blank.</Notice><div className="my-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[['Precision','Of flagged borrowers, how many had serious delinquency'], ['Recall','Of actual serious delinquencies, how many were flagged'], ['F1-score','Harmonic mean of precision and recall'], ['ROC-AUC','Discrimination across classification thresholds']].map(([title, detail]) => <Metric key={title} title={title} value="—" detail={detail} icon="chart"/>)}</div>
    <div className="grid gap-5 sm:grid-cols-2">{summary.map(g => <Card key={g.title} className="p-5"><Heading title={g.title} desc="Synthetic application data"/><div className="mt-4 grid gap-3">{g.rows.map((r, i) => <div key={r.label}><div className="mb-1 flex justify-between gap-3"><span>{r.label}</span><strong>{r.count}</strong></div><div className="h-2 rounded-full bg-slate-100"><div className={`h-full rounded-full ${i % 2 ? 'bg-teal-600' : 'bg-brand'}`} style={{ width: `${100 * r.count / Math.max(1, ...g.rows.map(x => x.count))}%` }}/></div></div>)}</div></Card>)}</div>
    <Card className="mt-5 overflow-hidden"><div className="p-5"><Heading title="Confusion Matrix" desc="Target: SeriousDlqin2yrs · Awaiting held-out evaluation"/></div><Table columns={['Actual outcome', 'Predicted 0', 'Predicted 1']} rows={[[ 'Actual 0 · No serious delinquency', '—', '—' ], ['Actual 1 · Serious delinquency', '—', '—']]}/></Card>
  </>
}
type DemoUser = { name: string; email: string; role: Role; enabled: boolean }
const initialUsers: DemoUser[] = [{ name: sample.name, email: sample.email, role: 'Borrower', enabled: true }, { name: 'Meera Patel', email: 'meera@example.test', role: 'Borrower', enabled: true }, { name: 'Priya Rao', email: 'priya@example.test', role: 'Lender', enabled: true }, { name: 'Rohan Mehta', email: 'rohan@example.test', role: 'Admin', enabled: true }]
const statusCards = (apps: Application[]) => ['Pending', 'Approved', 'Rejected'].map(s => [s, apps.filter(a => a.status === s).length] as const)
function WorkspaceOverview({ role, apps, events, users, docCount, go, open }: { role: Role; apps: Application[]; events: LedgerEvent[]; users: DemoUser[]; docCount: number; go: (s: string) => void; open: (a: Application) => void }) {
  const last = apps[0]
  const outstanding = apps.reduce((n, a) => n + a.outstanding, 0)
  const disbursed = apps.reduce((n, a) => n + a.disbursed, 0)
  const data: [string, ReactNode, string][] = role === 'Admin' ? [['Registered demo users', users.length, 'users'], ['Borrowers', users.filter(u => u.role === 'Borrower').length, 'user'], ['Lenders', users.filter(u => u.role === 'Lender').length, 'user'], ['Loan applications', apps.length, 'file'], ['Successful events', events.filter(e => e.ok).length, 'check'], ['Failed transactions', events.filter(e => !e.ok).length, 'info'], ['Demo IPFS documents', docCount, 'folder'], ['Ledger integrity', <span className="text-lg">{events.every((_, i) => integrity(events, i).valid) ? 'Verified' : 'Alert'}</span>, 'chain']] : [['Total applications', apps.length, 'file'], ...statusCards(apps).filter(([s]) => role === 'Lender' || s !== 'Rejected').map(([s, n]): [string, ReactNode, string] => [`${s} applications`, n, s === 'Pending' ? 'clock' : 'shield']), [role === 'Borrower' ? 'Outstanding balance' : 'Simulated disbursement', money(role === 'Borrower' ? outstanding : disbursed), 'wallet']]
  return <><Intro title={`${role === 'Admin' ? 'Administrator' : role} Dashboard`} desc={role === 'Borrower' ? 'Track your synthetic applications, credit insights and repayments.' : 'Monitor lending operations and activity in this demo workspace.'} actions={<Button onClick={() => go(role === 'Borrower' ? 'apply' : role === 'Lender' ? 'applications' : 'users')}>{role === 'Borrower' ? 'Apply for New Loan' : role === 'Lender' ? 'View Applications' : 'Manage Demo Users'} <Icon name="arrow" size={16}/></Button>}/>
    <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{data.map(([title, value, icon], i) => <Metric key={title} title={title} value={value} detail="Demo workspace" icon={icon} color={['blue', 'amber', 'teal', 'violet'][i % 4]}/>)}</div>
    {role === 'Lender' ? <Applications apps={apps} select={open}/> : <div className="grid gap-5 lg:grid-cols-2">{role === 'Borrower' && last && <Card className="p-5"><Heading title="Latest Application" aside={<Badge tone={tone(last.status)}>{last.status}</Badge>}/><p className="mt-3">{last.id} · {money(last.amount)} · {dateLabel(last.date)}</p><p className="mt-2 text-muted">Risk scenario: {last.risk ?? 'Not assessed'}</p><div className="my-5 border-t border-line pt-4"><Heading title="Repayment Overview" desc={`${money(disbursed - outstanding)} repaid of ${money(disbursed)} in simulated principal.`}/><Bars data={[['Outstanding principal', outstanding], ['Repaid principal', disbursed - outstanding]]}/></div><Button onClick={() => go('loans')}>Track My Loans</Button></Card>}<Card className="p-5"><Heading title="Recent Activity" desc="Events recorded during the lending demo"/><ol className="mt-4 space-y-4">{events.slice(-6).reverse().map(e => <li key={e.id} className="flex gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-brand"><Icon name={e.ok ? 'history' : 'info'} size={17}/></span><div><strong>{e.action}</strong><p className="mt-1 text-muted">{e.loan} · {stamp(e.date)}</p></div></li>)}</ol></Card></div>}
  </>
}
function PaymentForm({ app, pay }: { app: Application; pay: (id: string, amount: number, requestId: string) => Promise<void> }) {
  const [amount, setAmount] = useState(app.schedule?.nextDueAmount || app.outstanding)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const attempt = useRef<{ amount: number; id: string } | null>(null)
  return <form className="mt-4 grid gap-3" onSubmit={async e => {
    e.preventDefault(); setError(''); setBusy(true)
    if (attempt.current?.amount !== amount) attempt.current = { amount, id: crypto.randomUUID() }
    try { await pay(app.id, amount, attempt.current.id); attempt.current = null } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }}><Field label="Simulated payment amount (₹)"><input className={fieldClass} type="number" min={1} max={app.outstanding} required value={amount} onChange={e => setAmount(Number(e.target.value))}/></Field>{error && <Notice kind="error">{error}</Notice>}<Button type="submit" disabled={busy}>{busy ? 'Recording…' : 'Record Demo Payment'}</Button></form>
}
function Tracking({ apps, repayments, go, pay }: { apps: Application[]; repayments: boolean; go: (s: string) => void; pay?: (id: string, amount: number, requestId: string) => Promise<void> }) {
  const active = apps.filter(a => a.status === 'Approved')
  const entries = active.flatMap(a => a.repayments.map(r => ({ ...r, id: a.id }))).sort((a, b) => b.date.localeCompare(a.date))
  return <><Intro title={repayments ? 'Repayment History' : 'My Loans'} desc="Track your synthetic loan balances and repayment timeline." actions={<Button kind="secondary" onClick={() => go(pay ? 'support' : 'ledger')}>{pay ? 'Customer Care' : 'View Blockchain Records'}</Button>}/>
    {pay && <div className="mb-5"><Notice>Payments are simulated and reduce principal only. Your in-app reminders show the earliest unpaid installment and the amount remaining through this month, including overdue amounts. Dates use UTC.</Notice></div>}
    {!repayments && <div className="mb-5 grid gap-4 sm:grid-cols-2">{active.map(a => {
      const progress = a.disbursed ? 100 * (a.disbursed - a.outstanding) / a.disbursed : 0
      const s = a.schedule
      const due = s?.nextDueDate ? s.nextDueDate.slice(0, 10) : !pay && a.outstanding ? dateLabel(new Date(new Date(a.repayments.at(-1)?.date ?? a.date).getTime() + 30 * 86400000).toISOString()) : '—'
      const rows = [['Approved amount', money(a.approved)], ['Disbursed amount', money(a.disbursed)], ['Outstanding amount', money(a.outstanding)], ['Next simulated due', due],
        ...(s ? [['Paid this month', money(s.paidThisMonth)], ['Remaining through this month', money(s.remainingThisMonth)]] : [])]
      return <Card key={a.id} className="p-5"><Heading title={a.id} aside={<Badge tone="green">{a.disbursed ? a.outstanding ? 'Disbursed' : 'Completed' : 'Approved'}</Badge>}/>
        <dl className="my-4 grid gap-2">{rows.map(([label, amount]) => <div key={label} className="flex justify-between gap-2"><dt className="text-muted">{label}</dt><dd className="font-semibold">{amount}</dd></div>)}</dl>
        {s?.nextDueDate && <div className="mb-4"><Notice kind={s.overdue ? 'error' : 'info'}>{s.overdue ? 'Overdue installment' : 'Payment reminder'}: {money(s.nextDueAmount)} due {due} (UTC).</Notice></div>}
        <p className="mb-2">{progress.toFixed(0)}% repaid</p><div className="h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-600" style={{ width: `${progress}%` }}/></div>
        {pay && a.outstanding > 0 && <PaymentForm app={a} pay={pay}/>}
      </Card>
    })}{!active.length && <Card className="p-5"><Heading title="No approved loans yet" desc="Approved loans will appear here after a lender reviews your demo application."/><div className="mt-4"><Button onClick={() => go('apply')}>Start an Application</Button></div></Card>}</div>}
    <Card className="overflow-hidden"><div className="p-5"><Heading title="Completed Repayments"/></div><Table columns={['Loan ID', 'Date', 'Amount', 'Status']} rows={entries.map(e => [e.id, stamp(e.date), money(e.amount), <Badge tone="green">Recorded</Badge>])}/></Card></>
}
function Support({ token, admin }: { token: string; admin: boolean }) {
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function refresh(before?: string) {
    setBusy(true); setError('')
    try {
      const data = await api<{ tickets: Ticket[]; nextBefore: string | null }>(`/support${before ? '?before=' + encodeURIComponent(before) : ''}`, token)
      setTickets(previous => before ? [...previous, ...data.tickets] : data.tickets); setCursor(data.nextBefore)
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  useEffect(() => { void refresh() }, [token])
  async function send(e: FormEvent<HTMLFormElement>, ticket?: Ticket) {
    e.preventDefault(); setBusy(true); setError('')
    const form = e.currentTarget
    const body = Object.fromEntries(new FormData(form))
    try {
      const data = await api<{ ticket: Ticket }>(ticket ? `/support/${ticket.id}/reply` : '/support', token, ticket ? 'PATCH' : 'POST', body)
      setTickets(list => ticket ? list.map(t => t.id === ticket.id ? data.ticket : t) : [data.ticket, ...list]); form.reset()
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  return <><Intro title="Customer Care" desc={admin ? 'Review and answer borrower support tickets.' : 'Send a support ticket and check here for a response.'} actions={<Button kind="secondary" disabled={busy || !token} onClick={() => void refresh()}>Refresh Tickets</Button>}/>
    {!token ? <Notice>Customer care tickets are available in the connected workspace. Never share passwords or banking details.</Notice> : <>
    {error && <div className="mb-4"><Notice kind="error">{error}</Notice></div>}{busy && <p role="status" className="mb-4 text-muted">Updating support tickets…</p>}
    {!admin && <Card className="mb-5 p-5"><Heading title="Open a Ticket" desc="Keep your message free of personal or banking information."/><form className="mt-4 grid gap-3" onSubmit={e => void send(e)}><Field label="Subject"><input name="subject" required maxLength={120} className={fieldClass}/></Field><Field label="How can we help?"><textarea name="message" required maxLength={2000} className={fieldClass}/></Field><div><Button type="submit" disabled={busy}>Send Support Ticket</Button></div></form></Card>}
    <div className="grid gap-4">{tickets.map(t => <Card key={t.id} className="p-5"><Heading title={t.subject} desc={dateLabel(t.createdAt)} aside={<Badge tone={t.reply ? 'green' : 'amber'}>{t.reply ? 'Answered' : 'Open'}</Badge>}/><p className="my-3 whitespace-pre-wrap break-words">{t.message}</p>{t.reply ? <Notice><strong>Customer care: </strong>{t.reply}</Notice> : admin && <form className="grid gap-2" onSubmit={e => void send(e, t)}><Field label="Response"><textarea name="reply" maxLength={2000} required className={fieldClass}/></Field><div><Button type="submit" disabled={busy}>Send Response</Button></div></form>}</Card>)}</div>
    {!tickets.length && !busy && !error && <Card className="p-5"><Heading title="No tickets yet"/></Card>}{cursor && <div className="mt-4"><Button kind="secondary" disabled={busy} onClick={() => void refresh(cursor)}>Load More Tickets</Button></div>}</>}</>
}
const knownPages = ['overview', 'profile', 'identity', 'apply', 'assessment', 'recommendation', 'loans', 'repayments', 'ledger', 'documents', 'settings', 'applications', 'approved', 'rejected', 'review', 'contract', 'reports', 'users', 'home', 'login', 'register', 'support']
function pageFromHash() { const hash = window.location.hash.slice(1); return knownPages.includes(hash) ? hash : 'assessment' }
export default function App() {
  const [page, setPage] = useState(pageFromHash)
  const [role, setRole] = useState<Role>('Borrower')
  const [risk, setRisk] = useState<Risk>('Medium')
  const [sessionDate] = useState(dateAt)
  const [scenarioDate, setScenarioDate] = useState(sessionDate)
  const [apps, setApps] = useState(connected ? [] : initialApps)
  const [appId, setAppId] = useState('SL-1042')
  const [events, setEvents] = useState(initialEvents)
  const [docs, setDocs] = useState([initialDoc])
  const [users, setUsers] = useState(initialUsers)
  const [form, setForm] = useState(sample)
  const [profile, setProfile] = useState({ name: sample.name, email: sample.email })
  const [activeUser, setActiveUser] = useState(initialUsers[0])
  const [formDocs, setFormDocs] = useState<string[]>([])
  const [identity, setIdentity] = useState('Pending')
  const [badCredential, setBadCredential] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [switcher, setSwitcher] = useState(false)
  const [toast, setToast] = useState('')
  const [session, setSession] = useState<Session | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [apiError, setApiError] = useState('')
  const token = session?.accessToken
  const main = useRef<HTMLElement>(null)
  const app = apps.find(a => a.id === appId) ?? apps[0]
  const myApps = apps.filter(a => a.email === profile.email)
  const draft: Application = { ...form, id: 'Demo draft', date: sessionDate, status: 'Pending', approved: 0, disbursed: 0, outstanding: 0, repayments: [], docs: [], verified: false }
  const borrowerApp = myApps.find(a => a.id === appId) ?? myApps[0] ?? draft
  const selectedApp = role === 'Borrower' ? borrowerApp : app && role !== 'Auditor' ? app : draft
  useEffect(() => {
    const onHash = () => { if (!window.location.hash || knownPages.includes(window.location.hash.slice(1))) { setPage(pageFromHash()); setToast(''); window.scrollTo(0, 0) } }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  function go(next: string) {
    setPage(next); setToast(''); setDrawer(false); setApiError('')
    window.history.pushState(null, '', `#${next}`)
    window.scrollTo(0, 0)
    requestAnimationFrame(() => main.current?.focus({ preventScroll: true }))
  }
  function signOut() {
    setSession(null); setApps([]); setAppId(''); setSwitcher(false)
    setRole('Borrower'); setActiveUser(initialUsers[0]); setForm(sample); setProfile({ name: sample.name, email: sample.email }); setFormDocs([]); setIdentity('Pending')
    go('login')
  }
  function onSession(s: Session) {
    const { user } = s
    setSession(s); setApps([]); setAppId(''); setRole(user.role); setActiveUser({ ...user, enabled: true })
    setProfile({ name: user.name, email: user.email }); setForm({ ...sample, name: user.name, email: user.email }); setFormDocs([]); go('overview')
  }
  function applyApiError(e: unknown) {
    if (e instanceof RequestError && e.status === 401) { signOut(); setToast('Your session expired. Sign in again.'); return }
    setApiError(errorText(e))
  }
  useEffect(() => {
    if (!token) return
    let ignore = false
    setLoading(true); setApiError('')
    loadLoans(token).then(rows => { if (!ignore) setApps(rows) }, e => { if (!ignore) applyApiError(e) }).finally(() => { if (!ignore) setLoading(false) })
    return () => { ignore = true; setLoading(false) }
  }, [token])
  async function updateLoan(path: string, method: string, body: object | undefined, message: string, next?: string) {
    if (!token) return
    setBusy(true); setApiError('')
    try {
      const { loan } = await api<{ loan: Application }>(path, token, method, body)
      const updated = toApp(loan)
      setApps(list => list.some(a => a.id === updated.id) ? list.map(a => a.id === updated.id ? updated : a) : [updated, ...list])
      setAppId(updated.id)
      if (next) go(next)
      setToast(message)
    } catch (e) { applyApiError(e); throw e } finally { setBusy(false) }
  }
  function viewRisk(r: Risk) { setRisk(r); setScenarioDate(dateAt()) }
  function enter(r: Role, name?: string, email?: string) {
    const defaultUser = users.find(u => u.role === r && u.enabled) ?? initialUsers.find(u => u.role === r)!
    const found = users.find(u => u.email === email && u.role === r)
    if (found && !found.enabled) { setToast('That demo user has been disabled in User Management.'); return }
    const user = { role: r, name: name ?? found?.name ?? defaultUser.name, email: email ?? defaultUser.email, enabled: true }
    if (name) setUsers(list => [...list.filter(u => !(u.email === user.email && u.role === r)), user])
    if (r === 'Borrower' && (name || email)) { setProfile({ name: user.name, email: user.email }); setForm({ ...sample, name: user.name, email: user.email }); setFormDocs([]); setIdentity('Pending') }
    setActiveUser(r === 'Borrower' && !email ? { ...user, ...profile } : user); setRole(r); go('overview')
  }
  function change(a: Application, event: string, ok = true) { setApps(list => list.map(item => item.id === a.id ? a : item)); setEvents(list => addEvent(list, a.id, event, ok)) }
  function submit() {
    if (connected) { void updateLoan('/loans', 'POST', appPayload(form), 'Application saved. Your budget-based estimate is ready.', 'recommendation').catch(() => {}); return }
    const a: Application = { ...form, id: `SL-${1043 + apps.length - initialApps.length}`, date: dateAt(), status: 'Pending', verified: identity === 'Verified', docs: formDocs.filter(Boolean), approved: 0, disbursed: 0, outstanding: 0, repayments: [] }
    setApps(list => [a, ...list]); setAppId(a.id); setEvents(list => addEvent(list, a.id, 'Application submitted')); go('assessment'); setToast(`Application ${a.id} submitted. The assessment shows synthetic scenarios, not a prediction for this application.`)
  }
  function open(a: Application) { setAppId(a.id); if (a.risk) viewRisk(a.risk); go('review') }
  const supportLink: [string, string, string] = ['Customer Care', 'info', 'support']
  const links = role === 'Borrower' || role === 'Admin' ? [...navs[role].slice(0, -1), [...navs[role].at(-1)!, supportLink]] : navs[role]
  const restricted = role === 'Borrower' ? ['applications', 'approved', 'rejected', 'review', 'contract', 'users'] : role === 'Lender' ? ['users', 'identity', 'apply', 'profile', 'loans', 'repayments', 'support'] : role === 'Auditor' ? knownPages.filter(p => !['overview', 'ledger', 'reports'].includes(p)) : ['identity', 'apply', 'profile', 'loans', 'repayments']
  const current = restricted.includes(page) ? 'overview' : page
  const label = links.flat().find(l => l[2] === current)?.[0] ?? ({ review: 'Application Review', reports: 'Model Evaluation', recommendation: 'Loan Recommendations' } as Record<string, string>)[current] ?? 'Workspace'
  if (page === 'home') return <Landing enter={() => go('assessment')} auth={m => go(m.toLowerCase())}/>
  if (page === 'login' || page === 'register' || (connected && !session && page !== 'assessment')) return <><Auth key={page} mode={page === 'register' ? 'Register' : 'Login'} setMode={m => go(m.toLowerCase())} enter={enter} onSession={onSession} back={() => go('home')}/>{toast && <div className="mx-auto max-w-lg px-5"><Notice kind="error">{toast}</Notice></div>}</>
  const sidebar = <aside className="flex h-full w-[238px] shrink-0 flex-col overflow-y-auto bg-[#10253f] text-[#c5d4e8]" aria-label={`${role} workspace`}>
    <button className="mx-3 my-3.5 flex min-h-14 items-center rounded-lg px-3 text-left focus-visible:outline-white" onClick={() => go('home')} aria-label="SmartLend AI home"><Logo light/></button>
    <nav className="flex-1 px-3 pb-4" aria-label="Workspace navigation">
      {links.map((group, i) => <div key={i} className={i ? 'mt-3 border-t border-[#28415d] pt-3' : 'mt-2'}><div className="px-3 pb-2 text-xs font-semibold tracking-[0.105em] text-[#a9bed8]">{(role === 'Borrower' ? ['WORKSPACE', 'LENDING', 'RECORDS & TOOLS'] : ['WORKSPACE', 'OPERATIONS'])[i]}</div>{group.map(([text, icon, p]) => <button key={p} aria-current={current === p ? 'page' : undefined} onClick={() => go(p)} className={`mb-0.5 flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left font-medium ${current === p ? 'bg-[#2457cb] text-white shadow-sm' : 'hover:bg-[#213c59] hover:text-white'}`}><Icon name={icon} size={17}/><span>{text}</span></button>)}</div>)}
    </nav>
    <div className="mx-3 border-t border-[#28415d] pb-4 pt-3"><button onClick={() => { setDrawer(false); setSwitcher(true) }} className="flex min-h-12 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-[#213c59]"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#203d61] text-[#bbd4ff]"><Icon name="swap" size={17}/></span><span className="min-w-0 flex-1"><strong className="block text-white">Switch workspace</strong><span className="block text-xs text-[#adc2dc]">{role} view · Demo</span></span><Icon name="chevron" size={15}/></button></div>
  </aside>
  return <div className="min-h-screen lg:pl-[238px]">
    <div className="fixed inset-y-0 left-0 z-20 hidden lg:block">{sidebar}</div>
    {drawer && <Modal title="Workspace navigation" close={() => setDrawer(false)}><div className="-mx-2 max-h-[65dvh] overflow-auto rounded-lg">{sidebar}</div></Modal>}
    <header className="border-b border-line bg-white"><div className="mx-auto flex min-h-[68px] max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-7 lg:px-8"><div className="flex min-w-0 items-center gap-2 text-muted"><button className="grid size-11 shrink-0 place-items-center rounded-lg border border-line lg:hidden" aria-label="Open navigation" onClick={() => setDrawer(true)}><Icon name="menu"/></button><span className="hidden sm:inline">{role} Workspace</span><span className="hidden sm:inline"><Icon name="chevron" size={14}/></span><span className="truncate font-semibold text-ink">{label}</span></div><div className="flex items-center gap-3"><span className="hidden sm:inline-flex"><Badge tone="amber"><span className="size-1.5 rounded-full bg-amber-600"/> Demo Mode</Badge></span><button onClick={() => setSwitcher(true)} className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-1.5 text-left hover:bg-slate-50" aria-label="Open demo workspace menu"><span className="grid size-9 place-items-center rounded-full bg-[#e9efff] font-bold text-blue-800">{activeUser.name.split(' ').map(x => x[0]).slice(0, 2).join('').toUpperCase()}</span><span className="hidden xl:block"><strong className="block">{activeUser.name}</strong><span className="block text-xs text-muted">{role}</span></span><Icon name="down" size={15}/></button></div></div></header>
    <main ref={main} tabIndex={-1} className="mx-auto max-w-[1600px] px-4 pb-8 pt-6 focus:outline-none sm:px-7 lg:px-8 lg:pt-7">
      {toast && <div className="mb-5"><Notice>{toast}</Notice></div>}
      {apiError && <div className="mb-5"><Notice kind="error">{apiError} {token && <button className="min-h-11 font-semibold underline" onClick={() => { setApiError(''); setLoading(true); void loadLoans(token).then(setApps, applyApiError).finally(() => setLoading(false)) }}>Reload loans</button>}</Notice></div>}
      {loading && <div className="mb-5"><Notice>Loading saved loans…</Notice></div>}
      {current === 'assessment' && <Assessment risk={risk} setRisk={viewRisk} app={selectedApp} go={go} created={scenarioDate} busy={busy} onAssess={connected ? id => { void updateLoan(`/loans/${id}/assess`, 'POST', undefined, 'AI risk assessment updated.').catch(() => {}) } : undefined}/>}
      {current === 'recommendation' && <Recommendation app={selectedApp}/>}
      {current === 'overview' && (role === 'Auditor' ? <><Intro title="Auditor Dashboard" desc="Read-only loan summaries without borrower financial information."/><Card className="overflow-hidden"><Table columns={['Loan ID', 'Requested', 'Status']} rows={apps.map(a => [a.id, money(a.amount), a.status])}/></Card></> : <WorkspaceOverview role={role} apps={role === 'Borrower' ? myApps : apps} events={connected ? [] : role === 'Borrower' ? events.filter(e => myApps.some(a => a.id === e.loan)) : events} users={connected ? [] : users} docCount={connected ? 0 : docs.length} go={go} open={open}/>)}
      {current === 'reports' && <Reports apps={role === 'Borrower' ? myApps : apps}/>}
      {current === 'identity' && <><Intro title="Digital Identity Verification" desc="Verify a synthetic digital credential before submitting a loan application."/><div className="mb-5"><Notice>This is a demo digital credential, not government identity verification. No real signature is checked.</Notice></div><Card className="p-6"><Heading title="Demo Identity Profile" aside={<Badge tone={tone(identity)}>{identity === 'Verified' ? 'Verification Successful' : `Verification ${identity}`}</Badge>}/><dl className="my-5 grid gap-4 sm:grid-cols-2">{[['Credential holder', profile.name], ['Credential ID', `DEMO-${demoHash(profile.email).slice(2)}`], ['Credential issuer', 'SmartLend Demo Authority'], ['Created', dateLabel(sessionDate)], ['Digital signature status', identity === 'Verified' ? 'Valid (simulated)' : identity === 'Failed' ? 'Invalid (simulated)' : 'Not checked']].map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="mt-1 font-semibold">{v}</dd></div>)}</dl><label className="mb-4 flex min-h-11 items-center gap-2"><input type="checkbox" checked={badCredential} onChange={e => { setBadCredential(e.target.checked); setIdentity('Pending') }}/> Test a failed demo credential</label><div className="flex flex-wrap gap-3"><Button onClick={() => setIdentity(badCredential ? 'Failed' : 'Verified')}>Verify Identity</Button>{identity === 'Verified' && <Button kind="secondary" onClick={() => go('apply')}>Continue to Application</Button>}</div>{identity === 'Failed' && <div className="mt-4"><Notice kind="error">The simulated signature is invalid. Clear the failure test and verify again.</Notice></div>}</Card></>}
      {current === 'apply' && <LoanForm form={form} setForm={setForm} savedDocs={formDocs} setDocs={setFormDocs} verified={connected || identity === 'Verified'} go={go} save={() => setToast('Draft kept in this browser session. It will reset on refresh.')} submit={submit} busy={busy}/>}
      {['applications', 'approved', 'rejected'].includes(current) && <><Intro title={label} desc="Search and review synthetic applications and their demo decisions."/><Applications key={current} apps={apps} select={open} fixed={current === 'approved' ? 'Approved' : current === 'rejected' ? 'Rejected' : undefined}/></>}
      {current === 'review' && (app ? <Review key={app.id} app={app} go={go} busy={busy} onAssess={connected ? id => { void updateLoan(`/loans/${id}/assess`, 'POST', undefined, 'AI risk assessment updated.').catch(() => {}) } : undefined} decide={(status, reason) => { if (connected) void updateLoan(`/loans/${app.id}/decision`, 'PATCH', { status, reason }, 'Decision saved.').catch(() => {}); else change({ ...app, status, reason, approved: status === 'Approved' ? app.amount : 0 }, status === 'Approved' ? 'Lender approval' : 'Lender rejection') }}/> : <Notice>No application to review yet.</Notice>)}
      {current === 'contract' && (app && (!connected || role === 'Lender') ? <Contract app={app} apps={apps} select={setAppId} events={connected ? [] : events} change={change} go={go} busy={busy} onDisburse={connected ? id => { void updateLoan(`/loans/${id}/disburse`, 'POST', undefined, 'Simulated disbursement saved.').catch(() => {}) } : undefined}/> : <Notice>Disbursement is available to lenders with a saved loan application.</Notice>)}
      {current === 'ledger' && <Ledger events={events} setEvents={setEvents} readOnly={false}/>}
      {current === 'documents' && <Documents docs={docs} setDocs={setDocs}/>}
      {['loans', 'repayments'].includes(current) && <Tracking apps={myApps} repayments={current === 'repayments'} go={go} pay={connected ? (id, amount, requestId) => updateLoan(`/loans/${id}/repayments`, 'POST', { amount, requestId }, 'Simulated payment saved. Your balance and reminder have been updated.') : undefined}/>}
      {current === 'support' && <Support token={token ?? ''} admin={role === 'Admin'}/>}
      {current === 'users' && <><Intro title="Demo User Management" desc="Manage synthetic workspace access for known demo users. No real accounts are provisioned."/><Card className="overflow-hidden"><Table columns={['Name', 'Email', 'Role', 'Status', 'Action']} rows={users.map(u => [u.name, u.email, u.role, <Badge tone={u.enabled ? 'green' : 'slate'}>{u.enabled ? 'Enabled' : 'Disabled'}</Badge>, <button className="min-h-11 font-semibold text-brand" onClick={() => setUsers(list => list.map(item => item === u ? { ...item, enabled: !item.enabled } : item))}>{u.enabled ? 'Disable demo user' : 'Enable demo user'}</button>])}/></Card></>}
      {current === 'profile' && <><Intro title="My Profile" desc="Review your synthetic identity and update sample financial details."/><Card className="p-6"><Heading title={profile.name} desc={profile.email} aside={<Badge tone={tone(identity)}>{identity}</Badge>}/><div className="mt-5 grid gap-4 sm:grid-cols-3">{([['income', 'Monthly income (₹)'], ['expense', 'Monthly expenses (₹)'], ['debt', 'Existing monthly debt (₹)']] as const).map(([key, text]) => <Field key={key} label={text}><input type="number" min={key === 'income' ? 1 : 0} className={fieldClass} value={form[key]} onChange={e => setForm({ ...form, [key]: Math.max(0, Number(e.target.value)) })}/></Field>)}</div><p className="mt-3 text-muted">Updates are kept in the current application draft.</p><div className="mt-4 flex flex-wrap gap-3"><Button onClick={() => go('identity')}>Open Identity Verification</Button><Button kind="secondary" onClick={() => go('apply')}>Open Application Draft</Button></div></Card></>}
      {current === 'settings' && <><Intro title="Settings" desc="Manage your active demo workspace."/><Card className="p-6"><Heading title="Demo Session" desc="Changes are kept in memory and reset on refresh. This is not a secure login or a live financial service."/><div className="mt-4"><Button onClick={() => setSwitcher(true)}>Switch Workspace</Button></div></Card></>}
      <footer className="mt-7 flex flex-wrap justify-between gap-2 border-t border-line pt-4 text-muted"><span>SmartLend AI · Demonstration workspace</span><button className="min-h-11 font-semibold text-brand" onClick={() => go('home')}>Platform home <span aria-hidden="true">↗</span></button></footer>
    </main>
    {switcher && <Modal title={connected ? 'Account' : 'Switch demo workspace'} close={() => setSwitcher(false)}>{connected ? <div className="grid gap-3">
      <p className="text-muted">{session ? `Signed in as ${session.user.name} · ${session.user.role}` : 'Sign in to access the MongoDB-backed workspace.'}</p>
      {session && <Button kind="secondary" disabled={busy || !!session.user.walletAddress} onClick={async () => {
        setBusy(true)
        try { const { user } = await walletAuth('link', token); setSession({ ...session, user }); setSwitcher(false); setToast('MetaMask wallet linked.') } catch (e) { setSwitcher(false); applyApiError(e) } finally { setBusy(false) }
      }}>{session.user.walletAddress ? 'MetaMask Linked' : 'Link MetaMask Wallet'}</Button>}
      <Button onClick={() => session ? signOut() : (setSwitcher(false), go('login'))}>{session ? 'Sign Out' : 'Sign In'}</Button>
    </div> : <><p className="mb-4 text-muted">Preview another role using synthetic data. This does not authenticate an account.</p><div className="grid gap-2">{(['Borrower', 'Lender', 'Admin'] as Role[]).map(r => <Button key={r} kind={r === role ? 'primary' : 'secondary'} onClick={() => { const u = users.find(x => x.role === r && x.enabled); if (!u) { setToast(`No enabled ${r.toLowerCase()} demo user is available.`); setSwitcher(false); return }; setSwitcher(false); enter(r) }}>{r}</Button>)}</div></>}<div className="mt-4 flex flex-wrap gap-2">{!connected && <Button kind="secondary" onClick={() => { setSwitcher(false); go('login') }}>Demo Login</Button>}<Button kind="secondary" onClick={() => { setSwitcher(false); go('home') }}>Platform Home</Button></div></Modal>}
  </div>
}
