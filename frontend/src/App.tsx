import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { features, scenarios, sample, initialApps, initialEvents, affordability, addEvent, integrity, demoHash, money, dateAt, dateLabel, stamp, RISK_CLASSES, REPAYMENT_HISTORY_OPTIONS, INCOME_STABILITY_OPTIONS, PREVIOUS_DEFAULT_OPTIONS, DEFAULT_BENCHMARK_APR_PERCENT, DATASET_VERSION, SYNTHETIC_DISCLAIMER, computePreviewRatios, formatFeatureValue } from './demo'
import type { Role, Risk, RiskExplanation, Application, Status, Form, ClassProbabilities } from './demo'
import { api, connected, loadLoans, restoreSession, logoutSession, listUsers, createUserAccount, createLenderAccount, resetLenderPassword, changePassword, updateUserAccount, listProducts, createLoanProduct, updateLoanProduct, getLoanBlockchain, listAuditLogs, getAuditLog, verifyAuditLedger, getAuditLedgerStatus, getDocumentStorageStatus, listDocuments, uploadDocument, downloadDocument, verifyDocument, archiveDocument, validateClientDocumentFile, safeGatewayHref, getAiMetrics, DOCUMENT_CATEGORIES, ALLOWED_DOCUMENT_EXTENSIONS, toApp, appPayload, walletAuth, errorText, RequestError } from './api'
import type { AiMetricsResponse, AuditLogEntry, AuditStatusResponse, AuditVerificationResponse, DocumentCategory, DocumentRecord, DocumentStorageStatus, DocumentVerificationResult, LoanBlockchainResponse, LoanProduct, Session, SessionUser, Ticket } from './api'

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
  Auditor: [[['Overview', 'overview', 'overview'], ['Blockchain Explorer', 'chain', 'ledger'], ['IPFS Documents', 'folder', 'documents'], ['Reports & Analytics', 'chart', 'reports']]],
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
function Gauge({ risk, probabilityValue, labelText }: { risk: Risk; probabilityValue?: number | null; labelText?: string }) {
  const raw = typeof probabilityValue === 'number' ? probabilityValue : scenarios[risk].highRiskPercent
  const probability = Math.max(0, Math.min(100, Number(raw.toFixed(1))))
  const angle = Math.PI * (1 - probability / 100)
  const stroke = risk === 'Low' ? '#0f766e' : risk === 'High' ? '#dc2626' : '#d97706'
  return <svg viewBox="0 0 280 157" role="img" aria-label={`${labelText ?? (typeof probabilityValue === 'number' ? 'High-risk probability' : 'Illustrative high-risk share')}: ${probability}% on a 0 to 100 percent scale`} className="mx-auto mt-4 w-full max-w-[270px]">
    <path d="M35 130 A105 105 0 0 1 245 130" pathLength="100" fill="none" stroke="#e8eef8" strokeWidth="16" strokeLinecap="round"/>
    <path d="M35 130 A105 105 0 0 1 245 130" pathLength="100" fill="none" stroke={stroke} strokeWidth="16" strokeLinecap="round" strokeDasharray={`${probability} 100`}/>
    <circle cx={140 + 105 * Math.cos(angle)} cy={130 - 105 * Math.sin(angle)} r="5" fill="white"/>
    <text x="140" y="98" textAnchor="middle" fill="#10233d" fontSize="37" fontWeight="800">{probability}%</text>
    <text x="140" y="122" textAnchor="middle" fill="#52627a" fontSize="13">{labelText ?? (typeof probabilityValue === 'number' ? 'Predicted probability' : 'Illustrative probability')}</text>
    <text x="35" y="155" textAnchor="middle" fill="#52627a" fontSize="13">0%</text><text x="245" y="155" textAnchor="middle" fill="#52627a" fontSize="13">100%</text>
  </svg>
}
function ClassProbabilityBars({ probabilities, predictedRisk, illustrative = false }: { probabilities: ClassProbabilities; predictedRisk?: Risk | null; illustrative?: boolean }) {
  const colorMap: Record<Risk, string> = { Low: 'bg-teal-600', Medium: 'bg-amber-500', High: 'bg-red-600' }
  return <div className="mt-4 space-y-2.5">
    {RISK_CLASSES.map(cls => {
      const pct = Math.max(0, Math.min(100, (probabilities[cls] ?? 0) * 100))
      const isPred = predictedRisk === cls
      return <div key={cls}>
        <div className="mb-1 flex items-center justify-between text-sm">
          <span className={isPred ? 'font-bold text-ink' : 'text-muted'}>{cls} Risk{isPred ? ' (predicted)' : ''}</span>
          <strong className="tabular-nums">{pct.toFixed(1)}%</strong>
        </div>
        <div className="h-2.5 rounded-full bg-slate-100">
          <div className={`h-full rounded-full ${colorMap[cls]}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
    })}
    <p className="pt-1 text-xs text-muted">{illustrative ? 'Illustrative Demo Mode class probabilities (not measured by a trained model).' : 'Three-class probability distribution (class order: Low, Medium, High).'}</p>
  </div>
}
function Shap({ risk, explanations, modelName }: { risk: Risk; explanations?: RiskExplanation[]; modelName?: string | null }) {
  const [expanded, setExpanded] = useState(false)
  const items = explanations?.length
    ? explanations.map(e => ({ name: e.feature, label: e.label, effect: e.effect_pp }))
    : features.map(f => ({ name: f.name, label: f.label, effect: scenarios[risk].effects[f.name] ?? 0 }))
  const maxScale = Math.max(8, ...items.map(x => Math.abs(x.effect)))
  return <Card className="p-5 sm:p-6"><Heading title="Feature Sensitivity (High-Risk Shift)" desc={explanations?.length ? 'Baseline-shift contribution of each pre-decision feature to High-risk probability.' : 'Illustrative example of how borrower features could shift High-risk probability.'} aside={<Badge tone="slate">{explanations?.length ? (modelName || 'ML Model') : 'Illustrative Demo'}</Badge>} />
    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted"><span className="flex items-center gap-2"><i className="size-2.5 rounded-sm bg-[#109788]" /> Decreases High-risk prob.</span><span className="flex items-center gap-2"><i className="size-2.5 rounded-sm bg-[#df6d65]" /> Increases High-risk prob.</span></div>
    <div className="mt-4 grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_48px] gap-x-2 sm:gap-x-3">
      {items.slice(0, expanded ? items.length : 6).map(item => <div className="contents" key={item.name}><div className="flex min-h-[35px] items-center py-1 leading-tight" title={item.name}>{item.label}</div><div className="relative border-b border-dashed border-slate-100"><div className="absolute inset-y-0 left-1/2 border-l border-slate-300" /><div className={`absolute top-1/2 h-3 -translate-y-1/2 rounded-sm ${item.effect < 0 ? 'right-1/2 bg-[#109788]' : 'left-1/2 bg-[#df6d65]'}`} style={{ width: `${Math.min(50, Math.abs(item.effect) / maxScale * 50)}%` }} /></div><div className={`self-center text-right font-semibold tabular-nums ${item.effect < 0 ? 'text-teal-800' : 'text-red-800'}`}>{item.effect > 0 ? '+' : item.effect < 0 ? '−' : ''}{Math.abs(item.effect).toFixed(1)}</div></div>)}
      <div /><div className="mt-1 flex justify-between text-xs text-muted"><span>−{maxScale.toFixed(0)} pp</span><span>0</span><span>+{maxScale.toFixed(0)} pp</span></div><div />
    </div>
    <div className="mt-3 border-t border-line pt-1"><button className="flex min-h-11 items-center gap-2 font-semibold text-brand" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>{expanded ? 'Show main features' : `View all ${items.length} features`}<Icon name="down" size={15} /></button></div>
  </Card>
}
function Assessment({ risk, setRisk, app, go, created, onAssess, busy = false }: { risk: Risk; setRisk: (s: Risk) => void; app: Application; go: (p: string) => void; created: string; onAssess?: (id: string) => void; busy?: boolean }) {
  const saved = connected && app.id !== 'Demo draft' ? app.riskAssessment : undefined
  const isCompleted = saved?.status === 'Completed' && !!saved.risk
  const displayRisk: Risk = isCompleted && saved.risk ? saved.risk : risk
  const classProbs: ClassProbabilities = isCompleted && saved.classProbabilities
    ? saved.classProbabilities
    : scenarios[displayRisk].classProbabilities
  const highRiskPct = isCompleted && typeof saved.highRiskProbability === 'number'
    ? Number((saved.highRiskProbability * 100).toFixed(1))
    : isCompleted && typeof saved.probabilityPercent === 'number'
      ? saved.probabilityPercent
      : scenarios[displayRisk].highRiskPercent
  const confidencePct = isCompleted && typeof saved.confidence === 'number'
    ? `${(saved.confidence * 100).toFixed(1)}%`
    : `${(classProbs[displayRisk] * 100).toFixed(1)}%`
  const derived = (isCompleted && saved.derivedMetrics) || app.derivedMetrics || computePreviewRatios({
    income: app.income,
    expense: app.expense,
    debt: app.debt,
    savingsBalance: app.savingsBalance ?? 0,
    amount: app.amount,
    tenure: app.tenure,
    benchmarkAprPercent: app.benchmarkAprPercent ?? DEFAULT_BENCHMARK_APR_PERCENT,
  })
  const appFeatureValues: Record<string, number | string> = {
    monthly_income_inr: app.income,
    monthly_expenses_inr: app.expense,
    existing_monthly_emi_inr: app.debt,
    existing_loan_count: app.existingLoanCount ?? 0,
    repayment_history: app.history,
    late_payments_last_12_months: app.latePaymentsLast12Months ?? 0,
    previous_default: app.previousDefault ?? 'No',
    income_stability: app.stability,
    employment_duration_months: app.employmentDurationMonths ?? 0,
    savings_balance_inr: app.savingsBalance ?? 0,
    requested_loan_amount_inr: app.amount,
    loan_tenure_months: app.tenure,
    estimated_new_emi_inr: derived.estimatedNewEmiInr,
    debt_to_income_ratio: derived.debtToIncomeRatio,
    expense_to_income_ratio: derived.expenseToIncomeRatio,
    loan_to_annual_income_ratio: derived.loanToAnnualIncomeRatio,
    savings_to_loan_ratio: derived.savingsToLoanRatio,
  }
  return <>
    <Intro eyebrow="Three-Class Credit Intelligence" title="AI-Powered Credit Risk Analysis" desc="Evaluate borrower risk across Low, Medium, and High categories using 12 raw pre-decision inputs and 5 server-computed financial ratios." actions={!isCompleted ? <Field label="Illustrative scenario"><select className={fieldClass} value={risk} onChange={e => setRisk(e.target.value as Risk)}>{RISK_CLASSES.map(s => <option key={s} value={s}>{s} risk scenario</option>)}</select></Field> : <div className="flex flex-wrap gap-2"><Badge tone={tone(displayRisk)}>{app.id} · {displayRisk} Risk</Badge>{saved.modelVersion && <Badge tone="slate">{saved.modelVersion}</Badge>}</div>} />
    {isCompleted ? <Notice kind="info"><strong>Model-based assessment for {app.id}.</strong> {saved.datasetVersion ? `Dataset: ${saved.datasetVersion}. ` : ''}{SYNTHETIC_DISCLAIMER}</Notice>
      : saved ? <Notice kind={saved.status === 'Failed' ? 'error' : 'info'}><strong>AI assessment {saved.status.toLowerCase()} for {app.id}.</strong> {saved.error || 'No model prediction has been recorded yet.'} {onAssess && <button className="ml-2 min-h-11 font-semibold underline" disabled={busy} onClick={() => onAssess(app.id)}>{busy ? 'Assessing…' : 'Retry AI Assessment'}</button>}</Notice>
      : <Notice><strong>Illustrative Demo Mode only.</strong> {SYNTHETIC_DISCLAIMER} Below are example scenarios — no trained model prediction is active.</Notice>}
    <div className="my-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Metric title="Predicted risk band" value={<span className={displayRisk === 'Low' ? 'text-emerald-800' : displayRisk === 'High' ? 'text-red-800' : 'text-amber-800'}>{displayRisk} Risk</span>} detail={isCompleted ? `Class order: Low, Medium, High` : 'Illustrative Demo Mode'} icon="shield" color="amber"/>
      <Metric title="High-risk probability" value={`${highRiskPct}%`} detail={`Class confidence: ${confidencePct}`} icon="activity"/>
      <Metric title={isCompleted ? 'Active model' : 'Dataset version'} value={<span className="text-[18px] break-all">{isCompleted ? (saved.model || 'Scikit-learn') : 'SmartLend Synthetic'}</span>} detail={isCompleted ? `v${saved.modelVersion || '—'} · ${saved.datasetVersion || DATASET_VERSION}` : '10,000 rows · 3 classes · Not connected'} icon="layers" color="violet"/>
      <Metric title={isCompleted ? 'Assessed on' : 'Scenario displayed'} value={<span className="text-[20px]">{dateLabel(isCompleted && saved.assessedAt ? saved.assessedAt : created)}</span>} detail={isCompleted ? `Loan ${app.id}` : 'Demo session timestamp'} icon="clock" color="teal"/>
    </div>
    <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <Shap risk={displayRisk} explanations={isCompleted ? saved.explanations : undefined} modelName={isCompleted ? saved.model : undefined} />
      <Card className="p-5 sm:p-6">
        <Heading title="Three-Class Probabilities" desc="High-risk gauge & full class distribution" />
        <Gauge risk={displayRisk} probabilityValue={isCompleted ? highRiskPct : undefined} labelText={isCompleted ? 'High-risk probability' : 'Illustrative High-risk'} />
        <ClassProbabilityBars probabilities={classProbs} predictedRisk={displayRisk} illustrative={!isCompleted} />
        {!isCompleted && <div className="mt-4 flex flex-wrap justify-center gap-2">{RISK_CLASSES.map(s => <button key={s} aria-pressed={risk === s} onClick={() => setRisk(s)} className={`min-h-11 rounded-lg border px-3 font-medium ${risk === s ? 'border-blue-200 bg-blue-50 text-blue-800' : 'border-line text-muted hover:bg-slate-50'}`}>{s}</button>)}</div>}
      </Card>
    </div>
    <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <Card className="p-5 sm:p-6"><Heading title="Financial Risk Explanation" aside={<Badge tone={tone(displayRisk)}>{displayRisk} risk{isCompleted ? '' : ' example'}</Badge>} /><p className="mt-3 leading-relaxed text-muted">{isCompleted ? (saved.note || `Top contributing factors reflect how ${app.id}'s 12 raw inputs and 5 server-computed financial ratios shifted the High-risk probability relative to the training baseline.`) : (displayRisk === 'Low' ? 'In this illustrative example, low loan-to-annual-income ratio, low debt-to-income ratio, and zero recent late payments align with Low risk.' : displayRisk === 'High' ? 'In this illustrative example, high debt-to-income ratio, high loan-to-annual-income ratio, repeated late payments, and a prior default align with High risk.' : 'In this illustrative example, moderate debt burden and a single late payment place the borrower in the Medium risk tier.') + ' These values are illustrative examples and not measured model metrics.'}</p><button onClick={() => go('reports')} className="mt-3 flex min-h-11 items-center gap-2 font-semibold text-brand">View model evaluation & dataset analytics <Icon name="arrow" size={16} /></button></Card>
      <Card className="p-5 sm:p-6"><Heading title="Loan Affordability" desc={`Budget estimate for ${app.id}, separate from model risk.`} /><p className="mt-3 text-2xl font-bold">{money(affordability(app).suggested)}</p><p className="mt-1 text-xs text-muted">Benchmark EMI ({derived.benchmarkAprPercent}% APR): {money(derived.estimatedNewEmiInr)}/mo</p><button onClick={() => go('recommendation')} className="mt-2 flex min-h-11 items-center gap-2 font-semibold text-brand">View recommendation <Icon name="arrow" size={16} /></button></Card>
    </div>
    <Card className="mt-5 p-5 sm:p-6"><Heading title="Financial Health Overview" desc={`${isCompleted ? 'Submitted' : 'Synthetic'} application budget · ${app.id}`} /><Bars data={[['Monthly income', app.income], ['Monthly expenses', app.expense], ['Existing monthly EMI', app.debt], ['Savings balance', app.savingsBalance ?? 0], ['Estimated new EMI', derived.estimatedNewEmiInr]]} /></Card>
    <Card className="mt-5 overflow-hidden">
      <div className="p-5 sm:p-6">
        <Heading title="Pre-Decision Feature Snapshot (17 Features)" desc="SmartLend Synthetic INR Dataset (10,000 rows, 21 columns) · 12 raw inputs + 5 server-computed financial ratios." />
        <p className="mt-3 text-muted"><strong className="text-ink">risk_category</strong> is the three-class target ordered consistently as <strong className="text-ink">Low, Medium, High</strong>. Excluded from ML features: <code className="text-xs text-blue-800">application_id</code>, <code className="text-xs text-blue-800">borrower_name</code>, and <code className="text-xs text-blue-800">annual_interest_rate_percent</code> (post-decision pricing — prevents temporal target leakage).</p>
      </div>
      <Table
        columns={['Dataset feature', 'Source', isCompleted ? 'Evaluated value' : 'Scenario / draft value', 'Definition']}
        rows={features.map(f => {
          const matched = isCompleted ? saved.explanations.find(e => e.feature === f.name) : undefined
          const rawVal = matched ? matched.value : (isCompleted ? appFeatureValues[f.name] : scenarios[displayRisk].values[f.name])
          return [
            <code className="break-all text-sm text-blue-800">{f.name}</code>,
            <Badge tone={f.group === 'derived' ? 'blue' : 'slate'}>{f.group === 'derived' ? 'Server-derived' : 'Raw input'}</Badge>,
            formatFeatureValue(f, rawVal ?? '—'),
            f.note,
          ]
        })}
      />
    </Card>
  </>
}
function Bars({ data }: { data: [string, number][] }) {
  const max = Math.max(1, ...data.map(d => d[1]))
  return <div className="mt-5 grid gap-4">{data.map(([label, n], i) => <div key={label}><div className="mb-1.5 flex justify-between gap-3"><span>{label}</span><strong>{money(n)}</strong></div><div className="h-2.5 rounded-full bg-slate-100"><div className={`h-full rounded-full ${i ? 'bg-teal-600' : 'bg-brand'}`} style={{ width: `${Math.max(0, n) / max * 100}%` }} /></div></div>)}</div>
}
function Recommendation({ app }: { app: Application }) {
  const [details, setDetails] = useState(false)
  const a = affordability(app)
  return <><Intro title="Your Personalized Loan Recommendation" desc={`Budget-based estimate for ${app.id} · Not a guarantee of approval.`} /><Notice>No model or lender decision is used in this calculation. It applies the fixed {DEFAULT_BENCHMARK_APR_PERCENT}% benchmark annual interest rate and the affordability budget rule (prototype decision support only).</Notice><div className="my-5 grid gap-4 sm:grid-cols-3"><Metric title="Requested loan" value={money(app.amount)} detail="Application principal" icon="file"/><Metric title="Suggested affordable loan" value={money(a.suggested)} detail={a.suggested === app.amount ? 'Within budget rule' : a.suggested ? 'Below requested amount' : 'No affordable amount identified'} icon="target" color="teal"/><Metric title="Suggested tenure" value={`${app.tenure} months`} detail="Uses requested repayment term" icon="clock" color="violet"/></div><div className="grid gap-5 lg:grid-cols-2"><Card className="p-6"><Heading title="Loan Amount Comparison" /><Bars data={[['Requested loan', app.amount], ['Suggested loan', a.suggested]]} /></Card><Card className="p-6"><Heading title="Why This Recommendation?" /><p className="my-4 text-muted">After expenses and existing EMI obligations, the budget has <strong>{money(a.disposable)}</strong> left each month. The estimated monthly installment is <strong>{money(a.installment)}</strong>, or <strong>{a.disposable > 0 ? (a.installment / a.disposable * 100).toFixed(1) + '%' : 'not applicable'}</strong> of disposable income.</p><Button kind="secondary" onClick={() => setDetails(!details)}>{details ? 'Hide Detailed Calculation' : 'View Detailed Calculation'}</Button>{details && <div className="mt-4"><Notice>{money(app.income)} income − {money(app.expense)} expenses − {money(app.debt)} existing EMI = {money(a.disposable)} disposable income. Cap: min(36% of disposable, 40% of income − existing EMI) = {money(a.maxPayment)}. At {DEFAULT_BENCHMARK_APR_PERCENT}% APR ({(DEFAULT_BENCHMARK_APR_PERCENT / 12).toFixed(2)}% monthly) for {app.tenure} months, the requested loan would cost {money(a.requestedPayment)}/month.</Notice></div>}</Card></div></>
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
      const result = await action()
      if (successMessage) setSuccess(successMessage)
      onSession(result)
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
        void signIn(() => api<Session>('/auth/register', undefined, 'POST', { name: nameValue, email: emailValue, phone: phoneValue, password: passwordValue, role: 'Borrower' }), 'Borrower account created. Redirecting to your dashboard…')
      } else {
        setSuccess('Borrower account registered in demo workspace. Redirecting…')
        enter('Borrower', nameValue, emailValue)
      }
      return
    }
    if (!passwordValue) { setError('Enter your password.'); return }
    if (!loginRole) { setError('Please select your role before signing in.'); return }
    if (connected) {
      void signIn(() => api<Session>('/auth/login', undefined, 'POST', { email: emailValue, password: passwordValue, role: loginRole }))
    } else {
      const matched = users.find(u => u.email.toLowerCase() === emailValue)
      if (matched && matched.role !== loginRole) {
        setError('Invalid email, password, or selected role. Please verify your credentials and try again.')
        return
      }
      enter(loginRole, undefined, emailValue)
    }
  }
  return <main className="mx-auto max-w-lg px-5 py-10"><button onClick={back} className="mb-6 min-h-11 text-brand">← Back to home</button><Card className="p-6 sm:p-8"><div className="flex flex-wrap items-center justify-between gap-2"><Logo/><Badge tone={connected ? 'green' : 'amber'}>{connected ? 'Live MongoDB API' : 'Demo Mode (In-Memory)'}</Badge></div><div className="mt-6"><Intro title={register ? 'Create a FinTrust account' : 'Sign in to FinTrust'} desc={connected ? 'Use synthetic values only. Accounts and loans are saved directly to MongoDB.' : 'Demo workspace preview — no backend API connected. Accounts and loans are stored only in browser memory.'} /></div><Notice>{register ? 'Public registration creates Borrower accounts only. Lender, Admin, and Auditor accounts are provisioned by an Administrator.' : connected ? 'Sign in with your registered email, password, and matching role.' : 'Set VITE_API_BASE_URL=/api/v1 and start the backend to persist accounts and loans to MongoDB Atlas.'}</Notice><form className="mt-5 grid gap-4" noValidate onSubmit={submit}>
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
  { title: 'Financial information', fields: [['income', 'Monthly income (₹)'], ['expense', 'Monthly expenses (₹)'], ['debt', 'Existing monthly EMI (₹)'], ['existingLoanCount', 'Existing loan count'], ['savingsBalance', 'Savings balance (₹)'], ['employmentDurationMonths', 'Employment duration (months)'], ['history', 'Repayment history'], ['latePaymentsLast12Months', 'Late payments (last 12 months)'], ['previousDefault', 'Previous default'], ['stability', 'Income stability']] },
  { title: 'Loan information', fields: [['amount', 'Requested amount (₹)'], ['tenure', 'Tenure (months)'], ['purpose', 'Loan purpose']] },
  { title: 'Supporting documents', fields: [] },
]
type LoanDocSlot = {
  category: DocumentCategory
  label: string
  status: 'idle' | 'uploading' | 'uploaded' | 'error'
  progress: number
  fileName: string
  error: string
  record?: DocumentRecord
}
const defaultLoanDocSlots: LoanDocSlot[] = [
  { category: 'Aadhaar Card', label: 'Aadhaar Card (masked copy, PDF/JPG/PNG/WEBP)', status: 'idle', progress: 0, fileName: '', error: '' },
  { category: 'PAN Card', label: 'PAN Card (masked copy, PDF/JPG/PNG/WEBP)', status: 'idle', progress: 0, fileName: '', error: '' },
  { category: 'Bank Statement', label: 'Bank Statement (recent months, PDF/JPG/PNG/WEBP)', status: 'idle', progress: 0, fileName: '', error: '' },
]
function LoanForm({ form, setForm, savedDocs, setDocs, docSlots, setDocSlots, token, verified, go, save, submit, busy = false }: {
  form: Form
  setForm: (f: Form) => void
  savedDocs: string[]
  setDocs: (f: string[]) => void
  docSlots: LoanDocSlot[]
  setDocSlots: (s: LoanDocSlot[] | ((prev: LoanDocSlot[]) => LoanDocSlot[])) => void
  token?: string
  verified: boolean
  go: (s: string) => void
  save: () => void
  submit: (documentIds: string[]) => void
  busy?: boolean
}) {
  const [step, setStep] = useState(0)
  const hasUploading = docSlots.some(s => s.status === 'uploading')
  const hasUploadError = docSlots.some(s => s.status === 'error')
  const uploadedIds = docSlots.filter(s => s.status === 'uploaded' && s.record).map(s => s.record!.documentId)

  async function handleFileSelect(index: number, file?: File) {
    if (!file) return
    if (!connected || !token) {
      const files = [...savedDocs]
      files[index] = file.name
      setDocs(files)
      return
    }
    const validationErr = validateClientDocumentFile(file)
    if (validationErr) {
      setDocSlots(prev => prev.map((slot, i) => i === index ? { ...slot, status: 'error', progress: 0, fileName: file.name, error: validationErr, record: undefined } : slot))
      return
    }
    setDocSlots(prev => prev.map((slot, i) => i === index ? { ...slot, status: 'uploading', progress: 5, fileName: file.name, error: '', record: undefined } : slot))
    try {
      const category = docSlots[index].category
      const { document } = await uploadDocument(token, file, {
        documentType: category,
        onProgress: progress => setDocSlots(prev => prev.map((slot, i) => i === index ? { ...slot, progress } : slot)),
      })
      setDocSlots(prev => prev.map((slot, i) => i === index ? { ...slot, status: 'uploaded', progress: 100, error: '', record: document } : slot))
    } catch (e) {
      setDocSlots(prev => prev.map((slot, i) => i === index ? { ...slot, status: 'error', progress: 0, error: errorText(e), record: undefined } : slot))
    }
  }

  function clearSlot(index: number) {
    setDocSlots(prev => prev.map((slot, i) => i === index ? { ...slot, status: 'idle', progress: 0, fileName: '', error: '', record: undefined } : slot))
  }

  const previewRatios = computePreviewRatios({
    income: form.income,
    expense: form.expense,
    debt: form.debt,
    savingsBalance: form.savingsBalance,
    amount: form.amount,
    tenure: form.tenure,
  })
  const selectOptions: Partial<Record<keyof Form, readonly string[]>> = {
    history: REPAYMENT_HISTORY_OPTIONS,
    stability: INCOME_STABILITY_OPTIONS,
    previousDefault: PREVIOUS_DEFAULT_OPTIONS,
  }

  return <><Intro title="Apply for a Loan" desc="Complete this four-step application. Derived financial ratios are computed authoritatively on the server."/><div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">{groups.map((g, i) => <div key={g.title} aria-current={i === step ? 'step' : undefined} className={`border-t-4 px-2 py-3 font-semibold ${i <= step ? 'border-brand text-brand' : 'border-line text-muted'}`}>{i + 1}. {g.title}</div>)}</div>
    {!verified && <div className="mb-4"><Notice>Verify a demo identity before submitting. <button className="min-h-11 font-semibold underline" onClick={() => go('identity')}>Go to identity verification</button></Notice></div>}
    <Card className="p-6"><Heading title={groups[step].title} desc={`Step ${step + 1} of ${groups.length}`} /><form className="mt-5" onSubmit={e => { e.preventDefault(); if (step < 3) setStep(step + 1); else if (!hasUploading && !hasUploadError) submit(uploadedIds) }}><div className="grid gap-4 sm:grid-cols-2">{groups[step].fields.map(([key, label]) => {
      const options = selectOptions[key]
      if (options) {
        return <Field key={key} label={label}><select className={fieldClass} required value={String(form[key])} onChange={e => setForm({ ...form, [key]: e.target.value })}>{options.map(opt => <option key={opt} value={opt}>{opt}</option>)}</select></Field>
      }
      return <Field key={key} label={label}><input className={fieldClass} required value={form[key]} type={key === 'email' ? 'email' : typeof form[key] === 'number' ? 'number' : 'text'} min={['amount', 'income', 'tenure'].includes(key) ? 1 : 0} max={key === 'tenure' ? 120 : key === 'existingLoanCount' ? 50 : key === 'latePaymentsLast12Months' ? 60 : key === 'employmentDurationMonths' ? 600 : undefined} onChange={e => setForm({ ...form, [key]: typeof form[key] === 'number' ? Number(e.target.value) : e.target.value })}/></Field>
    })}
    {step === 1 && <div className="sm:col-span-2 mt-2 rounded-lg border border-blue-200/80 bg-[#edf4ff]/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-sm text-[#23447a]">Live Ratio Preview (recomputed server-side on submit)</strong>
        <Badge tone="blue">{DEFAULT_BENCHMARK_APR_PERCENT}% Benchmark APR</Badge>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
        <div><dt className="text-muted">Est. New EMI</dt><dd className="font-semibold tabular-nums">{money(previewRatios.estimatedNewEmiInr)}</dd></div>
        <div><dt className="text-muted">Debt / Income</dt><dd className={`font-semibold tabular-nums ${previewRatios.debtToIncomeRatio > 0.6 ? 'text-red-800' : 'text-ink'}`}>{previewRatios.debtToIncomeRatio.toFixed(3)}</dd></div>
        <div><dt className="text-muted">Expense / Income</dt><dd className="font-semibold tabular-nums">{previewRatios.expenseToIncomeRatio.toFixed(3)}</dd></div>
        <div><dt className="text-muted">Loan / Annual Inc.</dt><dd className="font-semibold tabular-nums">{previewRatios.loanToAnnualIncomeRatio.toFixed(3)}</dd></div>
        <div><dt className="text-muted">Savings / Loan</dt><dd className="font-semibold tabular-nums">{previewRatios.savingsToLoanRatio.toFixed(3)}</dd></div>
      </dl>
      <p className="mt-2 text-xs text-muted">Client preview only — derived ratios are never transmitted or trusted by the backend API.</p>
    </div>}
    {step === 3 && <div className="sm:col-span-2"><Notice>Upload masked sample copies only. Files are encrypted with AES-256-GCM (HKDF per-document key) before Pinata IPFS storage. SHA-256 checks prove file integrity only — not Aadhaar/PAN authenticity or ownership.</Notice></div>}
    {step === 3 && docSlots.map((slot, i) => <div key={slot.category} className="grid gap-2 rounded-lg border border-line bg-slate-50/50 p-4">
      <Field label={slot.label}>
        <input className={fieldClass} type="file" accept={ALLOWED_DOCUMENT_EXTENSIONS.join(',')} disabled={slot.status === 'uploading'} onChange={e => { void handleFileSelect(i, e.target.files?.[0]); e.target.value = '' }}/>
      </Field>
      {!connected && savedDocs[i] && <span className="break-all text-xs text-muted">Demo filename selected: {savedDocs[i]} (not uploaded)</span>}
      {connected && slot.status === 'uploading' && <div className="space-y-1">
        <div className="flex justify-between text-xs text-muted"><span>Encrypting & uploading {slot.fileName}…</span><span>{slot.progress}%</span></div>
        <div className="h-2 rounded-full bg-slate-200"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${slot.progress}%` }}/></div>
      </div>}
      {connected && slot.status === 'uploaded' && slot.record && <div className="space-y-1 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone="green">Encrypted & Pinned to IPFS</Badge>
          <button type="button" className="font-semibold text-red-700 hover:underline" onClick={() => clearSlot(i)}>Remove attachment</button>
        </div>
        <p className="truncate text-ink"><strong>{slot.record.documentName}</strong> ({formatBytes(slot.record.fileSize)})</p>
        <p className="break-all text-muted">CID: <code className="text-blue-800">{slot.record.ipfsCid}</code></p>
      </div>}
      {connected && slot.status === 'error' && <div className="flex flex-wrap items-start justify-between gap-2 text-xs text-red-800">
        <span>{slot.error}</span>
        <button type="button" className="font-semibold underline" onClick={() => clearSlot(i)}>Clear</button>
      </div>}
    </div>)}</div>
    {step === 3 && <div className="mt-4"><Notice kind={hasUploadError ? 'error' : 'info'}>{connected ? (hasUploading ? 'Wait for all encrypted document uploads to finish before submitting your application.' : hasUploadError ? 'Resolve or clear failed document uploads before submitting your application.' : `Accepted formats: PDF, JPG/JPEG, PNG, WEBP (max 10 MB each). Only Aadhaar Card, PAN Card, and Bank Statement are accepted. ${uploadedIds.length ? `${uploadedIds.length} document(s) ready to attach.` : 'Uploads are optional.'}`) : 'Demo Mode: Only sample filenames are kept in browser memory; contents are not encrypted or uploaded to IPFS.'}</Notice></div>}
    <div className="mt-6 flex flex-wrap gap-3">{step > 0 && <Button kind="secondary" onClick={() => setStep(step - 1)}>Back</Button>}<Button kind="secondary" onClick={save}>Save Draft</Button><Button type="submit" disabled={busy || (step === 3 && (!verified || hasUploading || hasUploadError))}>{busy ? 'Saving…' : step < 3 ? 'Continue' : hasUploading ? 'Uploading…' : 'Submit Application'}<Icon name="arrow" size={16}/></Button></div></form></Card>
  </>
}
function Applications({ apps, select, fixed }: { apps: Application[]; select: (a: Application) => void; fixed?: Status }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [sort, setSort] = useState('Newest')
  const rows = apps.filter(a => (fixed ? a.status === fixed : filter === 'All' || a.status === filter) && `${a.id} ${a.name}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => sort === 'Largest amount' ? b.amount - a.amount : b.date.localeCompare(a.date))
  return <Card className="overflow-hidden"><div className="grid gap-3 p-5 sm:grid-cols-3"><Field label="Search applications"><input type="search" className={fieldClass} placeholder="Name or application ID" value={query} onChange={e => setQuery(e.target.value)}/></Field>{!fixed && <Field label="Status"><select className={fieldClass} value={filter} onChange={e => setFilter(e.target.value)}>{['All', 'Pending', 'Approved', 'Rejected'].map(s => <option key={s}>{s}</option>)}</select></Field>}<Field label="Sort by"><select className={fieldClass} value={sort} onChange={e => setSort(e.target.value)}><option>Newest</option><option>Largest amount</option></select></Field></div><Table columns={['Application ID', 'Borrower', 'Requested', 'Illustrative risk', 'Recommended', 'Date', 'Status', 'Action']} rows={rows.map(a => [<strong>{a.id}</strong>, a.name, money(a.amount), <Badge tone={tone(a.risk ?? '')}>{a.risk ?? 'Not assessed'}</Badge>, money(affordability(a).suggested), dateLabel(a.date), <Badge tone={tone(a.status)}>{a.status}</Badge>, <button className="min-h-11 whitespace-nowrap font-semibold text-brand" onClick={() => select(a)}>View Details</button>])}/></Card>
}
function Review({
  app,
  decide,
  go,
  onAssess,
  onAssign,
  lenders = [],
  canDecide = true,
  canAssign = false,
  busy = false,
}: {
  app: Application
  decide: (status: Status, reason: string) => void
  go: (s: string) => void
  onAssess?: (id: string) => void
  onAssign?: (id: string, lenderId: string | null) => void
  lenders?: { id: string; name: string; email: string }[]
  canDecide?: boolean
  canAssign?: boolean
  busy?: boolean
}) {
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState<Status | null>(null)
  const [error, setError] = useState(false)
  const [selectedLender, setSelectedLender] = useState(app.assignedLenderId ?? '')
  const saved = app.riskAssessment
  const hasSavedPrediction = saved?.status === 'Completed' && !!saved.risk
  const derived = (hasSavedPrediction && saved.derivedMetrics) || app.derivedMetrics || computePreviewRatios({
    income: app.income,
    expense: app.expense,
    debt: app.debt,
    savingsBalance: app.savingsBalance ?? 0,
    amount: app.amount,
    tenure: app.tenure,
    benchmarkAprPercent: app.benchmarkAprPercent ?? DEFAULT_BENCHMARK_APR_PERCENT,
  })
  return <><Intro title={`Application Review · ${app.id}`} desc={`${app.name} · Submitted ${dateLabel(app.date)}`} actions={<Badge tone={tone(app.status)}>{app.status}</Badge>}/>
    <div className="grid gap-5 xl:grid-cols-2"><Card className="p-6"><Heading title="Borrower Financial Profile" aside={saved?.datasetVersion ? <Badge tone="slate">{saved.datasetVersion}</Badge> : undefined}/><dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">{[
      ['Name', app.name],
      ['Email', app.email],
      ['Employment', `${app.occupation} · ${app.employment}`],
      ['Monthly income', money(app.income)],
      ['Monthly expenses', money(app.expense)],
      ['Existing monthly EMI', money(app.debt)],
      ['Existing loan count', String(app.existingLoanCount ?? 0)],
      ['Savings balance', money(app.savingsBalance ?? 0)],
      ['Employment duration', `${app.employmentDurationMonths ?? 0} mo`],
      ['Repayment history', app.history],
      ['Late payments (12m)', String(app.latePaymentsLast12Months ?? 0)],
      ['Previous default', app.previousDefault ?? 'No'],
      ['Income stability', app.stability],
      ['Requested loan', money(app.amount)],
      ['Affordable amount', money(affordability(app).suggested)],
      ['Tenure', `${app.tenure} months`],
      ['Purpose', app.purpose],
      ['Identity', app.verified ? 'Demo verified' : 'Not verified'],
    ].map(([k, v]) => <div className="min-w-0" key={k}><dt className="text-muted">{k}</dt><dd className="mt-1 break-words font-semibold">{v}</dd></div>)}</dl>
    <div className="mt-4 rounded-lg border border-line bg-slate-50/70 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-muted">
        <span>Server-Computed Derived Financial Ratios</span>
        <span>Benchmark APR: {derived.benchmarkAprPercent}%</span>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
        <div><dt className="text-muted">Est. New EMI</dt><dd className="font-semibold tabular-nums">{money(derived.estimatedNewEmiInr)}</dd></div>
        <div><dt className="text-muted">DTI Ratio</dt><dd className="font-semibold tabular-nums">{derived.debtToIncomeRatio.toFixed(3)}</dd></div>
        <div><dt className="text-muted">Expense / Inc.</dt><dd className="font-semibold tabular-nums">{derived.expenseToIncomeRatio.toFixed(3)}</dd></div>
        <div><dt className="text-muted">Loan / Ann. Inc.</dt><dd className="font-semibold tabular-nums">{derived.loanToAnnualIncomeRatio.toFixed(3)}</dd></div>
        <div><dt className="text-muted">Savings / Loan</dt><dd className="font-semibold tabular-nums">{derived.savingsToLoanRatio.toFixed(3)}</dd></div>
      </dl>
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3"><p className="break-words"><strong>Supporting documents:</strong> {app.docs.length ? `${app.docs.length} attached (${app.docs.slice(0, 3).join(', ')}${app.docs.length > 3 ? '…' : ''})` : 'No documents attached'}</p>{connected && app.docs.length > 0 && <button className="min-h-11 font-semibold text-brand" onClick={() => go('documents')}>Inspect IPFS Documents</button>}</div></Card>
    {hasSavedPrediction && saved.risk ? <div className="grid gap-5">
      <Card className="p-6">
        <Heading title="Saved 3-Class Risk Prediction" desc={`Model: ${saved.model || 'ML model'}${saved.modelVersion ? ` (${saved.modelVersion})` : ''}`} aside={<Badge tone={tone(saved.risk)}>{saved.risk} Risk</Badge>} />
        {saved.classProbabilities && <ClassProbabilityBars probabilities={saved.classProbabilities} predictedRisk={saved.risk} />}
      </Card>
      <Shap risk={saved.risk} explanations={saved.explanations} modelName={saved.model} />
    </div> : app.risk ? <div className="grid gap-5">
      <Card className="p-6">
        <Heading title="Illustrative Risk Scenario (Demo)" aside={<Badge tone={tone(app.risk)}>{app.risk} Risk</Badge>} />
        <ClassProbabilityBars probabilities={scenarios[app.risk].classProbabilities} predictedRisk={app.risk} illustrative />
      </Card>
      <Shap risk={app.risk}/>
    </div> : <Card className="p-6"><Heading title="Risk Assessment" desc={saved ? `Assessment status: ${saved.status}. ${saved.error || 'No prediction has been recorded yet.'}` : 'No prediction is available for this application yet. The AI model service is not connected.'} aside={saved ? <Badge tone={tone(saved.status)}>{saved.status}</Badge> : undefined}/><div className="mt-4 flex flex-wrap gap-3">{onAssess && <Button kind="secondary" disabled={busy} onClick={() => onAssess(app.id)}>{busy ? 'Assessing…' : 'Retry AI Assessment'}</Button>}<button className="min-h-11 font-semibold text-brand" onClick={() => go('assessment')}>Explore illustrative scenarios</button></div></Card>}</div>
    {canAssign && onAssign && <Card className="mt-5 p-6">
      <Heading
        title="Assigned Lender"
        desc="Only the assigned Lender can access this loan and its attached documents. Unassigned loans remain hidden from arbitrary Lenders."
        aside={<Badge tone={app.assignedLenderId ? 'green' : 'amber'}>{app.assignedLenderId ? 'Assigned' : 'Unassigned'}</Badge>}
      />
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1">
          <Field label="Select active Lender">
            <select className={fieldClass} value={selectedLender} onChange={e => setSelectedLender(e.target.value)}>
              <option value="">Unassigned (hidden from Lenders)</option>
              {lenders.map(l => <option key={l.id} value={l.id}>{l.name} ({l.email})</option>)}
            </select>
          </Field>
        </div>
        <Button disabled={busy} onClick={() => onAssign(app.id, selectedLender || null)}>
          {busy ? 'Saving…' : 'Save Assignment'}
        </Button>
      </div>
    </Card>}
    <Card className="mt-5 p-6"><Heading title="Lender Decision" desc={hasSavedPrediction && saved.risk ? `${saved.risk} risk · ${saved.highRiskProbability != null ? (saved.highRiskProbability * 100).toFixed(1) : (saved.probabilityPercent ?? 0)}% High-risk probability (${saved.model || 'ML model'}). Synthetic prototype estimate only.` : app.risk ? `${app.risk} risk · ${scenarios[app.risk].highRiskPercent}% illustrative High-risk share, not measured by a model.` : 'Record a simulated decision and explain the reason.'}/>{app.status === 'Pending' ? (canDecide ? <><div className="my-4"><Field label="Decision reason (required)"><textarea value={reason} onChange={e => { setReason(e.target.value); setError(false) }} placeholder="Explain the simulated decision" className={fieldClass}/></Field></div>{error && <Notice kind="error">Enter a decision reason to continue.</Notice>}<div className="mt-3 flex flex-wrap gap-3">{(['Approved', 'Rejected'] as Status[]).map(s => <Button key={s} kind={s === 'Rejected' ? 'danger' : 'primary'} onClick={() => reason.trim() ? setPending(s) : setError(true)}>{s === 'Approved' ? 'Approve Loan' : 'Reject Loan'}</Button>)}</div></> : <div className="mt-4"><Notice>Read-only inspection. Only the assigned Lender can approve or reject loan applications.</Notice></div>) : <div className="mt-4 space-y-3"><p>{app.reason ?? 'Sample decision already recorded.'}</p>{canDecide && app.status === 'Approved' && <Button onClick={() => go('contract')}>Open Smart Contract</Button>}</div>}</Card>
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
function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${Math.max(0.1, bytes / 1024).toFixed(1)} KB`
}
type DemoDoc = { id: string; name: string; category: DocumentCategory; type: string; size: number; date: string; hash: string; bytes: string; file?: File; lastVerified?: string }
const firstBytes = '%PDF-1.4\n% SmartLend synthetic bank statement sample. Not a real statement.\n%%EOF\n'
const initialDoc: DemoDoc = {
  id: `demo-cid-${demoHash(firstBytes).slice(2)}`,
  name: 'Demo Bank Statement.pdf',
  category: 'Bank Statement',
  type: 'Bank Statement · application/pdf',
  size: new Blob([firstBytes]).size,
  date: dateAt(-14),
  hash: demoHash(firstBytes),
  bytes: firstBytes,
}

function Documents({
  docs,
  setDocs,
  role,
  token,
  apps,
  onDocsCountChange,
  onApiError,
}: {
  docs: DemoDoc[]
  setDocs: (docs: DemoDoc[]) => void
  role: Role
  token?: string
  apps: Application[]
  onDocsCountChange?: (count: number) => void
  onApiError?: (e: unknown) => void
}) {
  // Demo mode state
  const [demoFile, setDemoFile] = useState<File | null>(null)
  const [demoPreviewUrl, setDemoPreviewUrl] = useState<string | null>(null)
  const [demoKind, setDemoKind] = useState<DocumentCategory>('Aadhaar Card')
  const [demoResult, setDemoResult] = useState<{ ok: boolean; text: string; download?: DemoDoc }>()
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoFail, setDemoFail] = useState(false)
  const [demoIntegrities, setDemoIntegrities] = useState<Record<string, { ok: boolean; at: string }>>({})

  // Live Pinata IPFS mode state
  const [storageStatus, setStorageStatus] = useState<DocumentStorageStatus | null>(null)
  const [records, setRecords] = useState<DocumentRecord[]>([])
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(null)
  const [category, setCategory] = useState<DocumentCategory>('Aadhaar Card')
  const [linkLoanId, setLinkLoanId] = useState('')
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [actionNotice, setActionNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [filterCategory, setFilterCategory] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [includeArchived, setIncludeArchived] = useState(false)
  const [selectedMeta, setSelectedMeta] = useState<DocumentRecord | null>(null)
  const [verifyReport, setVerifyReport] = useState<DocumentVerificationResult | null>(null)
  const [workingId, setWorkingId] = useState<string | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<DocumentRecord | null>(null)
  const [archiveReason, setArchiveReason] = useState('')
  const [unpinRequested, setUnpinRequested] = useState(false)
  const [compareAId, setCompareAId] = useState('')
  const [compareBId, setCompareBId] = useState('')
  const [demoSlotBusy, setDemoSlotBusy] = useState<'A' | 'B' | null>(null)
  const [demoSlotCategory, setDemoSlotCategory] = useState<DocumentCategory>('Bank Statement')
  const [demoSlotError, setDemoSlotError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const demoAInputRef = useRef<HTMLInputElement>(null)
  const demoBInputRef = useRef<HTMLInputElement>(null)

  const canUpload = role === 'Borrower' || role === 'Admin'
  const canDownload = role !== 'Auditor'
  const canArchive = role === 'Borrower' || role === 'Admin'

  // Manage local preview object URLs safely and avoid memory leaks
  useEffect(() => {
    if (!selectedFile || !selectedFile.type.startsWith('image/')) {
      setSelectedPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(selectedFile)
    setSelectedPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [selectedFile])

  useEffect(() => {
    if (!demoFile || !demoFile.type.startsWith('image/')) {
      setDemoPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(demoFile)
    setDemoPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [demoFile])

  async function refreshLiveDocs() {
    if (!connected || !token) return
    setLoadingDocs(true)
    try {
      const [statusData, listData] = await Promise.all([
        getDocumentStorageStatus(token),
        listDocuments(token, {
          documentType: filterCategory || undefined,
          verificationStatus: filterStatus || undefined,
          includeArchived: role === 'Admin' && includeArchived,
        }),
      ])
      setStorageStatus(statusData)
      setRecords(listData.documents)
      onDocsCountChange?.(listData.documents.filter(d => !d.archived).length)
    } catch (e) {
      onApiError?.(e)
      setActionNotice({ ok: false, text: errorText(e) })
    } finally {
      setLoadingDocs(false)
    }
  }

  useEffect(() => {
    if (!connected || !token) return
    void refreshLiveDocs()
  }, [token, filterCategory, filterStatus, includeArchived])

  async function copyText(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setActionNotice({ ok: true, text: `${label} copied to clipboard.` })
    } catch {
      setActionNotice({ ok: false, text: `Could not copy ${label}. Select and copy it manually.` })
    }
  }

  async function handleLiveUpload() {
    if (!token || !selectedFile) return
    const validationErr = validateClientDocumentFile(selectedFile)
    if (validationErr) { setUploadError(validationErr); return }
    setUploading(true); setUploadError(''); setActionNotice(null); setUploadProgress(5)
    try {
      const { document } = await uploadDocument(token, selectedFile, {
        documentType: category,
        loanId: linkLoanId || undefined,
        onProgress: p => setUploadProgress(p),
      })
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      setLinkLoanId('')
      setActionNotice({
        ok: true,
        text: `${document.documentType} encrypted with AES-256-GCM (HKDF derived key) and pinned to IPFS via Pinata. CID: ${document.ipfsCid}`,
      })
      await refreshLiveDocs()
    } catch (e) {
      setUploadError(errorText(e))
      setUploadProgress(0)
    } finally {
      setUploading(false)
    }
  }

  async function handleLiveDownload(doc: DocumentRecord) {
    if (!token) return
    setWorkingId(doc.documentId); setActionNotice(null)
    try {
      const { blob, fileName, cid } = await downloadDocument(token, doc.documentId, doc.documentName)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setActionNotice({ ok: true, text: `Retrieved and decrypted ${fileName} from IPFS (${shortHash(cid, 12, 8)}). File integrity matched.` })
    } catch (e) {
      setActionNotice({ ok: false, text: errorText(e) })
    } finally {
      setWorkingId(null)
    }
  }

  async function handleLiveVerify(doc: DocumentRecord) {
    if (!token) return
    setWorkingId(doc.documentId); setActionNotice(null)
    try {
      const report = await verifyDocument(token, doc.documentId)
      setVerifyReport(report)
      setActionNotice({ ok: report.valid, text: report.message })
      await refreshLiveDocs()
    } catch (e) {
      setActionNotice({ ok: false, text: errorText(e) })
    } finally {
      setWorkingId(null)
    }
  }

  async function handleConfirmArchive() {
    if (!token || !archiveTarget) return
    setWorkingId(archiveTarget.documentId); setActionNotice(null)
    try {
      const res = await archiveDocument(token, archiveTarget.documentId, {
        reason: archiveReason.trim() || undefined,
        unpin: role === 'Admin' && unpinRequested && !archiveTarget.loanId,
      })
      setArchiveTarget(null)
      setArchiveReason('')
      setUnpinRequested(false)
      setActionNotice({ ok: true, text: res.message })
      await refreshLiveDocs()
    } catch (e) {
      setActionNotice({ ok: false, text: errorText(e) })
    } finally {
      setWorkingId(null)
    }
  }

  async function handleDemoScenarioUpload(slot: 'A' | 'B', file: File | null) {
    if (!token || !file) return
    const validationErr = validateClientDocumentFile(file)
    if (validationErr) {
      setDemoSlotError(validationErr)
      return
    }
    setDemoSlotBusy(slot)
    setDemoSlotError('')
    setActionNotice(null)
    try {
      const { document } = await uploadDocument(token, file, {
        documentType: demoSlotCategory,
      })
      if (slot === 'A') {
        setCompareAId(document.documentId)
        if (demoAInputRef.current) demoAInputRef.current.value = ''
      } else {
        setCompareBId(document.documentId)
        if (demoBInputRef.current) demoBInputRef.current.value = ''
      }
      setActionNotice({
        ok: true,
        text: `Scenario ${slot} (${document.documentName}) encrypted with AES-256-GCM and pinned to IPFS. CID: ${document.ipfsCid}`,
      })
      await refreshLiveDocs()
    } catch (e) {
      setDemoSlotError(errorText(e))
    } finally {
      setDemoSlotBusy(null)
    }
  }

  // Demo mode handlers
  async function demoUpload() {
    if (!demoFile) return
    const validationErr = validateClientDocumentFile(demoFile)
    if (validationErr) { setDemoResult({ ok: false, text: validationErr }); return }
    setDemoBusy(true)
    try {
      const bytes = Array.from(new Uint8Array(await demoFile.arrayBuffer()), b => String.fromCharCode(b)).join('')
      const hash = demoHash(bytes)
      const id = `demo-cid-${hash.slice(2)}`
      if (!docs.some(d => d.id === id)) {
        setDocs([...docs, { id, hash, bytes, file: demoFile, category: demoKind, type: `${demoKind} · ${demoFile.type || 'file'}`, name: demoFile.name, size: demoFile.size, date: dateAt() }])
      }
      setDemoFile(null)
      setDemoResult({ ok: true, text: `${demoKind} stored in browser memory only (not encrypted or uploaded to IPFS). Simulated ID: ${id}` })
    } catch { setDemoResult({ ok: false, text: 'Unable to read the selected sample file.' }) } finally { setDemoBusy(false) }
  }
  function demoDownload(d: DemoDoc) {
    const url = URL.createObjectURL(d.file ?? new Blob([d.bytes], { type: 'application/pdf' }))
    const a = document.createElement('a'); a.href = url; a.download = d.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  if (!connected) {
    const demoVerifiedCount = docs.filter(d => demoIntegrities[d.id]?.ok === true).length
    const demoFailedCount = docs.filter(d => demoIntegrities[d.id]?.ok === false).length
    return <>
      <Intro title="Document Verification (IPFS)" desc="Simplified to three document types only: Aadhaar Card, PAN Card, and Bank Statement. Demo Mode uses browser memory only."/>
      <Notice><strong>Demo Mode & Integrity Notice.</strong> Do not upload real unmasked Aadhaar or PAN documents. No Pinata backend is connected — IDs prefixed with <code>demo-cid-</code> are simulated. SHA-256 checks prove file integrity only, never government ID authenticity or borrower ownership.</Notice>
      <div className="my-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric title="Session documents" value={docs.length} detail="Local demo memory only" icon="folder"/>
        <Metric title="Allowed types" value="3" detail="Aadhaar, PAN, Bank Statement" icon="file" color="violet"/>
        <Metric title="Integrity verified (demo)" value={demoVerifiedCount} detail="File hash checks passed" icon="check" color="teal"/>
        <Metric title="Failed checks" value={demoFailedCount} detail="Simulated tamper detections" icon="info" color="amber"/>
      </div>
      <div className="my-5 grid gap-4 md:grid-cols-3">
        {DOCUMENT_CATEGORIES.map(docType => {
          const latest = docs.find(d => d.category === docType)
          const check = latest ? demoIntegrities[latest.id] : undefined
          return (
            <Card key={docType} className="p-5">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-bold text-ink">{docType}</h3>
                <Badge tone={!latest ? 'slate' : check ? (check.ok ? 'green' : 'red') : 'amber'}>
                  {!latest ? 'Not uploaded' : check ? (check.ok ? 'Integrity verified' : 'Failed') : 'Pending check'}
                </Badge>
              </div>
              {latest ? (
                <dl className="mt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2"><dt className="text-muted">Upload date</dt><dd className="font-medium">{stamp(latest.date)}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-muted">Simulated CID</dt><dd><code className="text-slate-700">{shortHash(latest.id, 12, 6)}</code></dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-muted">Encryption</dt><dd className="font-medium">Demo (not encrypted)</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-muted">Last check</dt><dd className="font-medium">{check ? stamp(check.at) : 'Not checked'}</dd></div>
                </dl>
              ) : (
                <p className="mt-3 text-xs text-muted">Upload a masked synthetic {docType.toLowerCase()} sample below.</p>
              )}
            </Card>
          )
        })}
      </div>
      <Card className="my-5 p-5">
        <Heading title="Upload a Demo Document" desc="Accepted: PDF, JPG/JPEG, PNG, WEBP (max 10 MB). Stored in browser memory only."/>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Document type">
            <select className={fieldClass} value={demoKind} onChange={e => setDemoKind(e.target.value as DocumentCategory)}>
              {DOCUMENT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Select file">
            <input type="file" accept={ALLOWED_DOCUMENT_EXTENSIONS.join(',')} className={fieldClass} onChange={e => {
              const f = e.target.files?.[0] ?? null
              if (f) {
                const err = validateClientDocumentFile(f)
                if (err) { setDemoResult({ ok: false, text: err }); setDemoFile(null); return }
              }
              setDemoFile(f)
            }}/>
          </Field>
        </div>
        {demoFile && (
          <div className="mt-4 flex flex-wrap items-center gap-4 rounded-lg border border-line bg-slate-50/70 p-3">
            {demoPreviewUrl ? <img src={demoPreviewUrl} alt="Selected sample preview" className="h-20 w-28 rounded border border-line object-cover"/> : <div className="grid h-20 w-28 place-items-center rounded border border-line bg-white text-xs font-semibold text-muted">PDF File</div>}
            <div className="text-sm"><strong className="text-ink">{demoFile.name}</strong><p className="text-muted">{formatBytes(demoFile.size)} · {demoKind}</p></div>
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-4"><Button disabled={!demoFile || demoBusy} onClick={() => void demoUpload()}><Icon name="upload" size={16}/>{demoBusy ? 'Reading sample…' : 'Store in Demo Session'}</Button><label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={demoFail} onChange={e => setDemoFail(e.target.checked)}/> Simulate retrieval or integrity failure</label></div>
      </Card>
      {demoResult && <div className="mb-5"><Notice kind={demoResult.ok ? 'success' : 'error'}>{demoResult.text}{demoResult.download && <button className="ml-2 min-h-11 font-semibold underline" onClick={() => demoDownload(demoResult.download!)}>Download sample</button>}</Notice></div>}
      <Card className="overflow-hidden"><Table columns={['Document Type', 'File Name & Size', 'Uploaded', 'Simulated ID', 'Integrity Check', 'Actions']} rows={docs.map(d => [<strong>{d.category}</strong>, `${d.name} · ${formatBytes(d.size)}`, stamp(d.date), <code className="text-xs text-slate-600">{shortHash(d.id, 12, 6)}</code>, demoIntegrities[d.id] === undefined ? <Badge tone="slate">Not checked</Badge> : <Badge tone={demoIntegrities[d.id].ok ? 'green' : 'red'}>{demoIntegrities[d.id].ok ? 'Integrity verified (demo)' : 'Failed'}</Badge>, <div className="grid min-w-36"><button className="min-h-11 text-left font-semibold text-brand" onClick={() => setDemoResult(demoFail ? { ok: false, text: `Simulated retrieval failure for ${d.id}.` } : { ok: true, text: `Retrieved ${d.name} from session memory.`, download: d })}>Retrieve Document</button><button className="min-h-11 text-left font-semibold text-brand" onClick={() => { const readHash = demoHash(d.bytes + (demoFail ? ' simulated change' : '')); const ok = d.hash === readHash; setDemoIntegrities({ ...demoIntegrities, [d.id]: { ok, at: dateAt() } }); setDemoResult({ ok, text: `Original hash: ${d.hash} · Retrieved hash: ${readHash} · ${ok ? 'File integrity matched (does not validate ID authenticity).' : 'Integrity check failed'}` }) }}>Verify Integrity</button></div>])}/></Card>
    </>
  }

  const totalDocs = records.length
  const pinnedDocs = records.filter(d => Boolean(d.ipfsCid) && !d.archived).length
  const verifiedDocs = records.filter(d => d.verificationStatus === 'Verified').length
  const failedDocs = records.filter(d => d.verificationStatus === 'Failed').length

  return <>
    <Intro
      title="Document Verification & IPFS Storage"
      desc="Upload and manage only Aadhaar Card, PAN Card, and Bank Statement documents. Files are encrypted with AES-256-GCM (HKDF per-document key) before pinning to Pinata IPFS."
      actions={<Button kind="secondary" disabled={loadingDocs} onClick={() => void refreshLiveDocs()}>{loadingDocs ? 'Refreshing…' : 'Refresh Documents'}</Button>}
    />

    <div className="mb-5">
      <Notice>
        <strong>Integrity vs. Identity Authenticity:</strong> SHA-256 verification confirms that the encrypted file stored on IPFS was retrieved unchanged. It does <strong>not</strong> verify that an Aadhaar or PAN card is government-authentic or belongs to the borrower. Do not upload unmasked real ID numbers; full Aadhaar/PAN numbers are never extracted or recorded in tables or audit logs.
      </Notice>
    </div>

    {storageStatus && !storageStatus.storageReady && (
      <div className="mb-5">
        <Notice kind="error">
          <strong>Pinata IPFS configuration incomplete on backend.</strong>{' '}
          {!storageStatus.pinataConfigured ? 'Set PINATA_JWT in the backend environment. ' : ''}
          {!storageStatus.encryptionConfigured ? 'Set a valid 32-byte DOCUMENT_ENCRYPTION_KEY in the backend environment. ' : ''}
          New uploads and decryption require both server-side settings.
        </Notice>
      </div>
    )}

    <div className="my-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Metric title="Total documents" value={totalDocs} detail={role === 'Borrower' ? 'Your accessible records' : 'Authorized workspace view'} icon="folder"/>
      <Metric title="Pinned on IPFS" value={pinnedDocs} detail="AES-256-GCM · HKDF key" icon="chain" color="violet"/>
      <Metric title="Integrity verified" value={verifiedDocs} detail="SHA-256 & GCM auth tag passed" icon="check" color="teal"/>
      <Metric title="Failed checks" value={failedDocs} detail="Hash mismatch or gateway error" icon="info" color="amber"/>
    </div>

    {/* Separate Verification Cards for Aadhaar Card, PAN Card, and Bank Statement */}
    <div className="my-5 grid gap-4 md:grid-cols-3">
      {DOCUMENT_CATEGORIES.map(docType => {
        const latest = records.find(r => r.documentType === docType && !r.archived)
        const statusTone = !latest ? 'slate' : latest.verificationStatus === 'Verified' ? 'green' : latest.verificationStatus === 'Failed' ? 'red' : 'amber'
        const statusLabel = !latest ? 'Not uploaded' : latest.verificationStatus === 'Verified' ? 'Integrity verified' : latest.verificationStatus === 'Failed' ? 'Integrity failed' : 'Pending check'
        return (
          <Card key={docType} className="p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-ink">{docType}</h3>
                <p className="text-xs text-muted">{docType === 'Bank Statement' ? 'Financial proof' : 'Identity document (integrity check only)'}</p>
              </div>
              <Badge tone={statusTone}>{statusLabel}</Badge>
            </div>
            {latest ? (
              <dl className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between gap-2"><dt className="text-muted">Upload date</dt><dd className="font-semibold text-ink">{stamp(latest.uploadedAt)}</dd></div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted">IPFS CID</dt>
                  <dd className="flex items-center gap-1.5">
                    <code className="text-blue-800">{shortHash(latest.ipfsCid, 8, 5)}</code>
                    <button type="button" className="font-semibold text-brand hover:underline" onClick={() => void copyText('IPFS CID', latest.ipfsCid)}>Copy</button>
                  </dd>
                </div>
                <div className="flex justify-between gap-2"><dt className="text-muted">Encryption</dt><dd className="font-semibold text-emerald-800">{latest.encryptionAlgorithm.toUpperCase()} · HKDF</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted">Last verified</dt><dd className="font-semibold text-ink">{latest.lastVerifiedAt ? stamp(latest.lastVerifiedAt) : 'Not checked yet'}</dd></div>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button type="button" className="font-semibold text-brand hover:underline" onClick={() => setSelectedMeta(latest)}>Metadata</button>
                  <button type="button" disabled={workingId === latest.documentId} className="font-semibold text-brand hover:underline disabled:opacity-50" onClick={() => void handleLiveVerify(latest)}>
                    {workingId === latest.documentId ? 'Verifying…' : 'Verify Integrity'}
                  </button>
                  {canDownload && (
                    <button type="button" disabled={workingId === latest.documentId} className="font-semibold text-brand hover:underline disabled:opacity-50" onClick={() => void handleLiveDownload(latest)}>
                      Download
                    </button>
                  )}
                </div>
              </dl>
            ) : (
              <div className="mt-4 space-y-2 text-xs text-muted">
                <p>No active {docType.toLowerCase()} uploaded.</p>
                {canUpload && (
                  <button type="button" className="font-semibold text-brand hover:underline" onClick={() => { setCategory(docType); fileInputRef.current?.focus() }}>
                    Upload {docType} →
                  </button>
                )}
              </div>
            )}
          </Card>
        )
      })}
    </div>

    {canUpload ? (
      <Card className="my-5 p-5 sm:p-6">
        <Heading
          title="Upload Encrypted Document to IPFS"
          desc={`Upload Aadhaar Card, PAN Card, or Bank Statement independently. Accepted: PDF, JPG/JPEG, PNG, WEBP (max 10 MB). Use masked sample files for testing — no OCR extraction is performed.`}
          aside={storageStatus?.storageReady ? <Badge tone="green">Pinata Ready</Badge> : <Badge tone="amber">Setup Required</Badge>}
        />
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Document type">
            <select className={fieldClass} value={category} onChange={e => setCategory(e.target.value as DocumentCategory)}>
              {DOCUMENT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Associate with loan (optional)">
            <select className={fieldClass} value={linkLoanId} onChange={e => setLinkLoanId(e.target.value)}>
              <option value="">Not linked yet</option>
              {apps.map(a => <option key={a.id} value={a.id}>{a.id.slice(0, 10)}… · {money(a.amount)} ({a.status})</option>)}
            </select>
          </Field>
          <Field label="Select file (PDF / JPG / PNG / WEBP)">
            <input
              ref={fileInputRef}
              type="file"
              accept={ALLOWED_DOCUMENT_EXTENSIONS.join(',')}
              className={fieldClass}
              disabled={uploading}
              onChange={e => {
                const picked = e.target.files?.[0] ?? null
                setUploadError('')
                setUploadProgress(0)
                if (picked) {
                  const err = validateClientDocumentFile(picked)
                  if (err) { setUploadError(err); setSelectedFile(null); return }
                }
                setSelectedFile(picked)
              }}
            />
          </Field>
        </div>
        {selectedFile && (
          <div className="mt-4 flex flex-wrap items-center gap-4 rounded-lg border border-line bg-slate-50/70 p-3">
            {selectedPreviewUrl ? (
              <img src={selectedPreviewUrl} alt={`Preview of ${category} before upload`} className="h-24 w-36 rounded-md border border-line bg-white object-cover"/>
            ) : (
              <div className="grid h-24 w-36 place-items-center rounded-md border border-line bg-white text-center text-xs font-semibold text-muted">
                <span>PDF Document<br/>Preview disabled</span>
              </div>
            )}
            <div className="min-w-0 text-sm">
              <strong className="block break-all text-ink">{selectedFile.name}</strong>
              <p className="mt-1 text-muted">{category} · {formatBytes(selectedFile.size)} · {selectedFile.type || 'Validated on server'}</p>
              <button type="button" className="mt-1 text-xs font-semibold text-red-700 hover:underline" onClick={() => { setSelectedFile(null); if (fileInputRef.current) fileInputRef.current.value = '' }}>Clear selection</button>
            </div>
          </div>
        )}
        {uploading && (
          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between text-xs font-medium text-muted">
              <span>{uploadProgress < 100 ? 'Uploading and encrypting via backend…' : 'Pinning encrypted payload to Pinata IPFS…'}</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${uploadProgress}%` }}/>
            </div>
          </div>
        )}
        {uploadError && <div className="mt-4"><Notice kind="error">{uploadError}</Notice></div>}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button disabled={!selectedFile || uploading || (storageStatus ? !storageStatus.storageReady : false)} onClick={() => void handleLiveUpload()}>
            <Icon name="upload" size={16}/>
            {uploading ? 'Encrypting & Uploading…' : `Encrypt & Upload ${category}`}
          </Button>
          <span className="text-xs text-muted">Original unencrypted images/PDFs and encryption keys are never stored in MongoDB or IPFS.</span>
        </div>
      </Card>
    ) : (
      <div className="mb-5">
        <Notice>{role === 'Auditor' ? 'Read-only Auditor access: inspect redacted document metadata and verify cryptographic file integrity on IPFS. Downloads, uploads, and deletions are disabled.' : 'Lender access: view, download, and verify integrity of encrypted Aadhaar Card, PAN Card, and Bank Statement files attached to submitted loan applications.'}</Notice>
      </div>
    )}

    {actionNotice && <div className="mb-5"><Notice kind={actionNotice.ok ? 'success' : 'error'}>{actionNotice.text}</Notice></div>}

    {(() => {
      const activeDocs = records.filter(d => !d.archived)
      const docA = activeDocs.find(d => d.documentId === compareAId) ?? activeDocs[1] ?? activeDocs[0] ?? null
      const docB = activeDocs.find(d => d.documentId === compareBId) ?? (docA && activeDocs[0]?.documentId !== docA.documentId ? activeDocs[0] : null)
      const cidChanged = docA && docB ? docA.ipfsCid !== docB.ipfsCid : null
      const originalHashChanged = docA && docB ? docA.originalFileHash !== docB.originalFileHash : null
      const encryptedHashChanged = docA && docB ? docA.encryptedFileHash !== docB.encryptedFileHash : null
      const renderDocCard = (label: string, doc: DocumentRecord | null, slot: 'A' | 'B') => {
        const href = safeGatewayHref(doc?.gatewayUrl)
        return (
          <div className="rounded-lg border border-line bg-slate-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm text-ink">{label}</strong>
              {doc ? (
                <Badge tone={doc.verificationStatus === 'Verified' ? 'green' : doc.verificationStatus === 'Failed' ? 'red' : 'amber'}>
                  {doc.verificationStatus === 'Verified' ? 'Integrity verified' : doc.verificationStatus}
                </Badge>
              ) : (
                <Badge tone="slate">Not uploaded</Badge>
              )}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Field label="Select existing document">
                <select
                  className={fieldClass}
                  value={doc?.documentId ?? ''}
                  onChange={e => slot === 'A' ? setCompareAId(e.target.value) : setCompareBId(e.target.value)}
                >
                  <option value="">Choose uploaded record…</option>
                  {activeDocs.map(d => (
                    <option key={d.documentId} value={d.documentId}>
                      {d.documentType} · {d.documentName} ({shortHash(d.ipfsCid, 6, 4)})
                    </option>
                  ))}
                </select>
              </Field>
              {canUpload && (
                <Field label={`Upload new file for Scenario ${slot}`}>
                  <input
                    ref={slot === 'A' ? demoAInputRef : demoBInputRef}
                    type="file"
                    accept={ALLOWED_DOCUMENT_EXTENSIONS.join(',')}
                    className={fieldClass}
                    disabled={demoSlotBusy !== null || (storageStatus ? !storageStatus.storageReady : false)}
                    onChange={e => void handleDemoScenarioUpload(slot, e.target.files?.[0] ?? null)}
                  />
                </Field>
              )}
            </div>
            {demoSlotBusy === slot && <p className="mt-2 text-xs font-medium text-brand">Encrypting with AES-256-GCM and pinning to Pinata IPFS…</p>}
            {doc ? (
              <dl className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between gap-3"><dt className="shrink-0 text-muted">Original filename</dt><dd className="break-all text-right font-medium text-ink">{doc.documentName}</dd></div>
                <div className="flex justify-between gap-3"><dt className="shrink-0 text-muted">Original SHA-256</dt><dd className="break-all text-right font-mono text-[11px]">{shortHash(doc.originalFileHash, 12, 8)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="shrink-0 text-muted">Encryption algorithm</dt><dd className="text-right font-semibold text-emerald-800">{doc.encryptionAlgorithm.toUpperCase()}</dd></div>
                <div className="flex justify-between gap-3"><dt className="shrink-0 text-muted">Encryption status</dt><dd className="text-right font-medium text-emerald-800">{doc.encryptionStatus || 'Encrypted (AES-256-GCM)'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="shrink-0 text-muted">Encrypted SHA-256</dt><dd className="break-all text-right font-mono text-[11px]">{shortHash(doc.encryptedFileHash, 12, 8)}</dd></div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="shrink-0 text-muted">IPFS CID</dt>
                  <dd className="break-all text-right font-mono text-[11px] text-blue-800">
                    {shortHash(doc.ipfsCid, 10, 6)}{' '}
                    <button type="button" className="font-sans font-semibold text-brand hover:underline" onClick={() => void copyText('IPFS CID', doc.ipfsCid)}>Copy</button>
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="shrink-0 text-muted">IPFS gateway link</dt>
                  <dd className="text-right">
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand hover:underline">Open encrypted payload ↗</a>
                    ) : (
                      <span className="text-muted">Unavailable</span>
                    )}
                  </dd>
                </div>
                <div className="flex justify-between gap-3"><dt className="shrink-0 text-muted">Upload timestamp</dt><dd className="text-right font-medium text-ink">{stamp(doc.uploadedAt)}</dd></div>
                <div className="flex justify-between gap-3">
                  <dt className="shrink-0 text-muted">Blockchain tx reference</dt>
                  <dd className="break-all text-right font-mono text-[11px] text-ink">{doc.blockchainTransactionHash || 'Not recorded'}</dd>
                </div>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button type="button" className="font-semibold text-brand hover:underline" onClick={() => setSelectedMeta(doc)}>Full Hashes</button>
                  <button type="button" disabled={workingId === doc.documentId} className="font-semibold text-brand hover:underline disabled:opacity-50" onClick={() => void handleLiveVerify(doc)}>
                    {workingId === doc.documentId ? 'Verifying…' : 'Verify on IPFS'}
                  </button>
                </div>
              </dl>
            ) : (
              <p className="mt-3 text-xs text-muted">Upload a real masked sample file or select an existing uploaded record above.</p>
            )}
          </div>
        )
      }

      return (
        <Card className="my-5 p-5 sm:p-6">
          <Heading
            title="Security Implementation & CID Change Demo"
            desc="Upload an original file (Scenario A) and a modified version (Scenario B), or pick two existing records, to inspect real AES-256-GCM encryption, SHA-256 hashes, Pinata IPFS CIDs, and gateway links."
            aside={canUpload ? (
              <select
                aria-label="Document category for comparison uploads"
                className="min-h-10 rounded-lg border border-line bg-white px-2.5 text-sm"
                value={demoSlotCategory}
                onChange={e => setDemoSlotCategory(e.target.value as DocumentCategory)}
              >
                {DOCUMENT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            ) : undefined}
          />
          <div className="mt-4">
            <Notice>
              <strong>Random-IV Behavior (AES-256-GCM):</strong> Every upload generates a fresh random 12-byte initialization vector (IV) and HKDF-derived per-document key before pinning to Pinata IPFS. Because of the random IV, <strong>even uploading the exact same file twice</strong> produces different encrypted bytes and a different IPFS CID. Compare the <strong>Original File SHA-256</strong> hash to prove whether the source file actually changed, and the <strong>Encrypted SHA-256 / CID</strong> to verify the exact pinned ciphertext.
            </Notice>
          </div>
          {demoSlotError && <div className="mt-4"><Notice kind="error">{demoSlotError}</Notice></div>}
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {renderDocCard('Scenario A · Original Document', docA, 'A')}
            {renderDocCard('Scenario B · Modified Document', docB, 'B')}
          </div>
          <div className="mt-5 overflow-hidden rounded-lg border border-line">
            <Table
              columns={['Feature', 'Original Document (A)', 'Modified Document (B)', 'Result']}
              rows={[
                [
                  <strong>Original filename</strong>,
                  docA ? <span className="break-all text-xs">{docA.documentName}</span> : '—',
                  docB ? <span className="break-all text-xs">{docB.documentName}</span> : '—',
                  docA && docB ? (docA.documentName === docB.documentName ? 'Same name' : 'Different name') : '—',
                ],
                [
                  <strong>Original SHA-256 hash</strong>,
                  docA ? <code className="break-all text-[11px]">{shortHash(docA.originalFileHash, 12, 8)}</code> : '—',
                  docB ? <code className="break-all text-[11px]">{shortHash(docB.originalFileHash, 12, 8)}</code> : '—',
                  originalHashChanged === null ? 'Select 2 docs' : <Badge tone={originalHashChanged ? 'amber' : 'blue'}>{originalHashChanged ? 'Changed (source edited)' : 'Identical source'}</Badge>,
                ],
                [
                  <strong>Encryption</strong>,
                  docA ? <span className="text-xs font-semibold text-emerald-800">{docA.encryptionAlgorithm.toUpperCase()}</span> : '—',
                  docB ? <span className="text-xs font-semibold text-emerald-800">{docB.encryptionAlgorithm.toUpperCase()}</span> : '—',
                  docA && docB ? 'Random 12-byte IV per upload' : '—',
                ],
                [
                  <strong>Encrypted SHA-256 hash</strong>,
                  docA ? <code className="break-all text-[11px]">{shortHash(docA.encryptedFileHash, 12, 8)}</code> : '—',
                  docB ? <code className="break-all text-[11px]">{shortHash(docB.encryptedFileHash, 12, 8)}</code> : '—',
                  encryptedHashChanged === null ? 'Select 2 docs' : <Badge tone={encryptedHashChanged ? 'amber' : 'green'}>{encryptedHashChanged ? 'Different ciphertext' : 'Same ciphertext'}</Badge>,
                ],
                [
                  <strong>IPFS CID</strong>,
                  docA ? <code className="break-all text-[11px] text-blue-800">{shortHash(docA.ipfsCid, 10, 6)}</code> : '—',
                  docB ? <code className="break-all text-[11px] text-blue-800">{shortHash(docB.ipfsCid, 10, 6)}</code> : '—',
                  cidChanged === null ? 'Select 2 docs' : <Badge tone={cidChanged ? 'green' : 'slate'}>{cidChanged ? 'Different CIDs' : 'Same CID'}</Badge>,
                ],
                [
                  <strong>CID changed?</strong>,
                  docA ? (safeGatewayHref(docA.gatewayUrl) ? <a href={safeGatewayHref(docA.gatewayUrl)!} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-brand hover:underline">Gateway A ↗</a> : '—') : '—',
                  docB ? (safeGatewayHref(docB.gatewayUrl) ? <a href={safeGatewayHref(docB.gatewayUrl)!} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-brand hover:underline">Gateway B ↗</a> : '—') : '—',
                  cidChanged === null
                    ? 'Upload or select two documents'
                    : cidChanged
                      ? (originalHashChanged ? 'Yes (modified file + random IV)' : 'Yes (same source file, random IV)')
                      : 'No',
                ],
              ]}
            />
          </div>
        </Card>
      )
    })()}

    <Card className="overflow-hidden">
      <div className="grid gap-3 border-b border-line p-5 sm:grid-cols-3">
        <Field label="Filter by document type">
          <select className={fieldClass} value={filterCategory} onChange={e => setFilterCategory(e.target.value)}>
            <option value="">All types</option>
            {DOCUMENT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Integrity status">
          <select className={fieldClass} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="Pending">Pending</option>
            <option value="Verified">Verified</option>
            <option value="Failed">Failed</option>
          </select>
        </Field>
        {role === 'Admin' && (
          <div className="flex items-end">
            <label className="flex min-h-11 items-center gap-2 font-medium">
              <input type="checkbox" checked={includeArchived} onChange={e => setIncludeArchived(e.target.checked)}/>
              Include archived documents
            </label>
          </div>
        )}
      </div>
      <Table
        columns={['Document Type', 'File & Size', 'Uploaded', 'IPFS CID', 'Encryption', 'Integrity Status', 'Last Verified', 'Actions']}
        rows={records.map(d => [
          <strong>{d.documentType}</strong>,
          <div className="min-w-0">
            <span className="block break-words font-medium">{d.documentName}</span>
            <span className="text-xs text-muted">{formatBytes(d.fileSize)} · {d.documentId.slice(0, 12)}…{d.archived ? ' · Archived' : ''}</span>
          </div>,
          stamp(d.uploadedAt),
          <div className="flex items-center gap-2">
            <code className="break-all text-xs text-blue-800">{shortHash(d.ipfsCid, 10, 6)}</code>
            <button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => void copyText('IPFS CID', d.ipfsCid)}>Copy</button>
          </div>,
          <span className="text-xs font-semibold text-emerald-800">AES-256-GCM</span>,
          <Badge tone={d.archived ? 'slate' : tone(d.verificationStatus)}>{d.archived ? 'Archived' : d.verificationStatus === 'Verified' ? 'Integrity verified' : d.verificationStatus}</Badge>,
          <span className="text-xs text-muted">{d.lastVerifiedAt ? stamp(d.lastVerifiedAt) : 'Not checked'}</span>,
          <div className="grid min-w-40 gap-1">
            <button type="button" className="min-h-9 text-left font-semibold text-brand hover:underline" onClick={() => setSelectedMeta(d)}>View Metadata</button>
            {canDownload && !d.archived && (
              <button type="button" disabled={workingId === d.documentId} className="min-h-9 text-left font-semibold text-brand hover:underline disabled:opacity-50" onClick={() => void handleLiveDownload(d)}>
                {workingId === d.documentId ? 'Working…' : 'Retrieve & Download'}
              </button>
            )}
            <button type="button" disabled={workingId === d.documentId} className="min-h-9 text-left font-semibold text-brand hover:underline disabled:opacity-50" onClick={() => void handleLiveVerify(d)}>
              {workingId === d.documentId ? 'Verifying…' : 'Verify Integrity'}
            </button>
            {canArchive && !d.archived && (
              <button type="button" disabled={workingId === d.documentId} className="min-h-9 text-left font-semibold text-red-700 hover:underline disabled:opacity-50" onClick={() => { setArchiveTarget(d); setArchiveReason(''); setUnpinRequested(false) }}>
                Archive
              </button>
            )}
          </div>,
        ])}
      />
    </Card>

    {selectedMeta && (
      <Modal title={`Document Metadata · ${selectedMeta.documentType}`} close={() => setSelectedMeta(null)}>
        <dl className="grid gap-3 text-sm">
          {[
            ['Document ID', selectedMeta.documentId],
            ['Document Type', selectedMeta.documentType],
            ['File Name', selectedMeta.documentName],
            ['MIME Type', selectedMeta.mimeType],
            ['Size', formatBytes(selectedMeta.fileSize)],
            ['Linked Loan ID', selectedMeta.loanId || 'Not linked to a loan'],
            ['Encryption', `${selectedMeta.encryptionAlgorithm.toUpperCase()} (HKDF per-document derived key)`],
            ['Uploaded At', stamp(selectedMeta.uploadedAt)],
            ['Integrity Status', selectedMeta.verificationStatus === 'Verified' ? 'Integrity verified (not ID authenticity)' : selectedMeta.verificationStatus],
            ['Last Verified', selectedMeta.lastVerifiedAt ? stamp(selectedMeta.lastVerifiedAt) : 'Not verified yet'],
            ['On-Chain Reference Tx', selectedMeta.blockchainTransactionHash || 'Not recorded'],
            ...(selectedMeta.lastVerificationError ? [['Last Verification Error', selectedMeta.lastVerificationError]] : []),
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-muted">{k}</dt>
              <dd className="break-all font-semibold">{v}</dd>
            </div>
          ))}
          <div>
            <dt className="text-muted">IPFS CID</dt>
            <dd className="break-all font-mono text-xs text-blue-800">{selectedMeta.ipfsCid}</dd>
          </div>
          {safeGatewayHref(selectedMeta.gatewayUrl) && (
            <div>
              <dt className="text-muted">IPFS Gateway Link</dt>
              <dd>
                <a href={safeGatewayHref(selectedMeta.gatewayUrl)!} target="_blank" rel="noopener noreferrer" className="break-all text-xs font-semibold text-brand hover:underline">
                  {safeGatewayHref(selectedMeta.gatewayUrl)} ↗
                </a>
              </dd>
            </div>
          )}
          <div>
            <dt className="text-muted">Original File SHA-256</dt>
            <dd className="break-all font-mono text-xs">{selectedMeta.originalFileHash}</dd>
          </div>
          <div>
            <dt className="text-muted">Encrypted Payload SHA-256</dt>
            <dd className="break-all font-mono text-xs">{selectedMeta.encryptedFileHash}</dd>
          </div>
        </dl>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button kind="secondary" onClick={() => void copyText('IPFS CID', selectedMeta.ipfsCid)}>Copy CID</Button>
          <Button onClick={() => { const doc = selectedMeta; setSelectedMeta(null); void handleLiveVerify(doc) }}>Verify Integrity</Button>
        </div>
      </Modal>
    )}

    {verifyReport && (
      <Modal title="IPFS File Integrity Verification Result" close={() => setVerifyReport(null)}>
        <div className="space-y-4">
          <Notice kind={verifyReport.valid ? 'success' : 'error'}>
            <strong>{verifyReport.valid ? 'File Integrity Verified' : 'Integrity Verification Failed'}</strong> — {verifyReport.message}
          </Notice>
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Identity Authenticity Status:</strong> Not checked. Cryptographic hash checks confirm file integrity on IPFS only and do not establish whether an Aadhaar or PAN card is genuine or belongs to the borrower.
          </div>
          <dl className="grid gap-3 text-sm">
            <div><dt className="text-muted">Document ID</dt><dd className="break-all font-mono text-xs">{verifyReport.documentId}</dd></div>
            <div><dt className="text-muted">IPFS CID</dt><dd className="break-all font-mono text-xs text-blue-800">{verifyReport.ipfsCid}</dd></div>
            <div><dt className="text-muted">Verification Timestamp</dt><dd className="font-semibold">{stamp(verifyReport.verifiedAt)}</dd></div>
            <div className="grid grid-cols-3 gap-2">
              <div><dt className="text-muted">Encrypted Hash</dt><dd className="mt-1"><Badge tone={verifyReport.encryptedHashMatch ? 'green' : 'red'}>{verifyReport.encryptedHashMatch ? 'Match' : 'Mismatch'}</Badge></dd></div>
              <div><dt className="text-muted">GCM Auth Tag</dt><dd className="mt-1"><Badge tone={verifyReport.authTagValid ? 'green' : 'red'}>{verifyReport.authTagValid ? 'Valid' : 'Invalid'}</Badge></dd></div>
              <div><dt className="text-muted">Original SHA-256</dt><dd className="mt-1"><Badge tone={verifyReport.originalHashMatch ? 'green' : 'red'}>{verifyReport.originalHashMatch ? 'Match' : 'Mismatch'}</Badge></dd></div>
            </div>
            <div><dt className="text-muted">Original SHA-256 Hash</dt><dd className="break-all font-mono text-xs">{verifyReport.originalFileHash}</dd></div>
            <div><dt className="text-muted">Retrieved Document SHA-256 Hash</dt><dd className="break-all font-mono text-xs">{verifyReport.retrievedFileHash || 'Unavailable (decryption or retrieval failed)'}</dd></div>
          </dl>
          <div className="flex justify-end"><Button onClick={() => setVerifyReport(null)}>Close Report</Button></div>
        </div>
      </Modal>
    )}

    {archiveTarget && (
      <Modal title="Archive Document" close={() => setArchiveTarget(null)}>
        <div className="space-y-4">
          <p className="text-muted">
            Archive <strong>{archiveTarget.documentType}</strong> ({shortHash(archiveTarget.ipfsCid, 10, 6)}).
            {archiveTarget.loanId ? ' Because this document is referenced by a loan record, its IPFS pin will be preserved for compliance and audit integrity.' : ' It will be soft-deleted from active views and logged to the audit ledger.'}
          </p>
          <Field label="Reason (optional)">
            <input className={fieldClass} value={archiveReason} onChange={e => setArchiveReason(e.target.value)} placeholder="e.g., Superseded by updated document" />
          </Field>
          {role === 'Admin' && !archiveTarget.loanId && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={unpinRequested} onChange={e => setUnpinRequested(e.target.checked)}/>
              Also request unpin from Pinata (unreferenced documents only)
            </label>
          )}
          <div className="flex flex-wrap gap-3">
            <Button kind="secondary" onClick={() => setArchiveTarget(null)}>Cancel</Button>
            <Button kind="danger" disabled={workingId === archiveTarget.documentId} onClick={() => void handleConfirmArchive()}>
              {workingId === archiveTarget.documentId ? 'Archiving…' : 'Confirm Archive'}
            </Button>
          </div>
        </div>
      </Modal>
    )}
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
function Reports({ apps, token }: { apps: Application[]; token?: string }) {
  const [aiData, setAiData] = useState<AiMetricsResponse | null>(null)
  const [loadingAi, setLoadingAi] = useState(false)
  const [aiError, setAiError] = useState('')

  useEffect(() => {
    if (!connected || !token) return
    let active = true
    setLoadingAi(true)
    setAiError('')
    void getAiMetrics(token)
      .then(data => { if (active) setAiData(data) })
      .catch(e => { if (active) setAiError(errorText(e)) })
      .finally(() => { if (active) setLoadingAi(false) })
    return () => { active = false }
  }, [token])

  const recent = Array.from({ length: 4 }, (_, i) => { const start = -7 * (3 - i); return { label: i === 3 ? 'Last 7 days' : `${-start + 7}–${-start + 1} days ago`, count: apps.filter(a => Math.max(0, Math.floor((Date.now() - new Date(a.date).getTime()) / 86400000)) >= -start && Math.floor((Date.now() - new Date(a.date).getTime()) / 86400000) < -start + 7).length } })
  const disbursed = apps.filter(a => a.disbursed > 0)
  const summary = [
    { title: 'Workspace Risk Distribution', rows: (['Low', 'Medium', 'High', 'Not assessed'] as const).map(label => ({ label, count: apps.filter(a => (a.risk ?? 'Not assessed') === label).length })) },
    { title: 'Application Trends', rows: recent },
    { title: 'Approval and Rejection', rows: ['Approved', 'Rejected', 'Pending'].map(label => ({ label, count: apps.filter(a => a.status === label).length })) },
    { title: 'Repayment Completion', rows: [{ label: 'Completed', count: disbursed.filter(a => !a.outstanding).length }, { label: 'In progress', count: disbursed.filter(a => a.outstanding > 0).length }] },
  ]

  const modelReady = Boolean(aiData?.modelAvailable && aiData?.modelMetrics?.metrics)
  const m = aiData?.modelMetrics?.metrics
  const cm = m?.confusion_matrix
  const ds = aiData?.datasetStats
  const fmtMetric = (v?: number | null) => typeof v === 'number' ? v.toFixed(4) : '—'

  return <><Intro title="Reports, Model Evaluation & Dataset Analytics" desc="Transparent three-class (Low, Medium, High) model metrics from the FastAPI service and verified statistics directly from the SmartLend synthetic dataset." />
    <Notice kind={modelReady ? 'success' : 'info'}>
      {loadingAi ? 'Loading live model metrics and dataset statistics…' : aiError ? `Could not load AI metrics: ${aiError}` : modelReady
        ? <><strong>Trained model connected:</strong> {aiData?.modelMetrics?.model_name} ({aiData?.modelMetrics?.model_version || '—'}) · Dataset: {aiData?.modelMetrics?.dataset_version || ds?.datasetVersion || DATASET_VERSION}. {SYNTHETIC_DISCLAIMER}</>
        : <><strong>Awaiting trained model artifact.</strong> {aiData?.modelError || 'No trained model artifact is connected in this environment.'} Model metrics and the 3×3 confusion matrix are intentionally left blank (<code>—</code>) — no metrics are fabricated.</>}
    </Notice>

    <div className="my-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Metric title="Macro F1" value={modelReady ? fmtMetric(m?.macro_f1) : '—'} detail="Equal weight across Low, Medium, High" icon="chart"/>
      <Metric title="Weighted F1" value={modelReady ? fmtMetric(m?.weighted_f1) : '—'} detail="Support-weighted 3-class F1" icon="chart" color="teal"/>
      <Metric title="Multiclass ROC-AUC" value={modelReady ? fmtMetric(m?.roc_auc_ovr_macro) : '—'} detail="One-vs-rest macro AUC" icon="activity" color="violet"/>
      <Metric title="Accuracy" value={modelReady ? fmtMetric(m?.accuracy) : '—'} detail="Held-out stratified 20% split" icon="check" color="amber"/>
    </div>

    <div className="grid gap-5 xl:grid-cols-2">
      <Card className="overflow-hidden">
        <div className="p-5"><Heading title="3×3 Confusion Matrix" desc={`Target: risk_category (class order: Low, Medium, High) · ${modelReady ? 'Held-out stratified validation split' : 'Awaiting trained model artifact'}`}/></div>
        <Table
          columns={['Actual \\ Predicted', 'Predicted Low', 'Predicted Medium', 'Predicted High']}
          rows={RISK_CLASSES.map((rowCls, ri) => [
            <strong>Actual {rowCls}</strong>,
            ...RISK_CLASSES.map((_, ci) => modelReady && cm?.[ri]?.[ci] !== undefined ? String(cm[ri][ci]) : '—'),
          ])}
        />
      </Card>
      <Card className="overflow-hidden">
        <div className="p-5"><Heading title="Per-Class Precision, Recall & F1" desc={modelReady ? 'Measured on held-out validation split' : 'Awaiting trained model artifact'}/></div>
        <Table
          columns={['Risk Class', 'Precision', 'Recall', 'F1', 'Support']}
          rows={RISK_CLASSES.map(cls => {
            const pc = m?.per_class?.[cls]
            return [
              <Badge tone={tone(cls)}>{cls}</Badge>,
              modelReady ? fmtMetric(pc?.precision) : '—',
              modelReady ? fmtMetric(pc?.recall) : '—',
              modelReady ? fmtMetric(pc?.f1_score ?? pc?.f1) : '—',
              modelReady && pc ? String(pc.support) : '—',
            ]
          })}
        />
      </Card>
    </div>

    {modelReady && aiData?.modelMetrics?.ablation_results && (() => {
      const ablationRows = Object.entries(aiData.modelMetrics.ablation_results).flatMap(([featureSet, models]) =>
        Object.entries(models).map(([modelName, scores]) => [
          <strong>{modelName}</strong>,
          <code className="text-xs text-blue-800">{featureSet}</code>,
          featureSet === 'raw_12' ? '12' : featureSet === 'predecision_17' ? '17' : '—',
          scores.macro_f1.toFixed(4),
          scores.weighted_f1.toFixed(4),
          scores.roc_auc_ovr_macro !== null ? scores.roc_auc_ovr_macro.toFixed(4) : '—',
        ]),
      )
      return ablationRows.length > 0 ? (
        <Card className="mt-5 overflow-hidden">
          <div className="p-5"><Heading title="Model Comparison & Feature Ablation" desc={`Stratified comparison of raw_12 vs predecision_17 feature sets (benchmark APR: ${aiData.modelMetrics.benchmark_apr_percent ?? DEFAULT_BENCHMARK_APR_PERCENT}%; annual_interest_rate_percent excluded).`}/></div>
          <Table
            columns={['Model', 'Feature Set', 'Features', 'Macro F1', 'Weighted F1', 'ROC-AUC (OVR)']}
            rows={ablationRows}
          />
        </Card>
      ) : null
    })()}

    <Card className="mt-5 p-5 sm:p-6">
      <Heading
        title="Training Dataset Analytics (Synthetic Data Distributions)"
        desc={ds ? `${ds.filename} · ${ds.totalRows.toLocaleString('en-IN')} rows × ${ds.totalColumns} columns · Missing: ${ds.missingValues} · Duplicates: ${ds.duplicateRows}` : 'Connect to the backend API to inspect live statistics computed directly from the uploaded SmartLend CSV dataset.'}
        aside={<Badge tone="amber">Not model metrics</Badge>}
      />
      {ds ? <>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-line bg-slate-50/70 p-4"><div className="text-xs text-muted">Total Records</div><div className="mt-1 text-2xl font-bold">{ds.totalRows.toLocaleString('en-IN')}</div></div>
          <div className="rounded-lg border border-line bg-slate-50/70 p-4"><div className="text-xs text-muted">Columns ({ds.rawFeatureCount} raw / {ds.derivedFeatureCount} derived)</div><div className="mt-1 text-2xl font-bold">{ds.totalColumns}</div></div>
          <div className="rounded-lg border border-line bg-slate-50/70 p-4"><div className="text-xs text-muted">Missing / Duplicates</div><div className="mt-1 text-2xl font-bold">{ds.missingValues} / {ds.duplicateRows}</div></div>
          <div className="rounded-lg border border-line bg-slate-50/70 p-4"><div className="text-xs text-muted">Imbalance (High : Low)</div><div className="mt-1 text-2xl font-bold">{ds.imbalanceRatio}:1</div></div>
        </div>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-bold text-ink">Class Distribution (risk_category)</h3>
            <div className="mt-3 grid gap-3">
              {RISK_CLASSES.map(cls => {
                const entry = ds.classDistribution.find(c => c.risk === cls)
                const count = entry?.count ?? 0
                const pct = entry?.pct ?? (ds.totalRows ? (count / ds.totalRows) * 100 : 0)
                const barColor = cls === 'Low' ? 'bg-teal-600' : cls === 'High' ? 'bg-red-600' : 'bg-amber-500'
                return <div key={cls}>
                  <div className="mb-1 flex justify-between text-sm"><span>{cls} Risk</span><strong>{count.toLocaleString('en-IN')} ({pct.toFixed(2)}%)</strong></div>
                  <div className="h-2.5 rounded-full bg-slate-100"><div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }}/></div>
                </div>
              })}
            </div>
            <div className="mt-4 rounded-lg border border-blue-200/80 bg-[#edf4ff] p-3 text-xs leading-relaxed text-[#23447a]">
              <strong>Leakage Prevention:</strong> {ds.leakageNote}
            </div>
          </div>
          <div>
            <h3 className="text-sm font-bold text-ink">Risk Breakdown by Repayment History</h3>
            <div className="mt-3 overflow-x-auto">
              <Table
                columns={['Tier', 'Total', 'Low', 'Medium', 'High']}
                rows={ds.repaymentHistoryByRisk.map(r => [<strong>{r.label}</strong>, r.total.toLocaleString('en-IN'), r.Low.toLocaleString('en-IN'), r.Medium.toLocaleString('en-IN'), r.High.toLocaleString('en-IN')])}
              />
            </div>
          </div>
        </div>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-bold text-ink">Risk Breakdown by Income Stability</h3>
            <div className="mt-3 overflow-x-auto">
              <Table
                columns={['Tier', 'Total', 'Low', 'Medium', 'High']}
                rows={ds.incomeStabilityByRisk.map(r => [<strong>{r.label}</strong>, r.total.toLocaleString('en-IN'), r.Low.toLocaleString('en-IN'), r.Medium.toLocaleString('en-IN'), r.High.toLocaleString('en-IN')])}
              />
            </div>
          </div>
          <div>
            <h3 className="text-sm font-bold text-ink">Risk Breakdown by Previous Default</h3>
            <div className="mt-3 overflow-x-auto">
              <Table
                columns={['Default', 'Total', 'Low', 'Medium', 'High']}
                rows={ds.previousDefaultByRisk.map(r => [<strong>{r.label}</strong>, r.total.toLocaleString('en-IN'), r.Low.toLocaleString('en-IN'), r.Medium.toLocaleString('en-IN'), r.High.toLocaleString('en-IN')])}
              />
            </div>
          </div>
        </div>
        {ds.featureMeansByRisk.length > 0 && <div className="mt-5">
          <h3 className="mb-3 text-sm font-bold text-ink">Mean Numeric Feature Values by Risk Category</h3>
          <Table
            columns={['Feature', 'Low Mean', 'Medium Mean', 'High Mean']}
            rows={ds.featureMeansByRisk.map(row => {
              const fmt = (v: number) => row.unit === 'inr' ? money(v) : row.unit === 'ratio' ? v.toFixed(3) : row.unit === 'months' ? `${v.toFixed(1)} mo` : row.unit === 'pct' ? `${v.toFixed(2)}%` : v.toLocaleString('en-IN')
              return [row.label, fmt(row.Low), fmt(row.Medium), fmt(row.High)]
            })}
          />
        </div>}
        {ds.dataQualityNotes.length > 0 && <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Synthetic Dataset Quality Notes:</strong>
          <ul className="mt-2 list-disc space-y-1 pl-5">{ds.dataQualityNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </div>}
      </> : <p className="mt-3 text-sm text-muted">Dataset statistics are loaded from <code>/api/v1/ai/metrics</code> when connected to the backend server.</p>}
    </Card>

    <div className="mt-5 grid gap-5 sm:grid-cols-2">{summary.map(g => <Card key={g.title} className="p-5"><Heading title={g.title} desc="Active workspace application data"/><div className="mt-4 grid gap-3">{g.rows.map((r, i) => <div key={r.label}><div className="mb-1 flex justify-between gap-3"><span>{r.label}</span><strong>{r.count}</strong></div><div className="h-2 rounded-full bg-slate-100"><div className={`h-full rounded-full ${i % 2 ? 'bg-teal-600' : 'bg-brand'}`} style={{ width: `${100 * r.count / Math.max(1, ...g.rows.map(x => x.count))}%` }}/></div></div>)}</div></Card>)}</div>
  </>
}
type DemoUser = { id?: string; name: string; email: string; phone?: string | null; role: Role; enabled: boolean; mustChangePassword?: boolean }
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
        [connected ? 'IPFS documents' : 'Demo IPFS documents', docCount, 'folder'],
        ['Ledger integrity', <span className="text-lg">{connected ? liveLedgerStatus : (events.every((_, i) => integrity(events, i).valid) ? 'Verified' : 'Alert')}</span>, 'chain'],
      ]
    : [['Total applications', apps.length, 'file'], ...statusCards(apps).filter(([s]) => role === 'Lender' || s !== 'Rejected').map(([s, n]): [string, ReactNode, string] => [`${s} applications`, n, s === 'Pending' ? 'clock' : 'shield']), [role === 'Borrower' ? 'Outstanding balance' : 'Simulated disbursement', money(role === 'Borrower' ? outstanding : disbursed), 'wallet']]
  return <><Intro title={`${role === 'Admin' ? 'Administrator' : role} Dashboard`} desc={role === 'Borrower' ? 'Track your synthetic applications, credit insights and repayments.' : 'Monitor lending operations and activity in this workspace.'} actions={<div className="flex flex-wrap gap-2">{role === 'Admin' && <Button kind="secondary" onClick={() => go('users')}>Create Lender Account</Button>}<Button onClick={() => go(role === 'Borrower' ? 'apply' : role === 'Lender' ? 'applications' : 'users')}>{role === 'Borrower' ? 'Apply for New Loan' : role === 'Lender' ? 'View Applications' : 'Manage Users & Roles'} <Icon name="arrow" size={16}/></Button></div>}/>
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
function ChangePasswordScreen({ session, onChanged, onLogout }: { session: Session; onChanged: (s: Session) => void; onLogout: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    if (!currentPassword) { setError('Enter the temporary password provided by your Administrator.'); return }
    if (newPassword.length < 12) { setError('New password must be at least 12 characters long.'); return }
    if (newPassword === currentPassword) { setError('New password must be different from your temporary password.'); return }
    if (newPassword !== confirmPassword) { setError('New password and confirmation must match.'); return }
    setBusy(true)
    try {
      const updated = await changePassword(session.accessToken, { currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      onChanged(updated)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto max-w-lg px-5 py-12">
      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Logo/>
          <Badge tone="amber">Password Change Required</Badge>
        </div>
        <div className="mt-6">
          <Intro
            title="Set Your New Password"
            desc={`Signed in as ${session.user.email} (${session.user.role}). You must replace your temporary password before accessing the dashboard.`}
          />
        </div>
        <Notice>Choose a strong password with at least 12 characters. Your dashboard and API access remain locked until this step is completed.</Notice>
        <form className="mt-5 grid gap-4" noValidate onSubmit={e => void submit(e)}>
          <Field label="Current temporary password">
            <input
              type={showPasswords ? 'text' : 'password'}
              className={fieldClass}
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              placeholder="Enter temporary password"
              autoComplete="current-password"
              required
            />
          </Field>
          <Field label="New password (minimum 12 characters)">
            <input
              type={showPasswords ? 'text' : 'password'}
              className={fieldClass}
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              placeholder="Minimum 12 characters"
              autoComplete="new-password"
              minLength={12}
              required
            />
          </Field>
          <Field label="Confirm new password">
            <input
              type={showPasswords ? 'text' : 'password'}
              className={fieldClass}
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              autoComplete="new-password"
              minLength={12}
              required
            />
          </Field>
          <label className="flex min-h-9 items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={showPasswords} onChange={e => setShowPasswords(e.target.checked)}/>
            Show passwords
          </label>
          {error && <Notice kind="error">{error}</Notice>}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={busy}>{busy ? 'Updating Password…' : 'Update Password & Continue'}</Button>
            <Button kind="secondary" onClick={onLogout}>Sign Out</Button>
          </div>
        </form>
      </Card>
    </main>
  )
}
function AdminUsers({ users, setUsers, token, onApiError }: { users: DemoUser[]; setUsers: (u: DemoUser[] | ((prev: DemoUser[]) => DemoUser[])) => void; token?: string; onApiError: (e: unknown) => void }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [lenderBusy, setLenderBusy] = useState(false)
  const [lenderErr, setLenderErr] = useState('')
  const [lenderName, setLenderName] = useState('')
  const [lenderEmail, setLenderEmail] = useState('')
  const [lenderPhone, setLenderPhone] = useState('')
  const [lenderTempPassword, setLenderTempPassword] = useState('')
  const [oneTimeCreds, setOneTimeCreds] = useState<{ title: string; email: string; tempPassword: string } | null>(null)
  const [copyNote, setCopyNote] = useState('')
  const [resetTarget, setResetTarget] = useState<DemoUser | null>(null)
  const [resetTempPassword, setResetTempPassword] = useState('')
  const [resetBusy, setResetBusy] = useState(false)
  const [resetErr, setResetErr] = useState('')
  async function refresh() {
    if (!token) return
    setBusy(true); setErr('')
    try {
      const data = await listUsers(token)
      setUsers(data.users.map(u => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, enabled: u.status !== 'Disabled', mustChangePassword: Boolean(u.mustChangePassword) })))
    } catch (e) { onApiError(e) } finally { setBusy(false) }
  }
  useEffect(() => { if (connected && token) void refresh() }, [token])
  async function copyCred(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopyNote(`${label} copied to clipboard.`)
    } catch {
      setCopyNote(`Could not copy ${label}. Copy it manually.`)
    }
  }
  async function createLender(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLenderErr(''); setCopyNote('')
    const name = lenderName.trim()
    const email = lenderEmail.trim().toLowerCase()
    const phone = lenderPhone.trim()
    const suppliedPassword = lenderTempPassword
    if (!name) { setLenderErr('Enter the lender’s full name.'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setLenderErr('Enter a valid email address.'); return }
    if (!/^[0-9+\-\s()]{7,20}$/.test(phone)) { setLenderErr('Enter a valid phone number (7–20 digits).'); return }
    if (suppliedPassword && suppliedPassword.length < 12) { setLenderErr('Temporary password must be at least 12 characters, or leave blank to auto-generate one.'); return }
    if (!connected) {
      const demoTemp = suppliedPassword || 'DemoTemp#2026!'
      setUsers(list => [{ name, email, phone, role: 'Lender', enabled: true, mustChangePassword: true }, ...list.filter(u => u.email !== email)])
      setOneTimeCreds({ title: 'Lender Account Created — One-Time Credentials', email, tempPassword: demoTemp })
      setLenderName(''); setLenderEmail(''); setLenderPhone(''); setLenderTempPassword('')
      return
    }
    if (!token) return
    setLenderBusy(true)
    try {
      const res = await createLenderAccount(token, {
        name,
        email,
        phone,
        role: 'Lender',
        ...(suppliedPassword ? { password: suppliedPassword } : {}),
      })
      const { user } = res
      setUsers(list => [{ id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, enabled: user.status !== 'Disabled', mustChangePassword: Boolean(user.mustChangePassword) }, ...list])
      setOneTimeCreds({ title: 'Lender Account Created — One-Time Credentials', email: user.email, tempPassword: res.temporaryPassword ?? suppliedPassword })
      setLenderName(''); setLenderEmail(''); setLenderPhone(''); setLenderTempPassword('')
    } catch (error) {
      setLenderErr(errorText(error))
    } finally {
      setLenderBusy(false)
    }
  }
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
      setUsers(list => [{ id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, enabled: user.status !== 'Disabled', mustChangePassword: Boolean(user.mustChangePassword) }, ...list])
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
      setUsers(list => list.map(item => item.id === u.id ? { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, enabled: user.status !== 'Disabled', mustChangePassword: Boolean(user.mustChangePassword) } : item))
      setMsg(`Updated ${user.email} (${user.role} · ${user.status}).`)
    } catch (error) { setErr(errorText(error)) } finally { setBusy(false) }
  }
  async function handleResetLenderPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!resetTarget) return
    setResetErr(''); setCopyNote('')
    const suppliedPassword = resetTempPassword
    if (suppliedPassword && suppliedPassword.length < 12) {
      setResetErr('Temporary password must be at least 12 characters, or leave blank to auto-generate one.')
      return
    }
    if (!connected || !resetTarget.id) {
      const demoTemp = suppliedPassword || 'DemoReset#2026!'
      setUsers(list => list.map(item => item === resetTarget ? { ...item, mustChangePassword: true } : item))
      setOneTimeCreds({ title: 'Lender Password Reset — One-Time Credentials', email: resetTarget.email, tempPassword: demoTemp })
      setResetTarget(null); setResetTempPassword('')
      return
    }
    if (!token) return
    setResetBusy(true)
    try {
      const res = await resetLenderPassword(token, resetTarget.id, suppliedPassword ? { password: suppliedPassword } : {})
      const { user } = res
      setUsers(list => list.map(item => item.id === resetTarget.id ? { ...item, mustChangePassword: Boolean(user.mustChangePassword) } : item))
      setOneTimeCreds({ title: 'Lender Password Reset — One-Time Credentials', email: user.email, tempPassword: res.temporaryPassword ?? suppliedPassword })
      setResetTarget(null); setResetTempPassword('')
    } catch (error) {
      setResetErr(errorText(error))
    } finally {
      setResetBusy(false)
    }
  }
  return <>
    <Intro title="User & Role Management" desc="Provision Lender accounts, assign authorized roles, and manage workspace access." actions={connected && token ? <Button kind="secondary" disabled={busy} onClick={() => void refresh()}>Refresh Users</Button> : undefined}/>
    <Card className="mb-5 p-5 sm:p-6">
      <Heading
        title="Create Lender Account"
        desc="Admin-only provisioning stored in the MongoDB users collection with role fixed to Lender and bcrypt-hashed password. The lender must change the temporary password on first login."
        aside={<Badge tone="blue">Role: Lender</Badge>}
      />
      <form className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" noValidate onSubmit={e => void createLender(e)}>
        <Field label="Lender full name"><input className={fieldClass} required value={lenderName} onChange={e => setLenderName(e.target.value)} placeholder="Priya Nair"/></Field>
        <Field label="Email address"><input type="email" className={fieldClass} required value={lenderEmail} onChange={e => setLenderEmail(e.target.value)} placeholder="lender@organization.test"/></Field>
        <Field label="Phone number"><input type="tel" className={fieldClass} required value={lenderPhone} onChange={e => setLenderPhone(e.target.value)} placeholder="+91 98000 10001"/></Field>
        <Field label="Role (locked)"><input className={`${fieldClass} bg-slate-50 font-semibold text-ink`} value="Lender" readOnly/></Field>
        <Field label="Temporary password (optional)"><input type="password" className={fieldClass} value={lenderTempPassword} onChange={e => setLenderTempPassword(e.target.value)} placeholder="Leave blank to auto-generate"/></Field>
        <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={lenderBusy}>{lenderBusy ? 'Creating Lender…' : 'Create Lender Account'}</Button>
          <span className="text-xs text-muted">If left blank, the server securely generates a random 16-character temporary password shown once below.</span>
        </div>
      </form>
      {lenderErr && <div className="mt-4"><Notice kind="error">{lenderErr}</Notice></div>}
      {oneTimeCreds && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>{oneTimeCreds.title}</strong>
            <button type="button" className="text-xs font-semibold text-emerald-900 underline" onClick={() => { setOneTimeCreds(null); setCopyNote('') }}>Dismiss &amp; Clear</button>
          </div>
          <p className="mt-1 text-xs text-emerald-900">Share these credentials securely with the lender. This temporary password is shown only once and is not stored in plaintext or retrievable later. The lender must change it on first login.</p>
          <dl className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded border border-emerald-200 bg-white px-3 py-2">
              <dt className="text-xs text-muted">Lender Email</dt>
              <dd className="mt-0.5 flex items-center justify-between gap-2 font-mono text-xs break-all">
                <span>{oneTimeCreds.email}</span>
                <button type="button" className="shrink-0 font-sans font-semibold text-brand hover:underline" onClick={() => void copyCred('Email', oneTimeCreds.email)}>Copy</button>
              </dd>
            </div>
            <div className="rounded border border-emerald-200 bg-white px-3 py-2">
              <dt className="text-xs text-muted">One-Time Temporary Password</dt>
              <dd className="mt-0.5 flex items-center justify-between gap-2 font-mono text-xs break-all">
                <span>{oneTimeCreds.tempPassword}</span>
                <button type="button" className="shrink-0 font-sans font-semibold text-brand hover:underline" onClick={() => void copyCred('Temporary password', oneTimeCreds.tempPassword)}>Copy</button>
              </dd>
            </div>
          </dl>
          {copyNote && <p className="mt-2 text-xs font-semibold text-emerald-900">{copyNote}</p>}
        </div>
      )}
    </Card>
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
    <Card className="overflow-hidden"><Table columns={['Name', 'Email', 'Role', 'Status', 'Password Setup', 'Actions']} rows={users.map(u => [u.name, u.email, <select aria-label={`Role for ${u.email}`} className="min-h-10 rounded-lg border border-line bg-white px-2 py-1" disabled={busy} value={u.role} onChange={e => void update(u, { role: e.target.value as Role })}>{(['Borrower', 'Lender', 'Admin', 'Auditor'] as Role[]).map(r => <option key={r} value={r}>{r}</option>)}</select>, <Badge tone={u.enabled ? 'green' : 'slate'}>{u.enabled ? 'Active' : 'Disabled'}</Badge>, u.mustChangePassword ? <Badge tone="amber">Change required</Badge> : <Badge tone="green">Ready</Badge>, <div className="flex flex-wrap gap-3">{u.role === 'Lender' && <button type="button" disabled={busy} className="min-h-11 font-semibold text-brand hover:underline" onClick={() => { setResetTarget(u); setResetTempPassword(''); setResetErr('') }}>Reset Password</button>}<button disabled={busy} className="min-h-11 font-semibold text-brand hover:underline" onClick={() => void update(u, { enabled: !u.enabled })}>{u.enabled ? 'Disable user' : 'Enable user'}</button></div>])}/></Card>
    {resetTarget && (
      <Modal title="Reset Lender Password" close={() => { if (!resetBusy) { setResetTarget(null); setResetTempPassword(''); setResetErr('') } }}>
        <form className="grid gap-4" noValidate onSubmit={e => void handleResetLenderPassword(e)}>
          <p className="text-sm text-muted">
            Reset the password for existing Lender account <strong className="text-ink">{resetTarget.name}</strong> (<code className="text-blue-800">{resetTarget.email}</code>). No duplicate account will be created.
          </p>
          <Notice>The new password is hashed with bcrypt in the MongoDB <code>users</code> collection, <code>mustChangePassword</code> is set to <code>true</code>, and <code>passwordChangedAt</code> is cleared so the lender must change it on next login.</Notice>
          <Field label="New temporary password (optional)">
            <input
              type="password"
              className={fieldClass}
              value={resetTempPassword}
              onChange={e => setResetTempPassword(e.target.value)}
              placeholder="Leave blank to auto-generate 16-char password"
              autoComplete="new-password"
              minLength={12}
            />
          </Field>
          {resetErr && <Notice kind="error">{resetErr}</Notice>}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={resetBusy}>{resetBusy ? 'Resetting Password…' : 'Confirm Password Reset'}</Button>
            <Button kind="secondary" disabled={resetBusy} onClick={() => { setResetTarget(null); setResetTempPassword(''); setResetErr('') }}>Cancel</Button>
          </div>
        </form>
      </Modal>
    )}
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
  const [docSlots, setDocSlots] = useState<LoanDocSlot[]>(defaultLoanDocSlots)
  const [liveDocCount, setLiveDocCount] = useState(0)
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
    setRole('Borrower'); setActiveUser(initialUsers[0]); setForm(sample); setProfile({ name: sample.name, email: sample.email }); setFormDocs([]); setDocSlots(defaultLoanDocSlots); setLiveDocCount(0); setIdentity('Pending')
    go('login')
  }
  function onSession(s: Session, keepRoute = false) {
    const { user } = s
    setSession(s); setApps([]); setAppId(''); setRole(user.role); setActiveUser({ ...user, enabled: user.status !== 'Disabled' })
    setProfile({ name: user.name, email: user.email }); setForm({ ...sample, name: user.name, email: user.email }); setFormDocs([]); setDocSlots(defaultLoanDocSlots); setLiveDocCount(0)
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
  const mustChangePassword = Boolean(session?.user.mustChangePassword)
  useEffect(() => {
    if (!token || mustChangePassword) {
      setAuditStatus(null)
      setAuditLogs([])
      return
    }
    let ignore = false
    setLoading(true); setApiError('')
    loadLoans(token).then(rows => { if (!ignore) setApps(rows) }, e => { if (!ignore) applyApiError(e) }).finally(() => { if (!ignore) setLoading(false) })
    listDocuments(token).then(res => { if (!ignore) setLiveDocCount(res.documents.length) }).catch(() => {})
    void refreshAuditOverview(token)
    return () => { ignore = true; setLoading(false) }
  }, [token, mustChangePassword])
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
  function submit(documentIds: string[] = []) {
    if (connected) {
      void updateLoan('/loans', 'POST', appPayload(form, documentIds), 'Application saved with attached encrypted documents. Your budget-based estimate is ready.', 'recommendation')
        .then(() => { setDocSlots(defaultLoanDocSlots); setLiveDocCount(c => c) })
        .catch(() => {})
      return
    }
    const a: Application = { ...form, id: `SL-${1043 + apps.length - initialApps.length}`, date: dateAt(), status: 'Pending', verified: identity === 'Verified', docs: formDocs.filter(Boolean), approved: 0, disbursed: 0, outstanding: 0, repayments: [] }
    setApps(list => [a, ...list]); setAppId(a.id); setEvents(list => addEvent(list, a.id, 'Application submitted')); go('assessment'); setToast(`Application ${a.id} submitted. The assessment shows synthetic scenarios, not a prediction for this application.`)
  }
  function open(a: Application) { setAppId(a.id); if (a.risk) viewRisk(a.risk); go('review') }
  const supportLink: [string, string, string] = ['Customer Care', 'info', 'support']
  const links = role === 'Borrower' || role === 'Admin' ? [...navs[role].slice(0, -1), [...navs[role].at(-1)!, supportLink]] : navs[role]
  const restricted = role === 'Borrower' ? ['applications', 'approved', 'rejected', 'review', 'contract', 'users', 'products', 'reports'] : role === 'Lender' ? ['users', 'products', 'identity', 'apply', 'profile', 'loans', 'repayments', 'support'] : role === 'Auditor' ? knownPages.filter(p => !['overview', 'ledger', 'documents', 'reports'].includes(p)) : ['identity', 'apply', 'profile', 'loans', 'repayments', 'contract']
  const accessDenied = restricted.includes(page)
  const current = accessDenied ? 'overview' : page
  const label = links.flat().find(l => l[2] === current)?.[0] ?? ({ review: 'Application Review', reports: 'Model Evaluation', recommendation: 'Loan Recommendations', products: 'Loan Products' } as Record<string, string>)[current] ?? 'Workspace'
  if (page === 'home') return <Landing enter={() => go('assessment')} auth={m => go(m.toLowerCase())}/>
  if (checkingSession && page !== 'assessment') return <main className="mx-auto max-w-lg px-5 py-14"><Card className="p-6"><Notice>Restoring your session…</Notice></Card></main>
  if (session && session.user.mustChangePassword && page !== 'home') {
    return <ChangePasswordScreen
      session={session}
      onChanged={s => { onSession(s); setToast('Password updated. Welcome to your workspace.') }}
      onLogout={signOut}
    />
  }
  if (page === 'login' || page === 'register' || (connected && !session && page !== 'assessment')) return <><Auth key={page === 'register' ? 'register' : 'login'} mode={page === 'register' ? 'Register' : 'Login'} setMode={m => go(m.toLowerCase())} enter={enter} onSession={s => onSession(s)} users={users} back={() => go('home')}/>{toast && <div className="mx-auto max-w-lg px-5"><Notice kind="error">{toast}</Notice></div>}</>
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
      {current === 'overview' && (role === 'Auditor' ? <AuditorDashboard apps={apps} events={events} auditStatus={auditStatus} go={go}/> : <WorkspaceOverview role={role} apps={role === 'Borrower' ? myApps : apps} events={connected ? [] : role === 'Borrower' ? events.filter(e => myApps.some(a => a.id === e.loan)) : events} auditLogs={auditLogs} auditStatus={auditStatus} users={users} docCount={connected ? liveDocCount : docs.length} go={go} open={open}/>)}
      {current === 'reports' && <Reports apps={role === 'Borrower' ? myApps : apps} token={token}/>}
      {current === 'identity' && <><Intro title="Digital Identity Verification" desc="Verify a synthetic digital credential before submitting a loan application."/><div className="mb-5"><Notice>This is a demo digital credential, not government identity verification. No real signature is checked.</Notice></div><Card className="p-6"><Heading title="Demo Identity Profile" aside={<Badge tone={tone(identity)}>{identity === 'Verified' ? 'Verification Successful' : `Verification ${identity}`}</Badge>}/><dl className="my-5 grid gap-4 sm:grid-cols-2">{[['Credential holder', profile.name], ['Credential ID', `DEMO-${demoHash(profile.email).slice(2)}`], ['Credential issuer', 'SmartLend Demo Authority'], ['Created', dateLabel(sessionDate)], ['Digital signature status', identity === 'Verified' ? 'Valid (simulated)' : identity === 'Failed' ? 'Invalid (simulated)' : 'Not checked']].map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="mt-1 font-semibold">{v}</dd></div>)}</dl><label className="mb-4 flex min-h-11 items-center gap-2"><input type="checkbox" checked={badCredential} onChange={e => { setBadCredential(e.target.checked); setIdentity('Pending') }}/> Test a failed demo credential</label><div className="flex flex-wrap gap-3"><Button onClick={() => setIdentity(badCredential ? 'Failed' : 'Verified')}>Verify Identity</Button>{identity === 'Verified' && <Button kind="secondary" onClick={() => go('apply')}>Continue to Application</Button>}</div>{identity === 'Failed' && <div className="mt-4"><Notice kind="error">The simulated signature is invalid. Clear the failure test and verify again.</Notice></div>}</Card></>}
      {current === 'apply' && <LoanForm form={form} setForm={setForm} savedDocs={formDocs} setDocs={setFormDocs} docSlots={docSlots} setDocSlots={setDocSlots} token={token} verified={connected || identity === 'Verified'} go={go} save={() => setToast('Draft kept in this browser session. It will reset on refresh.')} submit={submit} busy={busy}/>}
      {['applications', 'approved', 'rejected'].includes(current) && <><Intro title={label} desc="Search and review synthetic applications and their demo decisions."/><Applications key={current} apps={apps} select={open} fixed={current === 'approved' ? 'Approved' : current === 'rejected' ? 'Rejected' : undefined}/></>}
      {current === 'review' && (app ? <Review key={app.id} app={app} go={go} busy={busy} canDecide={role === 'Lender'} canAssign={connected && role === 'Admin'} lenders={users.filter((u): u is typeof u & { id: string } => u.role === 'Lender' && u.enabled && Boolean(u.id)).map(u => ({ id: u.id, name: u.name, email: u.email }))} onAssign={connected && role === 'Admin' ? (id, lenderId) => { void updateLoan(`/loans/${id}/assign`, 'PATCH', { lenderId }, lenderId ? 'Loan assigned to Lender.' : 'Loan unassigned from Lender.').catch(() => {}) } : undefined} onAssess={connected ? id => { void updateLoan(`/loans/${id}/assess`, 'POST', undefined, 'AI risk assessment updated.').catch(() => {}) } : undefined} decide={(status, reason) => { if (connected) void updateLoan(`/loans/${app.id}/decision`, 'PATCH', { status, reason }, 'Decision saved.').catch(() => {}); else change({ ...app, status, reason, approved: status === 'Approved' ? app.amount : 0 }, status === 'Approved' ? 'Lender approval' : 'Lender rejection') }}/> : <Notice>No application to review yet.</Notice>)}
      {current === 'contract' && (app && (!connected || role === 'Lender') ? <Contract app={app} apps={apps} select={setAppId} events={connected ? [] : events} change={change} go={go} busy={busy} token={token} onRegister={connected ? id => updateLoan(`/loans/${id}/blockchain/register`, 'POST', undefined, 'Loan registered on FinTrustLoan contract.') : undefined} onDisburse={connected ? id => updateLoan(`/loans/${id}/disburse`, 'POST', undefined, 'Simulated disbursement executed on smart contract.') : undefined}/> : <Notice>Disbursement is available to lenders with a saved loan application.</Notice>)}
      {current === 'ledger' && <Ledger events={events} setEvents={setEvents} readOnly={role === 'Auditor'} role={role} token={token} onAuditUpdated={s => setAuditStatus(s)}/>}
      {current === 'documents' && <Documents docs={docs} setDocs={setDocs} role={role} token={token} apps={role === 'Borrower' ? myApps : apps} onDocsCountChange={setLiveDocCount} onApiError={applyApiError}/>}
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
