import { useEffect, useMemo, useState } from 'react';
import {
  allocate,
  calculate,
  effectiveAnswers,
  inquiryList,
  insurancePremium,
  milestones,
  stageRisks,
  missingCharges,
  resolveTerm,
  riskProfile,
  type Allocated,
  type Payer,
  type Result,
  type Shipment,
} from '@ttc/engine';
import { labelFor, MODES, rules, TERM_CODES } from '@ttc/rules';
import { enumLabels, LangContext, useT, type Lang } from './i18n';
import { CURRENCIES, clearAmounts, demoState, loadState, saveState, toChargeLines, visibleQuestions, type AppState } from './state';

const chargeByCode = new Map(rules.charges.map((c) => [c.code, c]));
const termByCode = new Map(rules.terms.map((t) => [t.code, t]));

/** Each language has its own page: index.html (English) and zh.html (Chinese). */
const pageLang: Lang = document.documentElement.lang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
const otherLangHref = pageLang === 'zh' ? './' : './zh.html';

export default function App() {
  const [state, setState] = useState<AppState>(loadState);
  useEffect(() => saveState(state), [state]);

  return (
    <LangContext.Provider value={pageLang}>
      <Page state={state} setState={setState} />
    </LangContext.Provider>
  );
}

function Page({ state, setState }: { state: AppState; setState: (s: AppState) => void }) {
  const { t, tx, lang } = useT();
  const { shipment } = state;
  const lines = useMemo(() => toChargeLines(state.lines), [state.lines]);
  const result = useMemo(() => calculate(shipment, lines), [shipment, lines]);
  const alloc = useMemo(() => allocate(shipment), [shipment]);
  const risk = useMemo(() => riskProfile(shipment), [shipment]);
  const resolved = resolveTerm(shipment.term);
  const term = resolved ? termByCode.get(resolved.term)! : null;

  const setShipment = (patch: Partial<Shipment>) => setState({ ...state, shipment: { ...shipment, ...patch } });

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>{t('appTitle')}</h1>
          <p className="sub">{t('appSubtitle')}</p>
        </div>
        <div className="top-actions no-print">
          <a className="button" href={otherLangHref} hrefLang={lang === 'zh' ? 'en' : 'zh-CN'}>
            {t('langSwitch')}
          </a>
          <button onClick={() => setState(demoState())}>{t('loadDemo')}</button>
          <button onClick={() => setState(clearAmounts(state))}>{t('clearAmounts')}</button>
          <button className="primary" onClick={() => window.print()}>
            {t('exportPdf')}
          </button>
        </div>
      </header>

      <div className="layout">
        <aside className="panel inputs">
          <SidePicker side={state.side} setSide={(side) => setState({ ...state, side })} />
          <ShipmentForm shipment={shipment} setShipment={setShipment} lines={state.lines} />
        </aside>

        <main>
          {term && (
            <section className="panel summary">
              <h2>
                {term.code} <span className="muted">· {tx(term.name)}</span>
              </h2>
              <dl>
                <dt>{t('riskPoint')}</dt>
                <dd>{tx(term.riskPoint)}</dd>
                <dt>{t('costPoint')}</dt>
                <dd>{tx(term.costPoint)}</dd>
                <dt className="print-only">{t('namedPlace')}</dt>
                <dd className="print-only">
                  {shipment.namedPlace} · {tx(enumLabels[shipment.mode])} · {tx(enumLabels[shipment.cargoType])}
                </dd>
                {visibleQuestions(shipment, effectiveAnswers(shipment)).map((q) => {
                  const v = effectiveAnswers(shipment)[q.field];
                  const shown =
                    v === undefined ? t('unanswered') : typeof v === 'boolean' ? t(v ? 'yes' : 'no') : tx(q.optionLabelsByMode?.[shipment.mode]?.[String(v)] ?? q.optionLabels?.[String(v)]);
                  return (
                    <div key={q.field} className="print-only print-row">
                      <dt>{tx(labelFor(q, shipment.mode))}</dt>
                      <dd>{shown}</dd>
                    </div>
                  );
                })}
                <dt>{t('insurance')}</dt>
                <dd>
                  <InsuranceText termCode={term.code} risk={risk} />
                </dd>
              </dl>
            </section>
          )}

          <Messages result={result} />

          {term && <Diagram shipment={shipment} alloc={alloc} />}

          <CostTable state={state} setState={setState} alloc={alloc} result={result} />

          <Inquiry shipment={shipment} side={state.side} />

          <Compare state={state} />

          <footer className="disclaimer">
            <p>
              {t('ruleVersion')} {rules.version} · {t('generatedAt')} {new Date().toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-NZ')}
            </p>
            <p>{tx(rules.disclaimer)}</p>
          </footer>
        </main>
      </div>
    </div>
  );
}

/* ---------- Inputs ---------- */

function SidePicker({ side, setSide }: { side: AppState['side']; setSide: (s: AppState['side']) => void }) {
  const { t } = useT();
  return (
    <div className="side-picker no-print">
      <div className="side-label">{t('side')}</div>
      <div className="segmented" role="radiogroup" aria-label={t('side')}>
        {(['SELLER', 'BUYER'] as const).map((x) => (
          <button key={x} role="radio" aria-checked={side === x} className={side === x ? `on ${x}` : ''} onClick={() => setSide(x)}>
            {t(x)}
          </button>
        ))}
      </div>
      <p className="hint">{t('sideHint')}</p>
    </div>
  );
}

function ShipmentForm({
  shipment,
  setShipment,
  lines,
}: {
  shipment: Shipment;
  setShipment: (p: Partial<Shipment>) => void;
  lines: AppState['lines'];
}) {
  const { t, tx } = useT();
  const answers = effectiveAnswers(shipment);
  const questions = visibleQuestions(shipment, answers);
  const setAnswer = (field: string, v: string | boolean | undefined) =>
    setShipment({ answers: { ...shipment.answers, [field]: v } });
  const foreign = [...new Set(Object.values(lines).filter((l) => l.amount.trim()).map((l) => l.currency))].filter(
    (c) => c !== shipment.settlementCurrency,
  );

  return (
    <>
      <h2>{t('shipment')}</h2>
      <label>
        {t('term')}
        <select value={shipment.term} onChange={(e) => setShipment({ term: e.target.value })}>
          {(['E', 'F', 'C', 'D'] as const).map((g) => (
            <optgroup key={g} label={`${g}`}>
              {rules.terms
                .filter((x) => x.group === g)
                .map((x) => (
                  <option key={x.code} value={x.code}>
                    {x.code} · {tx(x.name)}
                  </option>
                ))}
            </optgroup>
          ))}
          <optgroup label={t('legacyTerms')}>
            {Object.entries(rules.aliases).map(([from, to]) => (
              <option key={from} value={from}>
                {from} → {to}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <label>
        {t('namedPlace')}
        <input value={shipment.namedPlace} placeholder={t('namedPlaceHint')} onChange={(e) => setShipment({ namedPlace: e.target.value })} />
      </label>
      <div className="row2">
        <label>
          {t('mode')}
          <select value={shipment.mode} onChange={(e) => setShipment({ mode: e.target.value as Shipment['mode'] })}>
            {MODES.map((m) => (
              <option key={m} value={m}>
                {tx(enumLabels[m])}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('cargoType')}
          <select value={shipment.cargoType} onChange={(e) => setShipment({ cargoType: e.target.value as Shipment['cargoType'] })}>
            {(['CONTAINER', 'LCL', 'BREAKBULK', 'OTHER'] as const).map((m) => (
              <option key={m} value={m}>
                {tx(enumLabels[m])}
              </option>
            ))}
          </select>
        </label>
      </div>

      {questions.length > 0 && (
        <>
          <h3>{t('conditions')}</h3>
          <p className="hint">{t('conditionsHint')}</p>
          {questions.map((q) => (
            <div key={q.field} className="question">
              {q.type === 'boolean' ? (
                <label className="check">
                  <input type="checkbox" checked={answers[q.field] === true} onChange={(e) => setAnswer(q.field, e.target.checked)} />
                  <span>
                    {tx(labelFor(q, shipment.mode))} <span className="rule-id">{q.ruleId}</span>
                  </span>
                </label>
              ) : (
                <label>
                  <span>
                    {tx(labelFor(q, shipment.mode))} <span className="rule-id">{q.ruleId}</span>
                  </span>
                  <select
                    value={answers[q.field] === undefined ? '' : String(answers[q.field])}
                    className={answers[q.field] === undefined ? 'unanswered' : ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      setAnswer(q.field, q.type === 'tristate' ? (v === '' ? undefined : v === 'true') : v);
                    }}
                  >
                    {q.type === 'tristate' ? (
                      <>
                        <option value="">{t('unanswered')}</option>
                        <option value="true">{t('yes')}</option>
                        <option value="false">{t('no')}</option>
                      </>
                    ) : (
                      q.options!.map((o) => (
                        <option key={o} value={o}>
                          {tx(q.optionLabelsByMode?.[shipment.mode]?.[o] ?? q.optionLabels?.[o])}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              )}
            </div>
          ))}
        </>
      )}

      <h3>{t('currency')}</h3>
      <select value={shipment.settlementCurrency} onChange={(e) => setShipment({ settlementCurrency: e.target.value })}>
        {CURRENCIES.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
      {foreign.length > 0 && (
        <>
          <p className="hint">{t('fxRates')}</p>
          {foreign.map((c) => (
            <label key={c} className="fx">
              <span>1 {c} =</span>
              <input
                inputMode="decimal"
                value={shipment.fxRates?.[c] ?? ''}
                onChange={(e) => setShipment({ fxRates: { ...shipment.fxRates, [c]: e.target.value } })}
              />
              <span>{shipment.settlementCurrency}</span>
            </label>
          ))}
        </>
      )}
    </>
  );
}

/* ---------- Insurance ---------- */

function InsuranceText({ termCode, risk }: { termCode: string; risk: ReturnType<typeof riskProfile> }) {
  const { t, tx } = useT();
  const term = termByCode.get(termCode as never)!;
  if (term.insurance) return <>{t('insuranceRequired', { cover: tx(enumLabels[term.insurance.minCover]), pct: term.insurance.coverPct })}</>;
  const main = risk.stages.find((s) => s.code === 'main_carriage');
  return <>{t('insuranceNone', { who: t(main?.bearer ?? 'BUYER') })}</>;
}

/* ---------- Messages ---------- */

function messageText(id: string, params: Record<string, string> | undefined, tx: ReturnType<typeof useT>['tx']) {
  const w = rules.warnings.find((x) => x.id === id);
  if (w) return tx(w.message, params);
  const m = (rules.engineMessages as Record<string, { message: { zh: string; en: string } }>)[id];
  return m ? tx(m.message, params) : id;
}

function Messages({ result }: { result: Result }) {
  const { t, tx } = useT();
  if (!result.warnings.length) return null;
  const order = { ERROR: 0, WARN: 1, INFO: 2 };
  const ws = [...result.warnings].sort((a, b) => order[a.level] - order[b.level]);
  return (
    <section className="panel messages">
      <h2>{t('messages')}</h2>
      <ul>
        {ws.map((w, i) => (
          <li key={i} className={`msg ${w.level.toLowerCase()}`}>
            <span className="lvl">{w.level === 'ERROR' ? '✕' : w.level === 'WARN' ? '!' : 'i'}</span>
            {messageText(w.id, w.params, tx)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Diagram ---------- */

/** If a leg has more than one bearer, split it into blocks in order of appearance */
function Band({ payers, thin, faded }: { payers: Payer[]; thin?: boolean; faded?: boolean }) {
  const { t } = useT();
  const distinct = [...new Set(payers.filter((p) => p !== 'NONE'))];
  if (!distinct.length) return <div className={`band empty ${thin ? 'thin' : ''}`}>—</div>;
  return (
    <div className={`band-split ${thin ? 'thin' : ''} ${faded ? 'faded' : ''}`}>
      {distinct.map((p) => (
        <div key={p} className={`band ${p} ${thin ? 'thin' : ''}`}>
          {t(p)}
        </div>
      ))}
    </div>
  );
}

const riskByCode = new Map(rules.riskStages.map((r) => [r.code, r]));

function Diagram({ shipment, alloc }: { shipment: Shipment; alloc: Allocated[] }) {
  const { t, tx } = useT();
  const visible = alloc.filter((a) => a.basis.kind !== 'FAULT' && a.payer !== 'NONE');
  const risks = new Map(stageRisks(shipment).map((r) => [r.stage, r]));
  const ms = milestones(shipment);
  const mode = shipment.mode;

  return (
    <section className="panel">
      <h2>{t('diagram')}</h2>
      <div className="legend">
        <span className="chip SELLER">{t('SELLER')}</span>
        <span className="chip BUYER">{t('BUYER')}</span>
        <span className="chip PENDING">{t('PENDING')}</span>
        <span className="legend-line risk">{t('riskTransferMarker')}</span>
        <span className="legend-line cost">{t('costEndMarker')}</span>
      </div>
      <ol className="flow">
        {rules.stages.map((st, i) => {
          const charges = visible.filter((a) => a.stage === st.id);
          const sr = risks.get(st.id);
          const riskHere = ms.risk?.stage === st.id ? ms.risk : null;
          const costHere = ms.costEnd?.stage === st.id ? ms.costEnd : null;
          const cls = [
            'stage',
            riskHere?.position === 'START' ? 'risk-start' : '',
            costHere?.position === 'END' ? 'cost-end' : '',
          ].join(' ');
          return (
            <li key={st.id} className={cls}>
              <div className="stage-head">
                <span className="num">{i + 1}</span>
                {tx(labelFor(st, mode))}
              </div>
              <div className="markers">
                {riskHere && (
                  <span className="marker risk">
                    ◆{' '}
                    {riskHere.position === 'START'
                      ? t('riskAtStart')
                      : t('riskWithin', { at: tx(labelFor(riskByCode.get(riskHere.at)!, mode)) })}
                  </span>
                )}
                {costHere && (
                  <span className="marker cost">
                    ■{' '}
                    {costHere.position === 'END'
                      ? t('costAtEnd')
                      : t('costWithin', { at: tx(labelFor(chargeByCode.get(costHere.lastCharge)!, mode)) })}
                  </span>
                )}
              </div>
              <div className="band-label">{t('costRow')}</div>
              <Band payers={charges.map((c) => c.payer)} />
              <ul className="items">
                {charges.map((c) => (
                  <li key={c.code}>
                    <span className={`dot ${c.payer}`} />
                    {tx(labelFor(chargeByCode.get(c.code)!, mode))}
                  </li>
                ))}
              </ul>
              <div className="band-label">
                {t('riskRow')}
                {sr?.followsStage && <span className="follows"> · {t('riskFollows')}</span>}
              </div>
              <Band payers={sr?.bearers ?? []} thin faded={!!sr?.followsStage} />
            </li>
          );
        })}
      </ol>
      {!ms.risk && <p className="hint">{t('noRiskTransfer')}</p>}
      {ms.risk && ms.costEnd && !ms.samePoint && <p className="callout">{t('splitDifferent')}</p>}
    </section>
  );
}

/* ---------- Charges ---------- */

function PayerChip({ payer }: { payer: Payer }) {
  const { t } = useT();
  return <span className={`chip ${payer}`}>{t(payer)}</span>;
}

function basisText(a: Allocated, t: ReturnType<typeof useT>['t']) {
  const ids = [...new Set(a.basis.ruleIds)].join(', ');
  return t(`basis${a.basis.kind}` as never, { ids });
}

function CostTable({
  state,
  setState,
  alloc,
  result,
}: {
  state: AppState;
  setState: (s: AppState) => void;
  alloc: Allocated[];
  result: Result;
}) {
  const { t, tx, lang } = useT();
  const mode = state.shipment.mode;
  const resolved = resolveTerm(state.shipment.term);
  const term = resolved ? termByCode.get(resolved.term) : undefined;
  const allocMap = new Map(alloc.map((a) => [a.code, a]));
  const resultMap = new Map(result.lines.map((l) => [l.code, l]));
  const setLine = (code: string, patch: Partial<AppState['lines'][string]>) =>
    setState({ ...state, lines: { ...state.lines, [code]: { ...state.lines[code], ...patch } } });
  const missing = missingCharges(state.shipment, toChargeLines(state.lines), state.side);

  const [c, setC] = useState('');
  const [rate, setRate] = useState('0.3');

  return (
    <section className="panel">
      <h2>{t('costs')}</h2>
      <div className="table-wrap">
        <table className="costs">
          <thead>
            <tr>
              <th>{t('charge')}</th>
              <th className="num">{t('amount')}</th>
              <th>{t('payer')}</th>
              <th className="no-print">{t('override')}</th>
              <th>{t('basis')}</th>
            </tr>
          </thead>
          {rules.stages.map((st) => {
            const rows = rules.charges.filter((ch) => ch.stage === st.id);
            return (
              <tbody key={st.id}>
                <tr className="stage-row">
                  <td colSpan={5}>{tx(labelFor(st, mode))}</td>
                </tr>
                {rows.map((ch) => {
                  const line = state.lines[ch.code];
                  const r = resultMap.get(ch.code);
                  const a = r ?? allocMap.get(ch.code);
                  const empty = !line.amount.trim();
                  return (
                    <tr key={ch.code} className={empty ? 'empty-line' : ''}>
                      <td>{tx(labelFor(ch, mode))}</td>
                      <td className="num">
                        <span className="amount-input">
                          <input
                            inputMode="decimal"
                            value={line.amount}
                            onChange={(e) => setLine(ch.code, { amount: e.target.value })}
                            aria-label={tx(labelFor(ch, mode))}
                          />
                          <select value={line.currency} onChange={(e) => setLine(ch.code, { currency: e.target.value })}>
                            {CURRENCIES.map((cur) => (
                              <option key={cur}>{cur}</option>
                            ))}
                          </select>
                        </span>
                        <span className="print-only">
                          {line.amount} {line.currency}
                        </span>
                      </td>
                      <td>{a && <PayerChip payer={a.payer} />}</td>
                      <td className="no-print">
                        <select
                          value={line.payerOverride ?? ''}
                          onChange={(e) => setLine(ch.code, { payerOverride: (e.target.value || undefined) as never })}
                        >
                          <option value="">{t('auto')}</option>
                          <option value="SELLER">{t('SELLER')}</option>
                          <option value="BUYER">{t('BUYER')}</option>
                        </select>
                      </td>
                      <td className="basis">{a && basisText(a, t)}</td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      </div>

      {term?.insurance && (
        <div className="premium no-print">
          <strong>{t('premiumHelper')}</strong>
          <label>
            {t('premiumC')}
            <input inputMode="decimal" value={c} onChange={(e) => setC(e.target.value)} />
          </label>
          <label>
            {t('premiumRate')}
            <input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
          </label>
          <span className="formula">= C ÷ (1 − 1.1 × r) − C</span>
          <button
            onClick={() => {
              try {
                setLine('cargo_insurance', { amount: insurancePremium(c, String(Number(rate) / 100)), currency: state.shipment.settlementCurrency });
              } catch {
                /* ignore invalid */
              }
            }}
          >
            {t('premiumApply')}
          </button>
        </div>
      )}

      {missing.length > 0 && (
        <p className="callout no-print">
          {t('missingSide', { side: t(state.side) })}{t('colon')}{missing.map((m) => tx(labelFor(chargeByCode.get(m)!, mode))).join(t('listSep'))}
        </p>
      )}

      <h3>{t('totals')}</h3>
      {result.totals ? (
        <div className="totals">
          <div className={`total SELLER ${state.side === 'SELLER' ? 'ours' : ''}`}>
            <span>
              {t('SELLER')}
              {state.side === 'SELLER' && ` · ${t('ourSide')}`}
            </span>
            <strong>{fmtMoney(result.totals.seller, state.shipment.settlementCurrency)}</strong>
          </div>
          <div className={`total BUYER ${state.side === 'BUYER' ? 'ours' : ''}`}>
            <span>
              {t('BUYER')}
              {state.side === 'BUYER' && ` · ${t('ourSide')}`}
            </span>
            <strong>{fmtMoney(result.totals.buyer, state.shipment.settlementCurrency)}</strong>
          </div>
          <div className="total PENDING">
            <span>{t('PENDING')}</span>
            <strong>{fmtMoney(result.totals.pending, state.shipment.settlementCurrency)}</strong>
          </div>
          <div className="total ALL">
            <span>{t('total')}</span>
            <strong>{fmtMoney(result.totals.total, state.shipment.settlementCurrency)}</strong>
          </div>
        </div>
      ) : (
        <p className="callout error">{t('cannotCalc')}</p>
      )}
    </section>
  );
}

function fmtMoney(v: string, cur: string) {
  const n = Number(v);
  return `${cur} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/* ---------- Inquiry list ---------- */

const questionByRuleId = new Map(rules.questions.map((q) => [q.ruleId, q]));

function CopyButton({ text }: { text: string }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="no-print"
      onClick={() => {
        navigator.clipboard
          ?.writeText(text)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          })
          .catch(() => {});
      }}
    >
      {copied ? t('copied') : t('copy')}
    </button>
  );
}

/** Inquiry list: three groups by recipient, each copied on its own with its own opening line */
function Inquiry({ shipment, side }: { shipment: Shipment; side: AppState['side'] }) {
  const { t, tx, lang } = useT();
  const items = inquiryList(shipment, side);
  const mode = shipment.mode;
  const resolved = resolveTerm(shipment.term);
  const ctx = {
    term: resolved?.term ?? shipment.term,
    place: shipment.namedPlace,
    mode: tx(enumLabels[mode]),
  };
  const label = (code: string) => tx(labelFor(chargeByCode.get(code)!, mode));
  const groups = (['MUST', 'CHECK', 'PENDING'] as const)
    .map((reason) => ({ reason, items: items.filter((i) => i.reason === reason) }))
    .filter((g) => g.items.length > 0);

  const textFor = (reason: 'MUST' | 'CHECK' | 'PENDING', list: typeof items) => {
    const lines = list.map((i, n) => {
      let line = `${n + 1}. ${label(i.code)}`;
      if (reason === 'PENDING') {
        const qs = [...new Set(i.ruleIds)].map((id) => questionByRuleId.get(id)).filter(Boolean);
        if (qs.length) line += t('toConfirm', { questions: qs.map((q) => tx(labelFor(q!, mode))).join(t('questionSep')) });
      }
      return line;
    });
    const key = reason === 'MUST' ? `copyIntro${reason}${side}` : `copyIntro${reason}`;
    return [t('copyGreeting'), t(key as never, ctx), ...lines, t('copyThanks')].join('\n');
  };

  return (
    <section className="panel no-print">
      <h2>{t('inquiry')}</h2>
      <p className="hint">{t(side === 'SELLER' ? 'inquiryHintSELLER' : 'inquiryHintBUYER')}</p>
      {groups.length === 0 ? (
        <p>{t('inquiryEmpty')}</p>
      ) : (
        groups.map((g) => (
          <div key={g.reason} className="inq-group">
            <div className="inq-head">
              <span className={`chip inq-${g.reason}`}>{t(`inquiry${g.reason}`)}</span>
              <span className="inq-to">{t(g.reason === 'MUST' ? (`sendTo${side}` as never) : (`sendTo${g.reason}` as never))}</span>
              <CopyButton text={textFor(g.reason, g.items)} />
            </div>
            <ul className="inquiry">
              {g.items.map((i) => (
                <li key={i.code}>
                  {label(i.code)}
                  {i.ruleIds.length > 0 && <span className="rule-id">{[...new Set(i.ruleIds)].join(', ')}</span>}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}

/* ---------- Comparison ---------- */

function Compare({ state }: { state: AppState }) {
  const { t } = useT();
  const lines = toChargeLines(state.lines);
  const current = resolveTerm(state.shipment.term)?.term;
  const cur = state.shipment.settlementCurrency;
  const rows = TERM_CODES.map((code) => {
    const term = termByCode.get(code)!;
    if (!term.modes.includes(state.shipment.mode)) return { code, na: true as const };
    return { code, na: false as const, r: calculate({ ...state.shipment, term: code }, lines) };
  });

  return (
    <section className="panel compare">
      <h2>{t('compare')}</h2>
      <p className="hint">{t('compareHint')}</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t('term')}</th>
              <th className="num">{t('SELLER')}</th>
              <th className="num">{t('BUYER')}</th>
              <th className="num">{t('PENDING')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.code} className={row.code === current ? 'current' : ''}>
                <td>{row.code}</td>
                {row.na ? (
                  <td colSpan={3} className="muted">
                    {t('notApplicable')}
                  </td>
                ) : row.r.totals ? (
                  <>
                    <td className="num">{fmtMoney(row.r.totals.seller, cur)}</td>
                    <td className="num">{fmtMoney(row.r.totals.buyer, cur)}</td>
                    <td className={`num ${Number(row.r.totals.pending) > 0 ? 'has-pending' : ''}`}>{fmtMoney(row.r.totals.pending, cur)}</td>
                  </>
                ) : (
                  <td colSpan={3} className="muted">
                    —
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
