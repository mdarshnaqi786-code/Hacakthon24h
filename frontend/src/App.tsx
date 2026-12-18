import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { features, scenarios, sample, initialApps, initialEvents, affordability, addEvent, integrity, demoHash, money, dateAt, dateLabel, stamp } from './demo'
import type { Role, Risk, RiskExplanation, Application, Status, Form } from './demo'
import { api, connected, loadLoans, restoreSession, logoutSession, listUsers, createUserAccount, updateUserAccount, listProducts, createLoanProduct, updateLoanProduct, getLoanBlockchain, listAuditLogs, getAuditLog, verifyAuditLedger, getAuditLedgerStatus, toApp, appPayload, walletAuth, errorText, RequestError } from './api'
import type { AuditLogEntry, AuditStatusResponse, AuditVerificationResponse, LoanBlockchainResponse, LoanProduct, Session, SessionUser, Ticket } from './api'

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
  Admin: [[['Overview', 'overview', 'overview'], ['Users & Roles', 'users', 'users'], ['Loan Products', 'layers', 'products'], ['Loan Applications', 'file', 'applications']], [['Blockchain Explorer', 'chain', 'ledger'], ['IPFS Documents', 'folder', 'documents'], ['Reports & Analytics', 'chart', 'reports']]],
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
function Auth({ mode, setMode, enter, onSession, users, back }: { mode: string; setMode: (s: string) => void; enter: (role: Role, name?: string, email?: string) => void; onSession: (s: Session) => void; users: DemoUser[]; back: () => void }) {
  const [loginRole, setLoginRole] = useState<Role | ''>('')
  const [registerRole, setRegisterRole] = useState<Role>('Borrower')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const register = mode === 'Register'
  const [busy, setBusy] = useState(false)
  async function signIn(action: () => Promise<Session>, successMessage?: string) {
    setBusy(true); setError(''); setSuccess('')
    try {
      const session = await action()
      if (successMessage) setSuccess(successMessage)
      onSession(session)
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(''); setSuccess('')
    const data = new FormData(e.currentTarget)
    const emailValue = String(data.get('email') ?? '').trim().toLowerCase()
    const passwordValue = String(data.get('password') ?? '')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue)) { setError('Enter a valid email address.'); return }
    if (register) {
      const nameValue = String(data.get('name') ?? '').trim()
      const phoneValue = String(data.get('phone') ?? '').trim()
      const confirmValue = String(data.get('confirm') ?? '')
      if (!nameValue) { setError('Enter your full name.'); return }
      if (!/^[0-9+\-\s()]{7,20}$/.test(phoneValue)) { setError('Enter a valid synthetic phone number (7–20 digits).'); return }
      if (passwordValue.length < 12) { setError('Password must be at least 12 characters long.'); return }
      if (passwordValue !== confirmValue) { setError('Password and confirm password must match.'); return }
      if (registerRole !== 'Borrower') { setError('Public registration only allows Borrower accounts. Select Borrower or sign in with an authorized staff account.'); return }
      if (connected) {
        void signIn(() => api('/auth/register', undefined, 'POST', { name: nameValue, email: emailValue, phone: phoneValue, password: passwordValue, role: 'Borrower' }), 'Borrower account created. Redirecting to your dashboard…')
      } else {
        setSuccess('Borrower account registered in demo workspace. Redirecting…')
        enter('Borrower', nameValue, emailValue)
      }
      return
    }
    if (!passwordValue) { setError('Enter your password.'); return }
    if (!loginRole) { setError('Please select your role before signing in.'); return }
    if (connected) {
      void signIn(() => api('/auth/login', undefined, 'POST', { email: emailValue, password: passwordValue, role: loginRole }))
    } else {
      const matched = users.find(u => u.email.toLowerCase() === emailValue)
      if (matched && matched.role !== loginRole) {
        setError('Invalid email, password, or selected role. Please verify your credentials and try again.')
        return
      }
      enter(loginRole, undefined, emailValue)
    }
  }
  return <main className="mx-auto max-w-lg px-5 py-10"><button onClick={back} className="mb-6 min-h-11 text-brand">← Back to home</button><Card className="p-6 sm:p-8"><Logo/><div className="mt-6"><Intro title={register ? 'Create a FinTrust account' : 'Sign in to FinTrust'} desc={connected ? 'Use synthetic values only. Your credentials and selected role are verified on the server.' : 'Demo workspace preview. Connect the backend API to authenticate persisted MongoDB accounts.'} /></div><Notice>{register ? 'Public registration creates Borrower accounts only. Lender, Admin, and Auditor accounts are provisioned by an Administrator.' : connected ? 'Sign in with your email, password, and assigned role. You will be redirected to your verified role dashboard.' : 'Enter your demo credentials and select your role to preview or connect VITE_API_BASE_URL for live authentication.'}</Notice><form className="mt-5 grid gap-4" noValidate onSubmit={submit}>
    {register && <Field label="Full name"><input name="name" className={fieldClass} required placeholder="Sample full name"/></Field>}
    <Field label="Email address"><input name="email" type="email" className={fieldClass} required placeholder="name@example.test" defaultValue={connected ? '' : 'aarav@example.test'}/></Field>
    {register && <Field label="Phone number (synthetic/demo)"><input name="phone" type="tel" className={fieldClass} required placeholder="+91 98000 00001"/></Field>}
    <Field label="Password"><div className="flex gap-2"><input name="password" type={showPassword ? 'text' : 'password'} className={fieldClass} minLength={register ? 12 : 1} placeholder={register ? 'Minimum 12 characters' : 'Enter password'} defaultValue={connected || register ? '' : 'demo-preview'} required /><button type="button" onClick={() => setShowPassword(v => !v)} className="min-h-11 shrink-0 rounded-lg border border-line bg-white px-3 text-xs font-semibold text-muted hover:bg-slate-50" aria-pressed={showPassword}>{showPassword ? 'Hide' : 'Show'}</button></div></Field>
    {register && <Field label="Confirm password"><div className="flex gap-2"><input name="confirm" type={showConfirm ? 'text' : 'password'} className={fieldClass} minLength={12} placeholder="Re-enter password" required /><button type="button" onClick={() => setShowConfirm(v => !v)} className="min-h-11 shrink-0 rounded-lg border border-line bg-white px-3 text-xs font-semibold text-muted hover:bg-slate-50" aria-pressed={showConfirm}>{showConfirm ? 'Hide' : 'Show'}</button></div></Field>}
    {register ? <Field label="Select role"><select className={fieldClass} value={registerRole} onChange={e => setRegisterRole(e.target.value as Role)}>{(['Borrower', 'Lender', 'Admin', 'Auditor'] as Role[]).map(r => <option key={r} value={r}>{r}</option>)}</select></Field>
      : <Field label="Select your role"><select name="role" required className={fieldClass} value={loginRole} onChange={e => setLoginRole(e.target.value as Role | '')}><option value="">Select your role</option>{(['Borrower', 'Lender', 'Admin', 'Auditor'] as Role[]).map(r => <option key={r} value={r}>{r}</option>)}</select></Field>}
    {register && registerRole !== 'Borrower' && <Notice kind="error">Public self-registration is restricted to Borrower accounts. {registerRole} accounts must be authorized by an Administrator or provisioned via demo setup.</Notice>}
    {success && <Notice kind="success">{success}</Notice>}
    {error && <Notice kind="error">{error}</Notice>}<Button type="submit" disabled={busy}>{busy ? 'Connecting…' : register ? 'Register' : 'Login'}</Button>
    {connected && !register && <Button kind="secondary" disabled={busy} onClick={() => void signIn(() => walletAuth('login'))}>Sign in with MetaMask</Button>}
  </form><button className="mt-3 min-h-11 font-semibold text-brand" onClick={() => { setError(''); setSuccess(''); setMode(register ? 'Login' : 'Register') }}>{register ? 'Already have an account? Login' : 'Need an account? Register'}</button></Card></main>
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
function Review({ app, decide, go, onAssess, canDecide = true, busy = false }: { app: Application; decide: (status: Status, reason: string) => void; go: (s: string) => void; onAssess?: (id: string) => void; canDecide?: boolean; busy?: boolean }) {
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState<Status | null>(null)
  const [error, setError] = useState(false)
  const saved = app.riskAssessment
  const hasSavedPrediction = saved?.status === 'Completed' && !!saved.risk
  return <><Intro title={`Application Review · ${app.id}`} desc={`${app.name} · Submitted ${dateLabel(app.date)}`} actions={<Badge tone={tone(app.status)}>{app.status}</Badge>}/>
    <div className="grid gap-5 xl:grid-cols-2"><Card className="p-6"><Heading title="Borrower Demo Profile"/><dl className="mt-4 grid grid-cols-2 gap-4">{[['Name', app.name], ['Email', app.email], ['Employment', `${app.occupation} · ${app.employment}`], ['Identity', app.verified ? 'Demo verified' : 'Not verified'], ['Monthly income', money(app.income)], ['Monthly expenses', money(app.expense)], ['Existing monthly debt', money(app.debt)], ['Repayment history', app.history], ['Requested loan', money(app.amount)], ['Affordable amount', money(affordability(app).suggested)], ['Tenure', `${app.tenure} months`], ['Purpose', app.purpose]].map(([k, v]) => <div className="min-w-0" key={k}><dt className="text-muted">{k}</dt><dd className="mt-1 break-words font-semibold">{v}</dd></div>)}</dl><p className="mt-4 break-words"><strong>Supporting documents:</strong> {app.docs.join(', ') || 'No sample documents attached'}</p></Card>{hasSavedPrediction && saved.risk ? <Shap risk={saved.risk} explanations={saved.explanations} modelName={saved.model} /> : app.risk ? <Shap risk={app.risk}/> : <Card className="p-6"><Heading title="Risk Assessment" desc={saved ? `Assessment status: ${saved.status}. ${saved.error || 'No prediction has been recorded yet.'}` : 'No prediction or SHAP values are available for submitted applications. The model is not connected.'} aside={saved ? <Badge tone={tone(saved.status)}>{saved.status}</Badge> : undefined}/><div className="mt-4 flex flex-wrap gap-3">{onAssess && <Button kind="secondary" disabled={busy} onClick={() => onAssess(app.id)}>{busy ? 'Assessing…' : 'Retry AI Assessment'}</Button>}<button className="min-h-11 font-semibold text-brand" onClick={() => go('assessment')}>Explore illustrative scenarios</button></div></Card>}</div>
    <Card className="mt-5 p-6"><Heading title="Lender Decision" desc={hasSavedPrediction && saved.risk ? `${saved.risk} risk · ${saved.probabilityPercent ?? 0}% predicted probability (${saved.model || 'ML model'}), statistical estimate only.` : app.risk ? `${app.risk} risk · ${scenarios[app.risk].probability}% illustrative probability, not measured by a model.` : 'Record a simulated decision and explain the reason.'}/>{app.status === 'Pending' ? (canDecide ? <><div className="my-4"><Field label="Decision reason (required)"><textarea value={reason} onChange={e => { setReason(e.target.value); setError(false) }} placeholder="Explain the simulated decision" className={fieldClass}/></Field></div>{error && <Notice kind="error">Enter a decision reason to continue.</Notice>}<div className="mt-3 flex flex-wrap gap-3">{(['Approved', 'Rejected'] as Status[]).map(s => <Button key={s} kind={s === 'Rejected' ? 'danger' : 'primary'} onClick={() => reason.trim() ? setPending(s) : setError(true)}>{s === 'Approved' ? 'Approve Loan' : 'Reject Loan'}</Button>)}</div></> : <div className="mt-4"><Notice>Read-only inspection. Only Lenders can approve or reject loan applications.</Notice></div>) : <div className="mt-4 space-y-3"><p>{app.reason ?? 'Sample decision already recorded.'}</p>{canDecide && app.status === 'Approved' && <Button onClick={() => go('contract')}>Open Smart Contract</Button>}</div>}</Card>
    {pending && <Modal title={`Confirm ${pending === 'Approved' ? 'approval' : 'rejection'}`} close={() => setPending(null)}><p className="mb-5 break-words text-muted">Decision for {app.id}: {reason}</p><div className="flex flex-wrap gap-3"><Button kind="secondary" onClick={() => setPending(null)}>Cancel</Button><Button disabled={busy} onClick={() => { decide(pending, reason.trim()); setPending(null) }}>Confirm decision</Button></div></Modal>}
  </>
}
type LedgerEvent = typeof initialEvents[number]
function formatAuditAction(action: string) {
  return action.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
}
function shortHash(hash?: string | null, start = 10, end = 6) {
  if (!hash) return '—'
  if (hash.length <= start + end + 1) return hash
  return `${hash.slice(0, start)}…${hash.slice(-end)}`
}
function Ledger({
  events,
  setEvents,
  readOnly,
  role,
  token,
  onAuditUpdated,
}: {
  events: LedgerEvent[]
  setEvents: (e: LedgerEvent[]) => void
  readOnly: boolean
  role: Role
  token?: string
  onAuditUpdated?: (status: AuditStatusResponse) => void
}) {
  const [message, setMessage] = useState('')
  const [focus, setFocus] = useState<number | null>(null)
  const [status, setStatus] = useState<AuditStatusResponse | null>(null)
  const [logs, setLogs] = useState<AuditLogEntry[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [entityFilter, setEntityFilter] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [verification, setVerification] = useState<AuditVerificationResponse | null>(null)
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [detailBusy, setDetailBusy] = useState(false)
  const [err, setErr] = useState('')

  const canVerify = role === 'Admin' || role === 'Auditor'
  const pageTitle = role === 'Borrower' ? 'Blockchain Records' : role === 'Lender' ? 'Blockchain Transactions' : 'Blockchain & Audit Ledger Explorer'

  async function loadConnected(targetPage = page, entityType = entityFilter, search = appliedSearch) {
    if (!token) return
    setBusy(true); setErr('')
    try {
      const [statusData, listData] = await Promise.all([
        getAuditLedgerStatus(token),
        listAuditLogs(token, { page: targetPage, limit: 15, ...(entityType ? { entityType } : {}), ...(search ? { search } : {}) }),
      ])
      setStatus(statusData)
      onAuditUpdated?.(statusData)
      if (statusData.lastVerification && !verification) {
        setVerification(statusData.lastVerification)
      }
      setLogs(listData.logs)
      setPage(listData.pagination.page)
      setTotalPages(listData.pagination.totalPages)
      setTotal(listData.pagination.total)
    } catch (e) {
      setErr(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!connected || !token) return
    void loadConnected(1, entityFilter, appliedSearch)
  }, [token, entityFilter, appliedSearch])

  async function runVerify() {
    if (!token || !canVerify) return
    setVerifying(true); setErr('')
    try {
      const res = await verifyAuditLedger(token)
      setVerification(res)
      const statusData = await getAuditLedgerStatus(token)
      setStatus(statusData)
      onAuditUpdated?.(statusData)
    } catch (e) {
      setErr(errorText(e))
    } finally {
      setVerifying(false)
    }
  }

  async function inspectRecord(entry: AuditLogEntry) {
    setSelectedLog(entry)
    if (!token) return
    setDetailBusy(true)
    try {
      const res = await getAuditLog(entry.id, token)
      setSelectedLog(res.log)
    } catch (e) {
      setErr(errorText(e))
    } finally {
      setDetailBusy(false)
    }
  }

  if (connected && token) {
    const activeVerification = verification ?? status?.lastVerification ?? null
    const ledgerState = activeVerification ? activeVerification.status : (status?.ledgerStatus ?? 'Loading…')
    const latestSeq = status?.latestSequenceNumber ? `#${status.latestSequenceNumber}` : '—'
    const firstIssue = activeVerification?.issues?.[0]
    const detailEntries = selectedLog ? Object.entries(selectedLog.details ?? {}) : []

    return <>
      <Intro
        title={pageTitle}
        desc="Inspect the persistent SHA-256 hash-linked audit ledger in MongoDB alongside associated Ethereum smart contract transactions. Note: MongoDB audit records are tamper-evident off-chain logs linked chronologically, while smart contract state executes on the local Hardhat blockchain."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button kind="secondary" disabled={busy} onClick={() => void loadConnected(page, entityFilter, appliedSearch)}>
              {busy ? 'Refreshing…' : 'Refresh'}
            </Button>
            {canVerify && (
              <Button disabled={verifying} onClick={() => void runVerify()}>
                {verifying ? 'Verifying Chain…' : 'Verify Ledger'}
              </Button>
            )}
          </div>
        }
      />

      {err && <div className="mb-4"><Notice kind="error">{err}</Notice></div>}

      {status?.ledgerStatus === 'Tampered' && !activeVerification && (
        <div className="mb-4">
          <Notice kind="error">
            <strong>Ledger integrity alert: hash-chain inconsistency detected in audit_logs.</strong> Run integrity verification to inspect details.
          </Notice>
        </div>
      )}

      {activeVerification && (
        <div className="mb-5">
          <Notice kind={activeVerification.valid ? 'success' : 'error'}>
            <strong>
              {activeVerification.status === 'Empty'
                ? 'Audit ledger has no records yet.'
                : activeVerification.valid
                  ? `Ledger Integrity Verified · ${activeVerification.checkedRecords} of ${activeVerification.totalRecords} record(s) intact.`
                  : `TAMPERING OR CHAIN INCONSISTENCY DETECTED (${activeVerification.checkedRecords} record(s) checked).`}
            </strong>{' '}
            {firstIssue ? (
              <span>
                First inconsistency at sequence <code className="font-mono">#{firstIssue.sequenceNumber}</code> ({firstIssue.type}): {firstIssue.message}
              </span>
            ) : (
              <span>Last verified {stamp(activeVerification.verifiedAt)}.</span>
            )}
          </Notice>
        </div>
      )}

      <div className="my-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          title="Total audit records"
          value={<span className="tabular-nums">{status?.totalRecords ?? 0}</span>}
          detail="Persisted in audit_logs"
          icon="layers"
        />
        <Metric
          title="Latest record number"
          value={<span className="font-mono tabular-nums">{latestSeq}</span>}
          detail="Sequential chain head"
          icon="chain"
          color="violet"
        />
        <Metric
          title="Latest record hash"
          value={<span className="font-mono text-lg" title={status?.latestHash ?? undefined}>{shortHash(status?.latestHash, 10, 6)}</span>}
          detail="SHA-256 currentHash"
          icon="shield"
        />
        <Metric
          title="Ledger integrity"
          value={
            <span className={ledgerState === 'Tampered' ? 'text-red-700' : ledgerState === 'Verified' ? 'text-emerald-800' : ''}>
              {ledgerState}
            </span>
          }
          detail={activeVerification ? `${activeVerification.checkedRecords} verified · ${stamp(activeVerification.verifiedAt)}` : 'Awaiting manual verification'}
          icon={ledgerState === 'Tampered' ? 'info' : 'check'}
          color={ledgerState === 'Tampered' ? 'amber' : 'teal'}
        />
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-line p-5">
          <Heading
            title="Audit Ledger Records"
            desc={role === 'Borrower' ? 'Chronological activity trail scoped to your loan applications, repayments, and contract events.' : role === 'Lender' ? 'Chronological activity trail for loan applications, risk assessments, decisions, disbursements, and contract sync.' : 'Complete append-only chronological audit trail across users, loans, repayments, products, and smart contracts.'}
            aside={<span className="text-sm font-medium text-muted tabular-nums">{total} matching record(s)</span>}
          />
          <form
            className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]"
            onSubmit={e => { e.preventDefault(); setAppliedSearch(searchInput.trim()); setPage(1) }}
          >
            <Field label="Search action, entity ID, tx hash, or digest">
              <input
                type="search"
                className={fieldClass}
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                placeholder="e.g. LOAN_APPROVED, 0x..., loan ID"
              />
            </Field>
            <Field label="Entity type">
              <select
                className={fieldClass}
                value={entityFilter}
                onChange={e => { setEntityFilter(e.target.value); setPage(1) }}
              >
                <option value="">All entity types</option>
                <option value="Loan">Loan</option>
                <option value="Repayment">Repayment</option>
                <option value="Blockchain">Blockchain</option>
                {(role === 'Admin' || role === 'Auditor') && <option value="User">User</option>}
                {(role === 'Admin' || role === 'Auditor') && <option value="LoanProduct">LoanProduct</option>}
              </select>
            </Field>
            <div className="flex items-end gap-2">
              <Button type="submit" kind="secondary" disabled={busy}>Search</Button>
              {(appliedSearch || entityFilter) && (
                <Button kind="secondary" disabled={busy} onClick={() => { setSearchInput(''); setAppliedSearch(''); setEntityFilter(''); setPage(1) }}>
                  Reset
                </Button>
              )}
            </div>
          </form>
        </div>

        <Table
          columns={['Seq #', 'Event / Action', 'Actor & Role', 'Entity Type', 'Timestamp', 'Tx Hash', 'Current Hash', 'Details']}
          rows={logs.map(entry => [
            <span className="font-mono font-semibold tabular-nums">#{entry.sequenceNumber}</span>,
            <div>
              <strong>{formatAuditAction(entry.action)}</strong>
              <p className="font-mono text-xs text-muted">{entry.action}</p>
            </div>,
            <div>
              <Badge tone={entry.actorRole === 'Admin' ? 'blue' : entry.actorRole === 'Lender' ? 'teal' : entry.actorRole === 'Auditor' ? 'amber' : 'slate'}>
                {entry.actorRole}
              </Badge>
              <p className="mt-1 font-mono text-xs text-muted" title={entry.actorId}>{shortHash(entry.actorId, 8, 4)}</p>
            </div>,
            <div>
              <span className="font-medium">{entry.entityType}</span>
              <p className="font-mono text-xs text-muted" title={entry.entityId}>{shortHash(entry.entityId, 8, 4)}</p>
            </div>,
            <span className="whitespace-nowrap text-sm tabular-nums">{stamp(entry.timestamp)}</span>,
            entry.transactionHash ? (
              <div>
                <code className="font-mono text-xs" title={entry.transactionHash}>{shortHash(entry.transactionHash, 10, 6)}</code>
                {entry.blockNumber !== null && <p className="font-mono text-xs text-muted tabular-nums">Block #{entry.blockNumber}</p>}
              </div>
            ) : <span className="text-muted">—</span>,
            <code className="font-mono text-xs" title={entry.currentHash}>{shortHash(entry.currentHash, 10, 6)}</code>,
            <button
              className="min-h-11 whitespace-nowrap font-semibold text-brand"
              onClick={() => void inspectRecord(entry)}
            >
              View Record
            </button>,
          ])}
        />

        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
            <span className="text-sm text-muted tabular-nums">Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <Button kind="secondary" disabled={busy || page <= 1} onClick={() => void loadConnected(page - 1, entityFilter, appliedSearch)}>
                Previous
              </Button>
              <Button kind="secondary" disabled={busy || page >= totalPages} onClick={() => void loadConnected(page + 1, entityFilter, appliedSearch)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      {selectedLog && (
        <Modal title={`Audit Record #${selectedLog.sequenceNumber}`} close={() => setSelectedLog(null)}>
          {detailBusy && <p className="mb-3 text-sm text-muted">Loading latest record details…</p>}
          <dl className="grid gap-3 sm:grid-cols-2">
            <div><dt className="text-xs text-muted">Action</dt><dd className="mt-1 font-semibold">{formatAuditAction(selectedLog.action)}</dd></div>
            <div><dt className="text-xs text-muted">Event code</dt><dd className="mt-1 font-mono text-xs">{selectedLog.action}</dd></div>
            <div><dt className="text-xs text-muted">Event ID</dt><dd className="mt-1 font-mono text-xs break-all">{selectedLog.eventId}</dd></div>
            <div><dt className="text-xs text-muted">Timestamp</dt><dd className="mt-1 text-sm tabular-nums">{stamp(selectedLog.timestamp)}</dd></div>
            <div><dt className="text-xs text-muted">Actor role</dt><dd className="mt-1 font-semibold">{selectedLog.actorRole}</dd></div>
            <div><dt className="text-xs text-muted">Actor ID</dt><dd className="mt-1 font-mono text-xs break-all">{selectedLog.actorId}</dd></div>
            <div><dt className="text-xs text-muted">Entity type</dt><dd className="mt-1 font-semibold">{selectedLog.entityType}</dd></div>
            <div><dt className="text-xs text-muted">Entity ID</dt><dd className="mt-1 font-mono text-xs break-all">{selectedLog.entityId}</dd></div>
          </dl>

          <div className="mt-4 space-y-2 border-t border-line pt-4">
            <div>
              <dt className="text-xs text-muted">Previous SHA-256 hash</dt>
              <dd className="mt-1 font-mono text-xs break-all text-ink">{selectedLog.previousHash}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Current SHA-256 hash</dt>
              <dd className="mt-1 font-mono text-xs break-all text-ink">{selectedLog.currentHash}</dd>
            </div>
            {selectedLog.transactionHash && (
              <div>
                <dt className="text-xs text-muted">Blockchain transaction hash</dt>
                <dd className="mt-1 font-mono text-xs break-all text-ink">
                  {selectedLog.transactionHash}{selectedLog.blockNumber !== null ? ` (Block #${selectedLog.blockNumber})` : ''}
                </dd>
              </div>
            )}
          </div>

          <div className="mt-4 border-t border-line pt-4">
            <h3 className="text-sm font-bold">Recorded Event Details</h3>
            {detailEntries.length ? (
              <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                {detailEntries.map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <dt className="text-xs text-muted">{k}</dt>
                    <dd className="mt-0.5 break-all text-sm font-medium">
                      {typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '—')}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-2 text-sm text-muted">No extra metadata recorded for this event.</p>
            )}
          </div>
        </Modal>
      )}
    </>
  }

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
function Contract({ app, apps, select, events, change, go, onDisburse, onRegister, token, busy }: { app: Application; apps: Application[]; select: (id: string) => void; events: LedgerEvent[]; change: (a: Application, event: string, ok?: boolean) => void; go: (s: string) => void; onDisburse?: (id: string) => Promise<void>; onRegister?: (id: string) => Promise<void>; token?: string; busy?: boolean }) {
  const [payment, setPayment] = useState(5000)
  const [notice, setNotice] = useState<{ ok: boolean; text: string }>()
  const [chain, setChain] = useState<LoanBlockchainResponse | null>(null)
  const [chainBusy, setChainBusy] = useState(false)

  useEffect(() => {
    if (!connected || !token || !app.id) { setChain(null); return }
    let ignore = false
    setChainBusy(true)
    getLoanBlockchain(app.id, token)
      .then(data => { if (!ignore) setChain(data) })
      .catch(() => { if (!ignore) setChain(null) })
      .finally(() => { if (!ignore) setChainBusy(false) })
    return () => { ignore = true }
  }, [app.id, app.status, app.disbursed, app.outstanding, app.repayments.length, app.blockchain?.transactionHash, token])

  const steps = ['Application Submitted', 'Lender Approval', 'Disbursement Condition Verified', 'Simulated Disbursement', 'Repayment Initiated', 'Repayment Updated', 'Loan Completed']
  const stage = app.disbursed ? app.outstanding === 0 ? 7 : app.repayments.length ? 6 : 4 : app.status === 'Approved' ? 3 : 1
  const bc = chain?.stored ?? app.blockchain
  const onChain = chain?.onChain
  const onChainStatus = onChain?.onChainStatus ?? bc?.onChainStatus ?? (app.disbursed ? (app.outstanding === 0 ? 'Repaid' : 'Disbursed') : app.status === 'Approved' ? 'Approved' : app.status === 'Rejected' ? 'Rejected' : 'NotRegistered')
  const repaidTotal = onChain?.amountRepaid ?? bc?.amountRepaid ?? Math.max(0, app.approved - app.outstanding)
  const contractAddr = chain?.contractAddress ?? bc?.contractAddress ?? null
  const netLabel = chain?.networkName ?? bc?.networkName ?? (connected ? 'Hardhat Local (31337)' : 'Demo Simulation')
  const txHash = bc?.transactionHash ?? null
  const blockNo = bc?.blockNumber ?? null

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
  async function handleConnectedDisburse() {
    if (!onDisburse) return
    setNotice(undefined)
    try {
      await onDisburse(app.id)
      setNotice({ ok: true, text: 'Loan disbursed on FinTrustLoan smart contract and synced to MongoDB.' })
    } catch (e) {
      setNotice({ ok: false, text: errorText(e) })
    }
  }
  async function handleRegisterOnChain() {
    if (!onRegister) return
    setNotice(undefined)
    try {
      await onRegister(app.id)
      setNotice({ ok: true, text: `Loan ${app.id} registered on FinTrustLoan smart contract.` })
    } catch (e) {
      setNotice({ ok: false, text: errorText(e) })
    }
  }

  const contractRows = connected
    ? (bc?.transactions?.length
      ? bc.transactions.slice().reverse().map(tx => [
          <strong>{tx.action}</strong>,
          <code className="text-xs break-all">{tx.transactionHash}</code>,
          `#${tx.blockNumber}`,
          tx.amount > 0 ? money(tx.amount) : '—',
          stamp(tx.timestamp),
          <Badge tone="green">Confirmed</Badge>,
        ])
      : (chain?.events ?? []).slice().reverse().map(ev => [
          <strong>{ev.event}</strong>,
          <code className="text-xs break-all">{ev.transactionHash}</code>,
          `#${ev.blockNumber}`,
          ev.args.amount ? money(Number(ev.args.amount)) : '—',
          'On-chain event',
          <Badge tone="green">Confirmed</Badge>,
        ]))
    : events.filter(e => e.loan === app.id).slice().reverse().map(e => [e.action, stamp(e.date), <Badge tone={e.ok ? 'green' : 'red'}>{e.ok ? 'Recorded' : 'Failed'}</Badge>])

  return <><Intro title="Smart Contract Loan Lifecycle" desc={connected ? 'Live FinTrustLoan Solidity contract deployed on local Hardhat network.' : 'Demonstrate contract rules without deploying code or moving funds.'} actions={<Field label={connected ? 'Saved loan' : 'Demo loan'}><select className={fieldClass} value={app.id} onChange={e => { select(e.target.value); setNotice(undefined) }}>{apps.map(a => <option key={a.id} value={a.id}>{a.id} · {a.status}</option>)}</select></Field>}/>
    <Card className="p-5"><Heading title="Loan Lifecycle" aside={<div className="flex flex-wrap gap-2"><Badge tone={tone(app.status)}>{app.status}</Badge>{connected && <Badge tone={onChainStatus === 'Rejected' ? 'red' : onChainStatus === 'NotRegistered' ? 'amber' : 'blue'}>On-Chain: {onChainStatus}</Badge>}</div>}/><ol className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{steps.map((s, i) => <li key={s} className={`flex items-center gap-2 rounded-lg border px-3 py-3 ${i < stage ? 'border-teal-200 bg-teal-50 text-teal-900' : 'border-line text-muted'}`}><span className="grid size-6 shrink-0 place-items-center rounded-full bg-white font-semibold">{i < stage ? <Icon name="check" size={15}/> : i + 1}</span>{s}</li>)}</ol></Card>
    <div className="my-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Metric title="Approved amount" value={money(app.approved)} detail={`Loan ${app.id}`} icon="file"/><Metric title="Disbursed amount" value={money(app.disbursed)} detail={connected ? 'On-chain simulated principal' : 'No funds transferred'} icon="wallet" color="violet"/><Metric title="Repaid amount" value={money(repaidTotal)} detail={connected ? 'Recorded on contract' : 'Cumulative repaid'} icon="check" color="blue"/><Metric title="Outstanding balance" value={money(onChain?.outstandingBalance ?? app.outstanding)} detail="Remaining balance" icon="target" color="teal"/></div>
    {connected && <Card className="mb-5 p-5">
      <Heading title="On-Chain Contract Record" desc={chainBusy ? 'Querying local Hardhat RPC…' : chain?.error ? chain.error : chain?.enabled === false ? 'Local Hardhat node not configured on backend (set BLOCKCHAIN_RPC_URL, LOAN_CONTRACT_ADDRESS, BLOCKCHAIN_PRIVATE_KEY).' : `Network: ${netLabel}`} aside={bc?.syncStatus ? <Badge tone={bc.syncStatus === 'Synced' ? 'green' : bc.syncStatus === 'Failed' ? 'red' : 'slate'}>{bc.syncStatus}</Badge> : undefined}/>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div><dt className="text-muted">Loan ID</dt><dd className="mt-1 font-semibold break-all">{app.id}</dd></div>
        <div><dt className="text-muted">Contract address</dt><dd className="mt-1 font-semibold"><code>{contractAddr ?? 'Not configured'}</code></dd></div>
        <div><dt className="text-muted">Latest transaction hash</dt><dd className="mt-1 font-semibold"><code className="break-all">{txHash ?? '—'}</code></dd></div>
        <div><dt className="text-muted">Network &amp; block</dt><dd className="mt-1 font-semibold">{netLabel}{blockNo ? ` · Block #${blockNo}` : ''}</dd></div>
      </dl>
      {bc?.syncError && <div className="mt-4"><Notice kind="error">{bc.syncError}</Notice></div>}
    </Card>}
    <Card className="p-5"><Heading title="Transaction Controls" desc={connected ? `Connected to FinTrustLoan at ${contractAddr ?? 'local contract'} · ${netLabel}` : `Demo contract address: ${demoHash(app.id)} · Simulated principal only`}/><div className="my-4 flex flex-wrap items-end gap-3"><Button kind="secondary" disabled={app.status !== 'Pending'} onClick={() => go('review')}>Approve Loan</Button>{connected && onChainStatus === 'NotRegistered' && onRegister && <Button kind="secondary" disabled={busy} onClick={() => void handleRegisterOnChain()}>Register Loan On-Chain</Button>}<Button disabled={busy || (!!onDisburse && (app.status !== 'Approved' || !!app.disbursed))} onClick={() => onDisburse ? void handleConnectedDisburse() : disburse()}>Simulate Disbursement</Button>{!onDisburse && <><form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); repay(payment) }}><Field label="Repayment amount (₹)"><input type="number" min={1} required className={`${fieldClass} sm:w-36`} value={payment} onChange={e => setPayment(Number(e.target.value))}/></Field><Button type="submit">Make Repayment</Button></form><Button kind="secondary" onClick={() => app.disbursed ? repay(app.outstanding + 1) : app.status === 'Approved' ? fail('Invalid transaction rejected: repayment requires disbursement.') : disburse()}>Test Invalid Transaction</Button></>}</div>{notice && <Notice kind={notice.ok ? 'success' : 'error'}>{notice.text}</Notice>}</Card>
    <Card className="mt-5 overflow-hidden"><div className="p-5"><Heading title="Contract Event History" aside={<Button kind="secondary" onClick={() => go('ledger')}>Open Blockchain Explorer</Button>}/></div>{contractRows.length ? <Table columns={connected ? ['Action', 'Transaction Hash', 'Block', 'Amount', 'Timestamp', 'Status'] : ['Event', 'Timestamp', 'Status']} rows={contractRows}/> : <p className="px-5 pb-5 text-muted">No smart contract events recorded for this loan yet.</p>}</Card>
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
type DemoUser = { id?: string; name: string; email: string; phone?: string | null; role: Role; enabled: boolean }
const initialUsers: DemoUser[] = [
  { name: sample.name, email: sample.email, role: 'Borrower', enabled: true },
  { name: 'Meera Patel', email: 'meera@example.test', role: 'Borrower', enabled: true },
  { name: 'Priya Rao', email: 'priya@example.test', role: 'Lender', enabled: true },
  { name: 'Rohan Mehta', email: 'rohan@example.test', role: 'Admin', enabled: true },
  { name: 'Ananya Verma', email: 'ananya@example.test', role: 'Auditor', enabled: true },
]
const initialProducts: LoanProduct[] = [
  { id: 'prod-1', name: 'Personal Flex Loan', description: 'Short-term unsecured personal installment credit.', minAmount: 10000, maxAmount: 500000, maxTenureMonths: 36, indicativeApr: 12, active: true },
  { id: 'prod-2', name: 'Micro Business Credit', description: 'Working-capital installment line for small merchants.', minAmount: 25000, maxAmount: 1000000, maxTenureMonths: 48, indicativeApr: 14.5, active: true },
]
const statusCards = (apps: Application[]) => ['Pending', 'Approved', 'Rejected'].map(s => [s, apps.filter(a => a.status === s).length] as const)
function AuditorDashboard({ apps, events, auditStatus, go }: { apps: Application[]; events: LedgerEvent[]; auditStatus?: AuditStatusResponse | null; go: (s: string) => void }) {
  const [inspecting, setInspecting] = useState<Application | null>(null)
  const totalApproved = apps.reduce((n, a) => n + a.approved, 0)
  const totalDisbursed = apps.reduce((n, a) => n + a.disbursed, 0)
  const integrityText = connected
    ? (auditStatus?.ledgerStatus ?? 'Checking…')
    : (events.every((_, i) => integrity(events, i).valid) ? 'Verified' : 'Alert')
  return <>
    <Intro title="Auditor Dashboard" desc="Read-only loan inspection, repayment history, and tamper-evident ledger verification without borrower PII." actions={<Button kind="secondary" onClick={() => go('ledger')}>Verify Blockchain Ledger <Icon name="arrow" size={16}/></Button>}/>
    <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Metric title="Inspected loans" value={apps.length} detail="Read-only summary" icon="file"/>
      <Metric title="Approved principal" value={money(totalApproved)} detail="Aggregate authorized principal" icon="check" color="teal"/>
      <Metric title="Disbursed principal" value={money(totalDisbursed)} detail="Simulated disbursements" icon="wallet" color="violet"/>
      <Metric title="Ledger integrity" value={<span className="text-lg">{integrityText}</span>} detail={connected ? `${auditStatus?.totalRecords ?? 0} persistent audit records` : 'Hash-linked records'} icon="chain" color="amber"/>
    </div>
    <Card className="overflow-hidden">
      <div className="p-5"><Heading title="Read-Only Loan Inspection" desc="Loan lifecycle and transaction summary (borrower identity and income excluded)."/></div>
      <Table columns={['Loan ID', 'Requested', 'Approved', 'Disbursed', 'Outstanding', 'Risk Band', 'Status', 'Action']} rows={apps.map(a => [<strong>{a.id}</strong>, money(a.amount), money(a.approved), money(a.disbursed), money(a.outstanding), <Badge tone={tone(a.risk ?? '')}>{a.risk ?? 'Not assessed'}</Badge>, <Badge tone={tone(a.status)}>{a.status}</Badge>, <button className="min-h-11 whitespace-nowrap font-semibold text-brand" onClick={() => setInspecting(a)}>Inspect Audit Record</button>])}/>
    </Card>
    {inspecting && <Modal title={`Audit Record · ${inspecting.id}`} close={() => setInspecting(null)}>
      <dl className="grid grid-cols-2 gap-3">
        {[['Status', inspecting.status], ['Created', dateLabel(inspecting.date)], ['Requested', money(inspecting.amount)], ['Approved', money(inspecting.approved)], ['Disbursed', money(inspecting.disbursed)], ['Outstanding', money(inspecting.outstanding)], ['Tenure', `${inspecting.tenure} months`], ['Risk band', inspecting.risk ?? 'Not assessed'], ...(inspecting.blockchain?.contractAddress ? [['On-chain status', inspecting.blockchain.onChainStatus], ['Contract', inspecting.blockchain.contractAddress]] : [])].map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="font-semibold break-all">{v}</dd></div>)}
      </dl>
      {inspecting.blockchain?.transactionHash && <p className="mt-3 text-xs text-muted">Latest tx hash: <code className="break-all">{inspecting.blockchain.transactionHash}</code></p>}
      <div className="mt-4 border-t border-line pt-4">
        <Heading title="Repayment Transaction History" />
        {inspecting.repayments.length ? <ul className="mt-2 space-y-2">{inspecting.repayments.map((r, idx) => <li key={idx} className="flex flex-wrap justify-between gap-2 text-sm"><span>{stamp(r.date)}{r.transactionHash ? ` · ${r.transactionHash.slice(0, 14)}…` : ''}</span><strong>{money(r.amount)}</strong></li>)}</ul> : <p className="mt-2 text-muted">No repayment transactions recorded.</p>}
      </div>
    </Modal>}
  </>
}
function WorkspaceOverview({ role, apps, events, auditLogs = [], auditStatus, users, docCount, go, open }: { role: Role; apps: Application[]; events: LedgerEvent[]; auditLogs?: AuditLogEntry[]; auditStatus?: AuditStatusResponse | null; users: DemoUser[]; docCount: number; go: (s: string) => void; open: (a: Application) => void }) {
  const last = apps[0]
  const outstanding = apps.reduce((n, a) => n + a.outstanding, 0)
  const disbursed = apps.reduce((n, a) => n + a.disbursed, 0)
  const liveLedgerStatus = auditStatus?.ledgerStatus ?? 'Checking…'
  const failedAuditCount = auditLogs.filter(l => l.action.includes('FAILED')).length
  const data: [string, ReactNode, string][] = role === 'Admin'
    ? [
        ['Registered users', users.length, 'users'],
        ['Borrowers', users.filter(u => u.role === 'Borrower').length, 'user'],
        ['Lenders', users.filter(u => u.role === 'Lender').length, 'user'],
        ['Loan applications', apps.length, 'file'],
        ['Audit records', connected ? (auditStatus?.totalRecords ?? 0) : events.filter(e => e.ok).length, 'check'],
        ['Failed alerts (recent)', connected ? failedAuditCount : events.filter(e => !e.ok).length, 'info'],
        ['Demo IPFS documents', docCount, 'folder'],
        ['Ledger integrity', <span className="text-lg">{connected ? liveLedgerStatus : (events.every((_, i) => integrity(events, i).valid) ? 'Verified' : 'Alert')}</span>, 'chain'],
      ]
    : [['Total applications', apps.length, 'file'], ...statusCards(apps).filter(([s]) => role === 'Lender' || s !== 'Rejected').map(([s, n]): [string, ReactNode, string] => [`${s} applications`, n, s === 'Pending' ? 'clock' : 'shield']), [role === 'Borrower' ? 'Outstanding balance' : 'Simulated disbursement', money(role === 'Borrower' ? outstanding : disbursed), 'wallet']]
  return <><Intro title={`${role === 'Admin' ? 'Administrator' : role} Dashboard`} desc={role === 'Borrower' ? 'Track your synthetic applications, credit insights and repayments.' : 'Monitor lending operations and activity in this workspace.'} actions={<Button onClick={() => go(role === 'Borrower' ? 'apply' : role === 'Lender' ? 'applications' : 'users')}>{role === 'Borrower' ? 'Apply for New Loan' : role === 'Lender' ? 'View Applications' : 'Manage Users & Roles'} <Icon name="arrow" size={16}/></Button>}/>
    <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{data.map(([title, value, icon], i) => <Metric key={title} title={title} value={value} detail={connected ? 'Live workspace' : 'Demo workspace'} icon={icon} color={['blue', 'amber', 'teal', 'violet'][i % 4]}/>)}</div>
    {role === 'Lender' ? <Applications apps={apps} select={open}/> : <div className="grid gap-5 lg:grid-cols-2">{role === 'Borrower' && last && <Card className="p-5"><Heading title="Latest Application" aside={<Badge tone={tone(last.status)}>{last.status}</Badge>}/><p className="mt-3">{last.id} · {money(last.amount)} · {dateLabel(last.date)}</p><p className="mt-2 text-muted">Risk scenario: {last.risk ?? (last.riskAssessment?.status === 'Failed' ? 'Assessment failed (retry available)' : 'Not assessed')}</p><div className="my-5 border-t border-line pt-4"><Heading title="Repayment Overview" desc={`${money(disbursed - outstanding)} repaid of ${money(disbursed)} in simulated principal.`}/><Bars data={[['Outstanding principal', outstanding], ['Repaid principal', disbursed - outstanding]]}/></div><Button onClick={() => go('loans')}>Track My Loans</Button></Card>}<Card className="p-5"><Heading title="Recent Activity" desc={connected ? 'Latest tamper-evident audit ledger records' : 'Events recorded during the lending demo'} aside={connected ? <button className="min-h-11 text-sm font-semibold text-brand" onClick={() => go('ledger')}>Open Ledger</button> : undefined}/>{connected ? (auditLogs.length ? <ol className="mt-4 space-y-4">{auditLogs.slice(0, 6).map(entry => <li key={entry.id} className="flex gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-brand"><Icon name={entry.action.includes('FAILED') ? 'info' : 'history'} size={17}/></span><div className="min-w-0"><strong>{formatAuditAction(entry.action)}</strong><p className="mt-1 truncate text-muted">#{entry.sequenceNumber} · {entry.entityType} ({shortHash(entry.entityId, 8, 4)}) · {stamp(entry.timestamp)}</p></div></li>)}</ol> : <p className="mt-4 text-muted">No recent audit records yet.</p>) : <ol className="mt-4 space-y-4">{events.slice(-6).reverse().map(e => <li key={e.id} className="flex gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-brand"><Icon name={e.ok ? 'history' : 'info'} size={17}/></span><div><strong>{e.action}</strong><p className="mt-1 text-muted">{e.loan} · {stamp(e.date)}</p></div></li>)}</ol>}</Card></div>}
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
        ...(a.blockchain?.contractAddress ? [['On-chain contract status', a.blockchain.onChainStatus]] : []),
        ...(s ? [['Paid this month', money(s.paidThisMonth)], ['Remaining through this month', money(s.remainingThisMonth)]] : [])]
      return <Card key={a.id} className="p-5"><Heading title={a.id} aside={<Badge tone="green">{a.disbursed ? a.outstanding ? 'Disbursed' : 'Completed' : 'Approved'}</Badge>}/>
        <dl className="my-4 grid gap-2">{rows.map(([label, amount]) => <div key={label} className="flex justify-between gap-2"><dt className="text-muted">{label}</dt><dd className="font-semibold">{amount}</dd></div>)}</dl>
        {a.blockchain?.transactionHash && <p className="mb-3 text-xs text-muted">Latest contract tx: <code className="break-all">{a.blockchain.transactionHash}</code></p>}
        {s?.nextDueDate && <div className="mb-4"><Notice kind={s.overdue ? 'error' : 'info'}>{s.overdue ? 'Overdue installment' : 'Payment reminder'}: {money(s.nextDueAmount)} due {due} (UTC).</Notice></div>}
        <p className="mb-2">{progress.toFixed(0)}% repaid</p><div className="h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-600" style={{ width: `${progress}%` }}/></div>
        {pay && a.outstanding > 0 && <PaymentForm app={a} pay={pay}/>}
      </Card>
    })}{!active.length && <Card className="p-5"><Heading title="No approved loans yet" desc="Approved loans will appear here after a lender reviews your demo application."/><div className="mt-4"><Button onClick={() => go('apply')}>Start an Application</Button></div></Card>}</div>}
    <Card className="overflow-hidden"><div className="p-5"><Heading title="Completed Repayments"/></div><Table columns={['Loan ID', 'Date', 'Amount', 'Tx Hash', 'Status']} rows={entries.map(e => [e.id, stamp(e.date), money(e.amount), e.transactionHash ? <code className="text-xs">{e.transactionHash.slice(0, 14)}…</code> : '—', <Badge tone="green">Recorded</Badge>])}/></Card></>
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
function AdminUsers({ users, setUsers, token, onApiError }: { users: DemoUser[]; setUsers: (u: DemoUser[] | ((prev: DemoUser[]) => DemoUser[])) => void; token?: string; onApiError: (e: unknown) => void }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  async function refresh() {
    if (!token) return
    setBusy(true); setErr('')
    try {
      const data = await listUsers(token)
      setUsers(data.users.map(u => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, enabled: u.status !== 'Disabled' })))
    } catch (e) { onApiError(e) } finally { setBusy(false) }
  }
  useEffect(() => { if (connected && token) void refresh() }, [token])
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setMsg('')
    const form = e.currentTarget
    const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim()
    const email = String(data.get('email') ?? '').trim().toLowerCase()
    const phone = String(data.get('phone') ?? '').trim()
    const role = String(data.get('role') ?? 'Borrower') as Role
    const password = String(data.get('password') ?? '')
    if (!connected) {
      setUsers(list => [{ name, email, phone, role, enabled: true }, ...list.filter(u => u.email !== email)])
      setMsg(`Created demo ${role} user ${email}.`); form.reset(); return
    }
    if (!token) return
    setBusy(true)
    try {
      const { user } = await createUserAccount(token, { name, email, ...(phone ? { phone } : {}), role, password })
      setUsers(list => [{ id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, enabled: user.status !== 'Disabled' }, ...list])
      setMsg(`Provisioned ${user.role} account for ${user.email}.`); form.reset()
    } catch (error) { setErr(errorText(error)) } finally { setBusy(false) }
  }
  async function update(u: DemoUser, patch: { role?: Role; enabled?: boolean }) {
    if (!connected || !u.id || !token) {
      setUsers(list => list.map(item => item === u ? { ...item, ...patch } : item)); return
    }
    setBusy(true); setErr(''); setMsg('')
    try {
      const { user } = await updateUserAccount(token, u.id, { ...(patch.role ? { role: patch.role } : {}), ...(patch.enabled !== undefined ? { status: patch.enabled ? 'Active' : 'Disabled' } : {}) })
      setUsers(list => list.map(item => item.id === u.id ? { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, enabled: user.status !== 'Disabled' } : item))
      setMsg(`Updated ${user.email} (${user.role} · ${user.status}).`)
    } catch (error) { setErr(errorText(error)) } finally { setBusy(false) }
  }
  return <>
    <Intro title="User & Role Management" desc="Provision accounts, assign authorized roles, and manage workspace access." actions={connected && token ? <Button kind="secondary" disabled={busy} onClick={() => void refresh()}>Refresh Users</Button> : undefined}/>
    <Card className="mb-5 p-5">
      <Heading title="Create Authorized User" desc={connected ? 'Admin-only endpoint for provisioning Borrower, Lender, Admin, and Auditor accounts.' : 'Add a synthetic demo user account.'}/>
      <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={e => void create(e)}>
        <Field label="Full name"><input name="name" required className={fieldClass} placeholder="Sample name"/></Field>
        <Field label="Email"><input name="email" type="email" required className={fieldClass} placeholder="staff@example.test"/></Field>
        <Field label="Phone"><input name="phone" className={fieldClass} placeholder="+91 98000 00002"/></Field>
        <Field label="Authorized role"><select name="role" className={fieldClass} defaultValue="Lender">{(['Borrower', 'Lender', 'Admin', 'Auditor'] as Role[]).map(r => <option key={r} value={r}>{r}</option>)}</select></Field>
        <Field label="Password (12+ chars)"><input name="password" type="password" minLength={connected ? 12 : 6} required className={fieldClass} placeholder="12+ characters"/></Field>
        <div className="sm:col-span-2 lg:col-span-5"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Create User'}</Button></div>
      </form>
      {msg && <div className="mt-4"><Notice kind="success">{msg}</Notice></div>}
      {err && <div className="mt-4"><Notice kind="error">{err}</Notice></div>}
    </Card>
    <Card className="overflow-hidden"><Table columns={['Name', 'Email', 'Role', 'Status', 'Actions']} rows={users.map(u => [u.name, u.email, <select aria-label={`Role for ${u.email}`} className="min-h-10 rounded-lg border border-line bg-white px-2 py-1" disabled={busy} value={u.role} onChange={e => void update(u, { role: e.target.value as Role })}>{(['Borrower', 'Lender', 'Admin', 'Auditor'] as Role[]).map(r => <option key={r} value={r}>{r}</option>)}</select>, <Badge tone={u.enabled ? 'green' : 'slate'}>{u.enabled ? 'Active' : 'Disabled'}</Badge>, <button disabled={busy} className="min-h-11 font-semibold text-brand" onClick={() => void update(u, { enabled: !u.enabled })}>{u.enabled ? 'Disable user' : 'Enable user'}</button>])}/></Card>
  </>
}
function AdminProducts({ products, setProducts, token, onApiError }: { products: LoanProduct[]; setProducts: (p: LoanProduct[] | ((prev: LoanProduct[]) => LoanProduct[])) => void; token?: string; onApiError: (e: unknown) => void }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  async function refresh() {
    if (!token) return
    setBusy(true)
    try { const data = await listProducts(token); setProducts(data.products) } catch (e) { onApiError(e) } finally { setBusy(false) }
  }
  useEffect(() => { if (connected && token) void refresh() }, [token])
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setMsg('')
    const form = e.currentTarget
    const d = new FormData(form)
    const body = { name: String(d.get('name') ?? '').trim(), description: String(d.get('description') ?? '').trim(), minAmount: Number(d.get('minAmount')), maxAmount: Number(d.get('maxAmount')), maxTenureMonths: Number(d.get('maxTenureMonths')), indicativeApr: Number(d.get('indicativeApr')), active: true }
    if (!connected) { setProducts(list => [{ ...body, id: `prod-${list.length + 1}` }, ...list]); setMsg(`Added ${body.name}.`); form.reset(); return }
    if (!token) return
    setBusy(true)
    try { const { product } = await createLoanProduct(token, body); setProducts(list => [product, ...list]); setMsg(`Saved product ${product.name}.`); form.reset() } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }
  async function toggle(p: LoanProduct) {
    if (!connected || !token) { setProducts(list => list.map(x => x.id === p.id ? { ...x, active: !x.active } : x)); return }
    setBusy(true); setErr('')
    try { const { product } = await updateLoanProduct(token, p.id, { active: !p.active }); setProducts(list => list.map(x => x.id === p.id ? product : x)) } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }
  return <>
    <Intro title="Loan Products" desc="Configure simulated loan offerings and parameters."/>
    <Card className="mb-5 p-5">
      <Heading title="Add Loan Product"/>
      <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={e => void add(e)}>
        <Field label="Product name"><input name="name" required className={fieldClass} placeholder="Education Bridge Loan"/></Field>
        <Field label="Description"><input name="description" required className={fieldClass} placeholder="Short-term installment plan"/></Field>
        <Field label="Indicative APR (%)"><input name="indicativeApr" type="number" step="0.1" min={0} max={60} defaultValue={12} required className={fieldClass}/></Field>
        <Field label="Min amount (₹)"><input name="minAmount" type="number" min={1000} defaultValue={10000} required className={fieldClass}/></Field>
        <Field label="Max amount (₹)"><input name="maxAmount" type="number" min={1000} defaultValue={250000} required className={fieldClass}/></Field>
        <Field label="Max tenure (months)"><input name="maxTenureMonths" type="number" min={1} max={120} defaultValue={36} required className={fieldClass}/></Field>
        <div className="sm:col-span-2 lg:col-span-3"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Create Product'}</Button></div>
      </form>
      {msg && <div className="mt-4"><Notice kind="success">{msg}</Notice></div>}
      {err && <div className="mt-4"><Notice kind="error">{err}</Notice></div>}
    </Card>
    <Card className="overflow-hidden"><Table columns={['Product', 'Amount Range', 'Max Tenure', 'Indicative APR', 'Status', 'Action']} rows={products.map(p => [<div><strong>{p.name}</strong><p className="text-xs text-muted">{p.description}</p></div>, `${money(p.minAmount)} – ${money(p.maxAmount)}`, `${p.maxTenureMonths} months`, `${p.indicativeApr}%`, <Badge tone={p.active ? 'green' : 'slate'}>{p.active ? 'Active' : 'Paused'}</Badge>, <button disabled={busy} className="min-h-11 font-semibold text-brand" onClick={() => void toggle(p)}>{p.active ? 'Pause' : 'Activate'}</button>])}/></Card>
  </>
}
const knownPages = ['overview', 'profile', 'identity', 'apply', 'assessment', 'recommendation', 'loans', 'repayments', 'ledger', 'documents', 'settings', 'applications', 'approved', 'rejected', 'review', 'contract', 'reports', 'users', 'products', 'home', 'login', 'register', 'support']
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
  const [products, setProducts] = useState<LoanProduct[]>(initialProducts)
  const [form, setForm] = useState(sample)
  const [profile, setProfile] = useState({ name: sample.name, email: sample.email })
  const [activeUser, setActiveUser] = useState<DemoUser>(initialUsers[0])
  const [formDocs, setFormDocs] = useState<string[]>([])
  const [identity, setIdentity] = useState('Pending')
  const [badCredential, setBadCredential] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [switcher, setSwitcher] = useState(false)
  const [toast, setToast] = useState('')
  const [session, setSession] = useState<Session | null>(null)
  const [checkingSession, setCheckingSession] = useState(connected)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [apiError, setApiError] = useState('')
  const [auditStatus, setAuditStatus] = useState<AuditStatusResponse | null>(null)
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([])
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
  useEffect(() => {
    if (!connected) return
    let ignore = false
    restoreSession().then(s => { if (!ignore) onSession(s, !['login', 'register', 'home'].includes(pageFromHash())) }, () => {}).finally(() => { if (!ignore) setCheckingSession(false) })
    return () => { ignore = true }
  }, [])
  function go(next: string) {
    setPage(next); setToast(''); setDrawer(false); setApiError('')
    window.history.pushState(null, '', `#${next}`)
    window.scrollTo(0, 0)
    requestAnimationFrame(() => main.current?.focus({ preventScroll: true }))
  }
  function signOut() {
    if (connected) void logoutSession(token).catch(() => {})
    setSession(null); setApps([]); setAppId(''); setSwitcher(false)
    setRole('Borrower'); setActiveUser(initialUsers[0]); setForm(sample); setProfile({ name: sample.name, email: sample.email }); setFormDocs([]); setIdentity('Pending')
    go('login')
  }
  function onSession(s: Session, keepRoute = false) {
    const { user } = s
    setSession(s); setApps([]); setAppId(''); setRole(user.role); setActiveUser({ ...user, enabled: user.status !== 'Disabled' })
    setProfile({ name: user.name, email: user.email }); setForm({ ...sample, name: user.name, email: user.email }); setFormDocs([])
    if (!keepRoute) go('overview')
  }
  function applyApiError(e: unknown) {
    if (e instanceof RequestError && e.status === 401) { signOut(); setToast('Your session expired. Sign in again.'); return }
    setApiError(errorText(e))
  }
  async function refreshAuditOverview(activeToken?: string) {
    if (!connected || !activeToken) return
    try {
      const [statusData, listData] = await Promise.all([
        getAuditLedgerStatus(activeToken),
        listAuditLogs(activeToken, { page: 1, limit: 6 }),
      ])
      setAuditStatus(statusData)
      setAuditLogs(listData.logs)
    } catch {
      // Errors on dedicated audit views are surfaced directly inside Ledger.
    }
  }
  useEffect(() => {
    if (!token) {
      setAuditStatus(null)
      setAuditLogs([])
      return
    }
    let ignore = false
    setLoading(true); setApiError('')
    loadLoans(token).then(rows => { if (!ignore) setApps(rows) }, e => { if (!ignore) applyApiError(e) }).finally(() => { if (!ignore) setLoading(false) })
    void refreshAuditOverview(token)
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
      void refreshAuditOverview(token)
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
  const restricted = role === 'Borrower' ? ['applications', 'approved', 'rejected', 'review', 'contract', 'users', 'products', 'reports'] : role === 'Lender' ? ['users', 'products', 'identity', 'apply', 'profile', 'loans', 'repayments', 'support'] : role === 'Auditor' ? knownPages.filter(p => !['overview', 'ledger', 'reports'].includes(p)) : ['identity', 'apply', 'profile', 'loans', 'repayments', 'contract']
  const accessDenied = restricted.includes(page)
  const current = accessDenied ? 'overview' : page
  const label = links.flat().find(l => l[2] === current)?.[0] ?? ({ review: 'Application Review', reports: 'Model Evaluation', recommendation: 'Loan Recommendations', products: 'Loan Products' } as Record<string, string>)[current] ?? 'Workspace'
  if (page === 'home') return <Landing enter={() => go('assessment')} auth={m => go(m.toLowerCase())}/>
  if (checkingSession && page !== 'assessment') return <main className="mx-auto max-w-lg px-5 py-14"><Card className="p-6"><Notice>Restoring your session…</Notice></Card></main>
  if (page === 'login' || page === 'register' || (connected && !session && page !== 'assessment')) return <><Auth key={page} mode={page === 'register' ? 'Register' : 'Login'} setMode={m => go(m.toLowerCase())} enter={enter} onSession={s => onSession(s)} users={users} back={() => go('home')}/>{toast && <div className="mx-auto max-w-lg px-5"><Notice kind="error">{toast}</Notice></div>}</>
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
    <header className="border-b border-line bg-white"><div className="mx-auto flex min-h-[68px] max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-7 lg:px-8"><div className="flex min-w-0 items-center gap-2 text-muted"><button className="grid size-11 shrink-0 place-items-center rounded-lg border border-line lg:hidden" aria-label="Open navigation" onClick={() => setDrawer(true)}><Icon name="menu"/></button><span className="hidden sm:inline">{role} Workspace</span><span className="hidden sm:inline"><Icon name="chevron" size={14}/></span><span className="truncate font-semibold text-ink">{label}</span></div><div className="flex items-center gap-3"><span className="hidden sm:inline-flex"><Badge tone={connected ? 'blue' : 'amber'}><span className={`size-1.5 rounded-full ${connected ? 'bg-blue-600' : 'bg-amber-600'}`}/> {connected ? 'Connected' : 'Demo Mode'}</Badge></span><button onClick={() => setSwitcher(true)} className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-1.5 text-left hover:bg-slate-50" aria-label="Open workspace account menu"><span className="grid size-9 place-items-center rounded-full bg-[#e9efff] font-bold text-blue-800">{activeUser.name.split(' ').map(x => x[0]).slice(0, 2).join('').toUpperCase()}</span><span className="hidden xl:block"><strong className="block">{activeUser.name}</strong><span className="block text-xs text-muted">{role}</span></span><Icon name="down" size={15}/></button><Button kind="secondary" onClick={signOut}>Logout</Button></div></div></header>
    <main ref={main} tabIndex={-1} className="mx-auto max-w-[1600px] px-4 pb-8 pt-6 focus:outline-none sm:px-7 lg:px-8 lg:pt-7">
      {accessDenied && <div className="mb-5"><Notice kind="error">Access denied: your {role} account is not authorized to view that dashboard or route.</Notice></div>}
      {toast && <div className="mb-5"><Notice>{toast}</Notice></div>}
      {apiError && <div className="mb-5"><Notice kind="error">{apiError} {token && <button className="min-h-11 font-semibold underline" onClick={() => { setApiError(''); setLoading(true); void loadLoans(token).then(setApps, applyApiError).finally(() => setLoading(false)) }}>Reload loans</button>}</Notice></div>}
      {loading && <div className="mb-5"><Notice>Loading saved loans…</Notice></div>}
      {current === 'assessment' && <Assessment risk={risk} setRisk={viewRisk} app={selectedApp} go={go} created={scenarioDate} busy={busy} onAssess={connected ? id => { void updateLoan(`/loans/${id}/assess`, 'POST', undefined, 'AI risk assessment updated.').catch(() => {}) } : undefined}/>}
      {current === 'recommendation' && <Recommendation app={selectedApp}/>}
      {current === 'overview' && (role === 'Auditor' ? <AuditorDashboard apps={apps} events={events} auditStatus={auditStatus} go={go}/> : <WorkspaceOverview role={role} apps={role === 'Borrower' ? myApps : apps} events={connected ? [] : role === 'Borrower' ? events.filter(e => myApps.some(a => a.id === e.loan)) : events} auditLogs={auditLogs} auditStatus={auditStatus} users={users} docCount={connected ? 0 : docs.length} go={go} open={open}/>)}
      {current === 'reports' && <Reports apps={role === 'Borrower' ? myApps : apps}/>}
      {current === 'identity' && <><Intro title="Digital Identity Verification" desc="Verify a synthetic digital credential before submitting a loan application."/><div className="mb-5"><Notice>This is a demo digital credential, not government identity verification. No real signature is checked.</Notice></div><Card className="p-6"><Heading title="Demo Identity Profile" aside={<Badge tone={tone(identity)}>{identity === 'Verified' ? 'Verification Successful' : `Verification ${identity}`}</Badge>}/><dl className="my-5 grid gap-4 sm:grid-cols-2">{[['Credential holder', profile.name], ['Credential ID', `DEMO-${demoHash(profile.email).slice(2)}`], ['Credential issuer', 'SmartLend Demo Authority'], ['Created', dateLabel(sessionDate)], ['Digital signature status', identity === 'Verified' ? 'Valid (simulated)' : identity === 'Failed' ? 'Invalid (simulated)' : 'Not checked']].map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="mt-1 font-semibold">{v}</dd></div>)}</dl><label className="mb-4 flex min-h-11 items-center gap-2"><input type="checkbox" checked={badCredential} onChange={e => { setBadCredential(e.target.checked); setIdentity('Pending') }}/> Test a failed demo credential</label><div className="flex flex-wrap gap-3"><Button onClick={() => setIdentity(badCredential ? 'Failed' : 'Verified')}>Verify Identity</Button>{identity === 'Verified' && <Button kind="secondary" onClick={() => go('apply')}>Continue to Application</Button>}</div>{identity === 'Failed' && <div className="mt-4"><Notice kind="error">The simulated signature is invalid. Clear the failure test and verify again.</Notice></div>}</Card></>}
      {current === 'apply' && <LoanForm form={form} setForm={setForm} savedDocs={formDocs} setDocs={setFormDocs} verified={connected || identity === 'Verified'} go={go} save={() => setToast('Draft kept in this browser session. It will reset on refresh.')} submit={submit} busy={busy}/>}
      {['applications', 'approved', 'rejected'].includes(current) && <><Intro title={label} desc="Search and review synthetic applications and their demo decisions."/><Applications key={current} apps={apps} select={open} fixed={current === 'approved' ? 'Approved' : current === 'rejected' ? 'Rejected' : undefined}/></>}
      {current === 'review' && (app ? <Review key={app.id} app={app} go={go} busy={busy} canDecide={role === 'Lender'} onAssess={connected ? id => { void updateLoan(`/loans/${id}/assess`, 'POST', undefined, 'AI risk assessment updated.').catch(() => {}) } : undefined} decide={(status, reason) => { if (connected) void updateLoan(`/loans/${app.id}/decision`, 'PATCH', { status, reason }, 'Decision saved.').catch(() => {}); else change({ ...app, status, reason, approved: status === 'Approved' ? app.amount : 0 }, status === 'Approved' ? 'Lender approval' : 'Lender rejection') }}/> : <Notice>No application to review yet.</Notice>)}
      {current === 'contract' && (app && (!connected || role === 'Lender') ? <Contract app={app} apps={apps} select={setAppId} events={connected ? [] : events} change={change} go={go} busy={busy} token={token} onRegister={connected ? id => updateLoan(`/loans/${id}/blockchain/register`, 'POST', undefined, 'Loan registered on FinTrustLoan contract.') : undefined} onDisburse={connected ? id => updateLoan(`/loans/${id}/disburse`, 'POST', undefined, 'Simulated disbursement executed on smart contract.') : undefined}/> : <Notice>Disbursement is available to lenders with a saved loan application.</Notice>)}
      {current === 'ledger' && <Ledger events={events} setEvents={setEvents} readOnly={role === 'Auditor'} role={role} token={token} onAuditUpdated={s => setAuditStatus(s)}/>}
      {current === 'documents' && <Documents docs={docs} setDocs={setDocs}/>}
      {['loans', 'repayments'].includes(current) && <Tracking apps={myApps} repayments={current === 'repayments'} go={go} pay={connected ? (id, amount, requestId) => updateLoan(`/loans/${id}/repayments`, 'POST', { amount, requestId }, 'Simulated payment saved. Your balance and reminder have been updated.') : undefined}/>}
      {current === 'support' && <Support token={token ?? ''} admin={role === 'Admin'}/>}
      {current === 'users' && <AdminUsers users={users} setUsers={setUsers} token={token} onApiError={applyApiError}/>}
      {current === 'products' && <AdminProducts products={products} setProducts={setProducts} token={token} onApiError={applyApiError}/>}
      {current === 'profile' && <><Intro title="My Profile" desc="Review your synthetic identity and update sample financial details."/><Card className="p-6"><Heading title={profile.name} desc={profile.email} aside={<Badge tone={tone(identity)}>{identity}</Badge>}/><div className="mt-5 grid gap-4 sm:grid-cols-3">{([['income', 'Monthly income (₹)'], ['expense', 'Monthly expenses (₹)'], ['debt', 'Existing monthly debt (₹)']] as const).map(([key, text]) => <Field key={key} label={text}><input type="number" min={key === 'income' ? 1 : 0} className={fieldClass} value={form[key]} onChange={e => setForm({ ...form, [key]: Math.max(0, Number(e.target.value)) })}/></Field>)}</div><p className="mt-3 text-muted">Updates are kept in the current application draft.</p><div className="mt-4 flex flex-wrap gap-3"><Button onClick={() => go('identity')}>Open Identity Verification</Button><Button kind="secondary" onClick={() => go('apply')}>Open Application Draft</Button></div></Card></>}
      {current === 'settings' && <><Intro title="Settings" desc="Manage your active workspace session."/><Card className="p-6"><Heading title="Session Controls" desc={connected ? 'Authenticated via server-issued JWT and HttpOnly session cookie.' : 'Changes are kept in memory and reset on refresh.'}/><div className="mt-4 flex flex-wrap gap-3"><Button onClick={() => setSwitcher(true)}>Account Menu</Button><Button kind="secondary" onClick={signOut}>Logout</Button></div></Card></>}
      <footer className="mt-7 flex flex-wrap justify-between gap-2 border-t border-line pt-4 text-muted"><span>SmartLend AI · Demonstration workspace</span><button className="min-h-11 font-semibold text-brand" onClick={() => go('home')}>Platform home <span aria-hidden="true">↗</span></button></footer>
    </main>
    {switcher && <Modal title={connected ? 'Account' : 'Switch demo workspace'} close={() => setSwitcher(false)}>{connected ? <div className="grid gap-3">
      <p className="text-muted">{session ? `Signed in as ${session.user.name} · ${session.user.role}` : 'Sign in to access the MongoDB-backed workspace.'}</p>
      {session && <Button kind="secondary" disabled={busy || !!session.user.walletAddress} onClick={async () => {
        setBusy(true)
        try { const { user } = await walletAuth('link', token); setSession({ ...session, user }); setSwitcher(false); setToast('MetaMask wallet linked.') } catch (e) { setSwitcher(false); applyApiError(e) } finally { setBusy(false) }
      }}>{session.user.walletAddress ? 'MetaMask Linked' : 'Link MetaMask Wallet'}</Button>}
      <Button onClick={() => session ? signOut() : (setSwitcher(false), go('login'))}>{session ? 'Sign Out' : 'Sign In'}</Button>
    </div> : <><p className="mb-4 text-muted">Preview another role using synthetic data. This does not authenticate an account.</p><div className="grid gap-2">{(['Borrower', 'Lender', 'Admin', 'Auditor'] as Role[]).map(r => <Button key={r} kind={r === role ? 'primary' : 'secondary'} onClick={() => { const u = users.find(x => x.role === r && x.enabled); if (!u) { setToast(`No enabled ${r.toLowerCase()} demo user is available.`); setSwitcher(false); return }; setSwitcher(false); enter(r) }}>{r}</Button>)}</div></>}<div className="mt-4 flex flex-wrap gap-2">{!connected && <Button kind="secondary" onClick={() => { setSwitcher(false); go('login') }}>Demo Login</Button>}<Button kind="secondary" onClick={() => { setSwitcher(false); go('home') }}>Platform Home</Button></div></Modal>}
  </div>
}
