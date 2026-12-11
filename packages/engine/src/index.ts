import Decimal from 'decimal.js';
import { rules as defaultRules, type Allocation, type Mode, type Rules, type TermCode } from '@ttc/rules';

export type Payer = 'SELLER' | 'BUYER' | 'PENDING' | 'NONE';
export type Level = 'ERROR' | 'WARN' | 'INFO';
export type CargoType = 'CONTAINER' | 'LCL' | 'BREAKBULK' | 'OTHER';
export type Answer = string | boolean | undefined;

export interface Shipment {
  /** 11 个术语之一，也接受旧术语 DDU、DAT */
  term: string;
  namedPlace: string;
  mode: Mode;
  cargoType: CargoType;
  /** 条件问题的回答，键为规则表 questions[].field；缺省表示未回答 */
  answers?: Record<string, Answer>;
  settlementCurrency: string;
  /** 1 单位外币 = 多少结算币种，十进制字符串 */
  fxRates?: Record<string, string>;
}

export interface ChargeLine {
  code: string;
  /** 十进制字符串，如 '2000.00'；空串视为 0 */
  amount: string;
  currency: string;
  /** 合同另有约定，或为“无义务 / 按责任”的费用指定付费方 */
  payerOverride?: 'SELLER' | 'BUYER';
}

export interface Basis {
  kind: 'OVERRIDE' | 'RULE' | 'CONDITION' | 'UNANSWERED' | 'NO_OBLIGATION' | 'FAULT';
  ruleIds: string[];
}

export interface Allocated {
  code: string;
  stage: string;
  payer: Payer;
  basis: Basis;
}

export interface Warning {
  id: string;
  level: Level;
  params?: Record<string, string>;
}

export interface ResultLine extends ChargeLine, Allocated {
  settledAmount: string;
}

export interface Totals {
  seller: string;
  buyer: string;
  pending: string;
  total: string;
}

export interface Result {
  ok: boolean;
  ruleVersion: string;
  term: TermCode | null;
  lines: ResultLine[];
  totals: Totals | null;
  warnings: Warning[];
}

const TERMS = new Set(['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP']);

/** 把旧术语映射到 2020 版。返回 null 表示无法识别。 */
export function resolveTerm(input: string, r: Rules = defaultRules): { term: TermCode; aliasFrom?: string } | null {
  const code = input.trim().toUpperCase();
  if (TERMS.has(code)) return { term: code as TermCode };
  const to = r.aliases[code];
  return to ? { term: to, aliasFrom: code } : null;
}

/** 合并用户回答和问题的默认值 */
export function effectiveAnswers(s: Shipment, r: Rules = defaultRules): Record<string, Answer> {
  const out: Record<string, Answer> = {};
  for (const q of r.questions) if (q.default !== undefined) out[q.field] = q.default;
  for (const [k, v] of Object.entries(s.answers ?? {})) if (v !== undefined && v !== '') out[k] = v;
  return out;
}

function evaluate(a: Allocation, answers: Record<string, Answer>, ruleIds: string[]): string {
  if (typeof a === 'string') return a;
  ruleIds.push(a.ruleId);
  const v = answers[a.field];
  const next = v === undefined ? a.default : (a.cases[String(v)] ?? a.default);
  return evaluate(next, answers, ruleIds);
}

/** 按规则表确定每一项费用由谁承担（与金额无关，用于图示和询价清单） */
export function allocate(s: Shipment, r: Rules = defaultRules): Allocated[] {
  const resolved = resolveTerm(s.term, r);
  if (!resolved) return [];
  const answers = effectiveAnswers(s, r);
  return r.charges.map((c) => {
    const ruleIds: string[] = [];
    const party = evaluate(c.allocation[resolved.term], answers, ruleIds);
    let payer: Payer;
    let kind: Basis['kind'];
    if (party === 'PENDING') [payer, kind] = ['PENDING', 'UNANSWERED'];
    else if (party === 'NONE') [payer, kind] = ['NONE', 'NO_OBLIGATION'];
    else if (party === 'FAULT') [payer, kind] = ['PENDING', 'FAULT'];
    else [payer, kind] = [party as Payer, ruleIds.length ? 'CONDITION' : 'RULE'];
    return { code: c.code, stage: c.stage, payer, basis: { kind, ruleIds } };
  });
}

export interface RiskStage {
  code: string;
  stage: string;
  bearer: 'SELLER' | 'BUYER';
  ruleIds: string[];
}

/** 每个运输阶段由谁承担货损风险；transferIndex 为第一个由买方承担的阶段 */
export function riskProfile(s: Shipment, r: Rules = defaultRules): { stages: RiskStage[]; transferIndex: number } {
  const resolved = resolveTerm(s.term, r);
  if (!resolved) return { stages: [], transferIndex: -1 };
  const answers = effectiveAnswers(s, r);
  const stages = r.riskStages.map((rs) => {
    const ruleIds: string[] = [];
    const party = evaluate(rs.allocation[resolved.term], answers, ruleIds);
    return { code: rs.code, stage: rs.stage, bearer: party === 'SELLER' ? 'SELLER' : 'BUYER', ruleIds } as RiskStage;
  });
  return { stages, transferIndex: stages.findIndex((x) => x.bearer === 'BUYER') };
}

function matches(when: Rules['warnings'][number]['when'], ctx: Record<string, Answer>): boolean {
  return when.every((p) => {
    const v = ctx[p.field] as string | boolean;
    if (p.in && !p.in.includes(v)) return false;
    if (p.notIn && p.notIn.includes(v)) return false;
    return true;
  });
}

/** 计算一票货：校验 → 换汇 → 逐项确定付费方 → 合计 → 提示 */
export function calculate(s: Shipment, lines: ChargeLine[], r: Rules = defaultRules): Result {
  const warnings: Warning[] = [];
  const resolved = resolveTerm(s.term, r);
  const base: Result = { ok: false, ruleVersion: r.version, term: resolved?.term ?? null, lines: [], totals: null, warnings };
  if (!resolved) {
    warnings.push({ id: 'UNKNOWN_TERM', level: 'ERROR', params: { term: s.term } });
    return base;
  }
  if (resolved.aliasFrom) warnings.push({ id: 'ALIAS', level: 'INFO', params: { from: resolved.aliasFrom, to: resolved.term } });

  // 1. 校验
  if (!s.namedPlace.trim()) warnings.push({ id: 'NO_NAMED_PLACE', level: 'ERROR' });
  const answers = effectiveAnswers(s, r);
  const ctx: Record<string, Answer> = { ...answers, term: resolved.term, mode: s.mode, cargoType: s.cargoType };
  for (const w of r.warnings) if (matches(w.when, ctx)) warnings.push({ id: w.id, level: w.level });

  // 2. 换汇：缺汇率时报错，不默认为 1
  const rate = (cur: string): Decimal | null => {
    if (cur === s.settlementCurrency) return new Decimal(1);
    const v = s.fxRates?.[cur];
    try {
      return v && new Decimal(v).gt(0) ? new Decimal(v) : null;
    } catch {
      return null;
    }
  };
  const missing = new Set<string>();
  for (const l of lines) if (parseAmount(l.amount) && !rate(l.currency)) missing.add(l.currency);
  for (const c of missing) warnings.push({ id: 'MISSING_FX', level: 'ERROR', params: { currency: c } });

  if (warnings.some((w) => w.level === 'ERROR')) return base;

  // 3. 付费方：合同另有约定 → 规则表明确规定 → 条件判断 → 待确认
  const alloc = new Map(allocate(s, r).map((a) => [a.code, a]));
  const flags = { insurance: false, fault: false, unanswered: false };
  const out: ResultLine[] = lines.map((l) => {
    const a = alloc.get(l.code);
    if (!a) throw new Error(`Unknown charge code: ${l.code}`);
    const settled = (parseAmount(l.amount) ?? new Decimal(0)).mul(rate(l.currency) ?? 1);
    let payer: Payer = a.payer;
    let basis: Basis = a.basis;
    if (l.payerOverride) {
      payer = l.payerOverride;
      basis = { kind: 'OVERRIDE', ruleIds: a.basis.ruleIds };
    } else if (!settled.isZero()) {
      if (a.payer === 'NONE') {
        payer = 'PENDING';
        flags.insurance = true;
      }
      if (a.basis.kind === 'FAULT') flags.fault = true;
      if (a.basis.kind === 'UNANSWERED') flags.unanswered = true;
    }
    return { ...l, ...a, payer, basis, settledAmount: settled.toFixed(2) };
  });
  if (flags.insurance) warnings.push({ id: 'INSURANCE_NO_OBLIGATION', level: 'WARN' });
  if (flags.fault) warnings.push({ id: 'FAULT_UNASSIGNED', level: 'WARN' });
  if (flags.unanswered) warnings.push({ id: 'PENDING_CONDITION', level: 'WARN' });

  // 4. 合计，并核对三项之和等于总额
  const sum = (ps: Payer[]) => out.filter((x) => ps.includes(x.payer)).reduce((acc, x) => acc.plus(x.settledAmount), new Decimal(0));
  const seller = sum(['SELLER']);
  const buyer = sum(['BUYER']);
  const pending = sum(['PENDING', 'NONE']);
  const total = out.reduce((acc, x) => acc.plus(x.settledAmount), new Decimal(0));
  if (!seller.plus(buyer).plus(pending).eq(total)) throw new Error('Totals do not reconcile');

  return {
    ...base,
    ok: true,
    lines: out,
    totals: { seller: seller.toFixed(2), buyer: buyer.toFixed(2), pending: pending.toFixed(2), total: total.toFixed(2) },
  };
}

/** 解析金额；空串返回 null，非法数字也返回 null */
export function parseAmount(s: string): Decimal | null {
  const t = s.replace(/,/g, '').trim();
  if (!t) return null;
  try {
    const d = new Decimal(t);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

export type Side = 'SELLER' | 'BUYER';

export interface InquiryItem {
  code: string;
  /** MUST = 须向对方国家代理询价；CHECK = 已含在运费里，向承运人核对即可；PENDING = 条件未回答 */
  reason: 'MUST' | 'CHECK' | 'PENDING';
  ruleIds: string[];
}

/**
 * 询价清单。side 为用户代表的一方：
 * 卖方要向目的国代理询价，买方要向起运国代理询价，只列由己方承担的费用；条件未回答的项双方都列出。
 */
export function inquiryList(s: Shipment, side: Side = 'SELLER', r: Rules = defaultRules): InquiryItem[] {
  const far = new Set(r.farSide[side]);
  const answers = effectiveAnswers(s, r);
  const inFreight = new Set(r.questions.filter((q) => q.includedInFreight && answers[q.field] === true).map((q) => q.ruleId));
  const items: InquiryItem[] = [];
  for (const a of allocate(s, r)) {
    if (a.basis.kind === 'UNANSWERED') items.push({ code: a.code, reason: 'PENDING', ruleIds: a.basis.ruleIds });
    else if (a.payer === side && far.has(a.stage))
      items.push({ code: a.code, reason: a.basis.ruleIds.some((id) => inFreight.has(id)) ? 'CHECK' : 'MUST', ruleIds: a.basis.ruleIds });
  }
  return items;
}

/** 由 side 承担但还没填金额的费用，用来提醒报价漏项（不含包装） */
export function missingCharges(s: Shipment, lines: ChargeLine[], side: Side = 'SELLER', r: Rules = defaultRules): string[] {
  const filled = new Set(lines.filter((l) => !(parseAmount(l.amount) ?? new Decimal(0)).isZero()).map((l) => l.code));
  return allocate(s, r)
    .filter((a) => a.payer === side && !filled.has(a.code) && a.code !== 'packaging')
    .map((a) => a.code);
}

/**
 * 保费反算。C 为含运费、不含保费的价格，rate 为保险费率（如 0.003），coverPct 为保额比例（110）。
 * 保额 = 合同价 × 110%，合同价本身含保费：保费 = C / (1 − 1.1r) − C
 */
export function insurancePremium(costAndFreight: string, rate: string, coverPct = 110): string {
  const C = parseAmount(costAndFreight) ?? new Decimal(0);
  const k = new Decimal(coverPct).div(100).mul(parseAmount(rate) ?? 0);
  if (k.gte(1)) throw new Error('Insurance rate too high');
  return C.div(new Decimal(1).minus(k)).minus(C).toFixed(2);
}

/* ---------- 图示用：每段的风险、风险转移点和卖方费用终点 ---------- */

export interface StageRisk {
  stage: string;
  bearers: Array<'SELLER' | 'BUYER'>;
  /** 手续类阶段没有自己的风险，沿用 followsStage 的承担方 */
  followsStage?: string;
}

export function stageRisks(s: Shipment, r: Rules = defaultRules): StageRisk[] {
  const { stages } = riskProfile(s, r);
  if (!stages.length) return [];
  const bearersOf = (id: string) => stages.filter((x) => x.stage === id).map((x) => x.bearer);
  return r.stages.map((st) => {
    if (!st.riskFollows) return { stage: st.id, bearers: [...new Set(bearersOf(st.id))] };
    const src = bearersOf(st.riskFollows);
    // 货物停在该阶段末尾时的承担方
    return { stage: st.id, bearers: src.length ? [src[src.length - 1]] : [], followsStage: st.riskFollows };
  });
}

export interface Milestones {
  /** 风险在哪一段转移：START = 这一段开始时，WITHIN = 这一段中途（at 为具体风险阶段） */
  risk: { stage: string; position: 'START' | 'WITHIN'; at: string } | null;
  /** 卖方费用付到哪一段：END = 这一段结束时，WITHIN = 这一段中途（lastCharge 为最后一项卖方费用） */
  costEnd: { stage: string; position: 'END' | 'WITHIN'; lastCharge: string } | null;
  /** 两个点是否在同一位置 */
  samePoint: boolean;
}

export function milestones(s: Shipment, r: Rules = defaultRules): Milestones {
  const order = r.stages.map((x) => x.id);
  const { stages, transferIndex } = riskProfile(s, r);
  let risk: Milestones['risk'] = null;
  let riskPos = Infinity;
  if (transferIndex >= 0) {
    const t = stages[transferIndex];
    const first = stages.findIndex((x) => x.stage === t.stage) === transferIndex;
    risk = { stage: t.stage, position: first ? 'START' : 'WITHIN', at: t.code };
    riskPos = order.indexOf(t.stage) + (first ? 0 : 0.5);
  }

  const visible = allocate(s, r).filter((a) => a.payer !== 'NONE' && a.basis.kind !== 'FAULT');
  const sellerIdx = visible.map((a, i) => (a.payer === 'SELLER' ? i : -1)).filter((i) => i >= 0);
  let costEnd: Milestones['costEnd'] = null;
  let costPos = -1;
  if (sellerIdx.length) {
    const last = visible[sellerIdx[sellerIdx.length - 1]];
    const buyerAfter = visible.some((a, i) => i > sellerIdx[sellerIdx.length - 1] && a.stage === last.stage && a.payer === 'BUYER');
    costEnd = { stage: last.stage, position: buyerAfter ? 'WITHIN' : 'END', lastCharge: last.code };
    costPos = order.indexOf(last.stage) + (buyerAfter ? 0.5 : 1);
  }
  return { risk, costEnd, samePoint: risk !== null && costPos === riskPos };
}
