import type { CargoType, ChargeLine, Shipment } from '@ttc/engine';
import { rules } from '@ttc/rules';

export const CURRENCIES = ['USD', 'EUR', 'CNY', 'NZD', 'AUD', 'GBP', 'JPY'] as const;

export interface LineInput {
  amount: string;
  currency: string;
  payerOverride?: 'SELLER' | 'BUYER';
}

export interface AppState {
  /** 用户代表的一方，决定询价清单和漏项提醒 */
  side: 'SELLER' | 'BUYER';
  shipment: Shipment;
  lines: Record<string, LineInput>;
}

const blankLines = (currency: string): Record<string, LineInput> =>
  Object.fromEntries(rules.charges.map((c) => [c.code, { amount: '', currency }]));

/** 示例数据：技术文档的测试基准，金额为虚构 */
export function demoState(): AppState {
  const lines = blankLines('USD');
  const demo: Record<string, string> = {
    pre_carriage: '300',
    export_clearance: '50',
    origin_thc: '150',
    main_freight: '2000',
    dest_thc: '280',
    on_carriage: '900',
    import_clearance: '120',
    final_unloading: '200',
  };
  for (const [k, v] of Object.entries(demo)) lines[k].amount = v;
  return {
    side: 'SELLER',
    shipment: {
      term: 'CIF',
      namedPlace: 'Auckland',
      mode: 'SEA' as Shipment['mode'],
      cargoType: 'CONTAINER' as CargoType,
      answers: {},
      settlementCurrency: 'USD',
      fxRates: {},
    },
    lines,
  };
}

export function clearAmounts(s: AppState): AppState {
  return { ...s, lines: blankLines(s.shipment.settlementCurrency) };
}

export function toChargeLines(lines: Record<string, LineInput>): ChargeLine[] {
  return Object.entries(lines).map(([code, l]) => ({ code, amount: l.amount, currency: l.currency, payerOverride: l.payerOverride }));
}

/** 当前术语下要显示的条件问题 */
export function visibleQuestions(s: Shipment, answers: Record<string, unknown>) {
  const term = s.term.toUpperCase();
  const resolved = (rules.aliases as Record<string, string>)[term] ?? term;
  return rules.questions.filter(
    (q) =>
      (q.terms as string[]).includes(resolved) ||
      (q.alsoWhen && (q.alsoWhen.terms as string[]).includes(resolved) && q.alsoWhen.in.includes(String(answers[q.alsoWhen.field]))),
  );
}

const KEY = 'ttc-state-v1';
export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      // 规则表新增费用时补上空行
      const base = blankLines(parsed.shipment.settlementCurrency);
      return { ...parsed, side: parsed.side ?? 'SELLER', lines: { ...base, ...parsed.lines } };
    }
  } catch {
    /* ignore */
  }
  return demoState();
}
export function saveState(s: AppState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
