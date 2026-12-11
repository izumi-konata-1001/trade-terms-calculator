import { createContext, useContext } from 'react';
import type { I18nText } from '@ttc/rules';

export type Lang = 'zh' | 'en';

const dict = {
  appTitle: { zh: '贸易术语费用计算器', en: 'Trade Terms Cost Calculator' },
  appSubtitle: { zh: '基于 Incoterms® 2020 · 每段费用谁付、风险在哪里转移', en: 'Based on Incoterms® 2020 · who pays each leg and where risk transfers' },
  ruleVersion: { zh: '规则版本', en: 'Rule version' },
  exportPdf: { zh: '导出 PDF', en: 'Export PDF' },
  loadDemo: { zh: '载入示例', en: 'Load example' },
  clearAmounts: { zh: '清空金额', en: 'Clear amounts' },
  shipment: { zh: '这票货', en: 'Shipment' },
  term: { zh: '贸易术语', en: 'Trade term' },
  legacyTerms: { zh: '2010 旧术语', en: 'Legacy (2010)' },
  namedPlace: { zh: '指定地点', en: 'Named place' },
  namedPlaceHint: { zh: '如：Shanghai Port、Hamburg 仓库', en: 'e.g. Shanghai Port, Hamburg warehouse' },
  mode: { zh: '运输方式', en: 'Transport mode' },
  cargoType: { zh: '货物类型', en: 'Cargo type' },
  conditions: { zh: '条件问题', en: 'Conditions' },
  conditionsHint: { zh: '未回答的条件会让相关费用进入“待确认”。', en: 'Unanswered conditions put the related charges into "Pending".' },
  unanswered: { zh: '未回答', en: 'Not answered' },
  yes: { zh: '是', en: 'Yes' },
  no: { zh: '否', en: 'No' },
  currency: { zh: '结算币种', en: 'Settlement currency' },
  fxRates: { zh: '汇率（1 单位外币 = ? 结算币种）', en: 'FX (1 unit = ? settlement currency)' },
  riskPoint: { zh: '风险转移', en: 'Risk transfers' },
  costPoint: { zh: '卖方费用承担到', en: 'Seller pays up to' },
  insurance: { zh: '保险', en: 'Insurance' },
  insuranceRequired: { zh: '卖方须投保，最低 {cover}，保额 ≥ 合同价 {pct}%', en: 'Seller must insure: minimum {cover}, cover ≥ {pct}% of contract price' },
  insuranceNone: { zh: '双方都没有投保义务。途中风险在{who}，建议由{who}投保。', en: 'No obligation to insure. Transit risk lies with the {who}, who should normally insure.' },
  diagram: { zh: '责任图示', en: 'Responsibility diagram' },
  costRow: { zh: '费用', en: 'Cost' },
  riskRow: { zh: '风险', en: 'Risk' },
  riskTransferMarker: { zh: '风险转移', en: 'Risk transfer' },
  costEndMarker: { zh: '卖方费用终点', en: 'Seller cost ends' },
  riskAtStart: { zh: '风险转移：本段开始时', en: 'Risk transfers: at the start of this leg' },
  riskWithin: { zh: '风险转移：{at}起', en: 'Risk transfers: from {at}' },
  costAtEnd: { zh: '卖方费用付到本段结束', en: 'Seller pays to the end of this leg' },
  costWithin: { zh: '卖方费用止于：{at}', en: 'Seller pays up to: {at}' },
  riskFollows: { zh: '随货物所在阶段', en: 'follows where the goods are' },
  splitDifferent: { zh: '注意：红线（风险转移）和蓝线（卖方费用终点）不在同一处。两条线之间，卖方还在付钱，但货物风险已经在买方。', en: 'Note: the red line (risk transfer) and the blue line (seller cost end) are in different places. Between them the seller still pays, but the buyer already bears the risk.' },
  noRiskTransfer: { zh: '整个运输过程风险都在卖方', en: 'Seller bears risk for the whole journey' },
  SELLER: { zh: '卖方', en: 'Seller' },
  BUYER: { zh: '买方', en: 'Buyer' },
  PENDING: { zh: '待确认', en: 'Pending' },
  NONE: { zh: '无义务', en: 'No obligation' },
  costs: { zh: '费用明细', en: 'Charges' },
  charge: { zh: '费用', en: 'Charge' },
  amount: { zh: '金额', en: 'Amount' },
  payer: { zh: '承担方', en: 'Paid by' },
  basis: { zh: '依据', en: 'Basis' },
  override: { zh: '合同约定', en: 'Contract' },
  auto: { zh: '按规则', en: 'Per rules' },
  basisRULE: { zh: '规则', en: 'Rule' },
  basisCONDITION: { zh: '条件 {ids}', en: 'Condition {ids}' },
  basisUNANSWERED: { zh: '条件 {ids} 未回答', en: '{ids} not answered' },
  basisNO_OBLIGATION: { zh: '双方无义务', en: 'No obligation' },
  basisFAULT: { zh: '谁造成谁付，请指定', en: 'Party at fault — choose' },
  basisOVERRIDE: { zh: '合同另有约定', en: 'Agreed in contract' },
  totals: { zh: '成本汇总', en: 'Totals' },
  total: { zh: '总额', en: 'Total' },
  missingSide: { zh: '可能漏项：以下费用由{side}承担，但还没有填金额', en: 'Possibly missing: charges paid by the {side} with no amount' },
  premiumHelper: { zh: '保费估算', en: 'Premium estimate' },
  premiumC: { zh: '货值 + 运费（不含保费）', en: 'Cost + freight (excl. premium)' },
  premiumRate: { zh: '费率 %', en: 'Rate %' },
  premiumApply: { zh: '填入保费', en: 'Use as premium' },
  compare: { zh: '11 个术语对比', en: 'Compare all 11 terms' },
  compareHint: { zh: '同一份费用清单在每个术语下的划分。', en: 'The same charges split under each term.' },
  notApplicable: { zh: '不适用', en: 'N/A' },
  inquiry: { zh: '海外代理询价清单', en: 'Overseas agent inquiry list' },
  inquiryHintSELLER: { zh: '你代表卖方：目的国由卖方承担的费用，需要先向目的地代理询价才能报价。', en: 'You act for the seller: destination charges on the seller\'s account must be quoted by the destination agent first.' },
  inquiryHintBUYER: { zh: '你代表买方：起运国由买方承担的费用，需要先向起运地代理询价才能报价。', en: 'You act for the buyer: origin charges on the buyer\'s account must be quoted by the origin agent first.' },
  inquiryLegend: { zh: '必问 = 向代理询价；核对 = 已含在运费里，向承运人确认即可；待确认 = 条件未回答，先和客户或承运人核实。', en: 'Must quote = ask the agent; Check = included in freight, confirm with the carrier; To confirm = condition unanswered.' },
  inquiryMUST: { zh: '必问', en: 'Must quote' },
  inquiryCHECK: { zh: '核对', en: 'Check' },
  inquiryPENDING: { zh: '待确认', en: 'To confirm' },
  side: { zh: '我代表', en: 'I act for' },
  sideHint: { zh: '决定询价清单和漏项提醒从哪一方的角度生成。', en: 'Sets whose view the inquiry list and missing-charge hints use.' },
  ourSide: { zh: '我方', en: 'Us' },
  copy: { zh: '复制', en: 'Copy' },
  copied: { zh: '已复制', en: 'Copied' },
  inquiryEmpty: { zh: '这个术语下，你方没有需要向海外代理询价的费用。', en: 'Under this term your side has no charges to get quoted overseas.' },
  inquiryHeader: { zh: '请报以下费用（{term} {place}）：', en: 'Please quote the following ({term} {place}):' },
  messages: { zh: '提示', en: 'Notes' },
  generatedAt: { zh: '生成时间', en: 'Generated' },
  cannotCalc: { zh: '请先处理上面的错误。', en: 'Please fix the errors above.' },
  langSwitch: { zh: 'English', en: '中文' },
} satisfies Record<string, I18nText>;

export type Key = keyof typeof dict;

export const enumLabels: Record<string, I18nText> = {
  SEA: { zh: '海运', en: 'Sea' },
  AIR: { zh: '空运', en: 'Air' },
  RAIL: { zh: '铁路', en: 'Rail' },
  ROAD: { zh: '公路', en: 'Road' },
  MULTIMODAL: { zh: '多式联运', en: 'Multimodal' },
  CONTAINER: { zh: '整柜', en: 'FCL container' },
  LCL: { zh: '拼箱', en: 'LCL' },
  BREAKBULK: { zh: '散杂货 / 大件', en: 'Breakbulk / project cargo' },
  OTHER: { zh: '其他（空运件、卡车等）', en: 'Other (air, truck…)' },
  ICC_A: { zh: '协会货物条款 (A)', en: 'Institute Cargo Clauses (A)' },
  ICC_B: { zh: '协会货物条款 (B)', en: 'Institute Cargo Clauses (B)' },
  ICC_C: { zh: '协会货物条款 (C)', en: 'Institute Cargo Clauses (C)' },
};

export const LangContext = createContext<Lang>('zh');

export function useT() {
  const lang = useContext(LangContext);
  const fmt = (s: string, params?: Record<string, string | number>) =>
    params ? s.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? '')) : s;
  const t = (key: Key, params?: Record<string, string | number>) => fmt(dict[key][lang], params);
  const tx = (text: I18nText | undefined, params?: Record<string, string | number>) => (text ? fmt(text[lang], params) : '');
  return { t, tx, lang };
}
