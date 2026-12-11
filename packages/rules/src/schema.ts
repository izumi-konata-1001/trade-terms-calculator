import { z } from 'zod';

export const TERM_CODES = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'] as const;
export const MODES = ['SEA', 'AIR', 'RAIL', 'ROAD', 'MULTIMODAL'] as const;

const I18n = z.object({ zh: z.string().min(1), en: z.string().min(1) });
export type I18nText = z.infer<typeof I18n>;

/** 规则表里每一格的值：固定的付费方，或一条条件判断（可嵌套） */
export type Party = 'SELLER' | 'BUYER' | 'NONE' | 'FAULT' | 'PENDING';
export type Allocation = Party | ConditionalAllocation;
export interface ConditionalAllocation {
  ruleId: string;
  field: string;
  cases: Record<string, Allocation>;
  /** 字段未回答或没有匹配的情况时使用 */
  default: Allocation;
}

const PartySchema = z.enum(['SELLER', 'BUYER', 'NONE', 'FAULT', 'PENDING']);
const AllocationSchema: z.ZodType<Allocation> = z.lazy(() =>
  z.union([
    PartySchema,
    z.object({
      ruleId: z.string().regex(/^[CR]\d{2}$/),
      field: z.string(),
      cases: z.record(AllocationSchema),
      default: AllocationSchema,
    }),
  ]),
);

const TermCode = z.enum(TERM_CODES);
/** 按运输方式换用的名称，如空运时把“起运港”换成“起运机场”；没有的方式沿用 label */
const LabelByMode = z.record(z.enum(MODES), I18n).optional();
const ByTerm = z.object(Object.fromEntries(TERM_CODES.map((c) => [c, AllocationSchema])) as Record<(typeof TERM_CODES)[number], typeof AllocationSchema>);

const Predicate = z.object({
  field: z.string(),
  in: z.array(z.union([z.string(), z.boolean()])).optional(),
  notIn: z.array(z.union([z.string(), z.boolean()])).optional(),
});

export const RulesSchema = z.object({
  $schemaVersion: z.literal(1),
  version: z.string().regex(/^\d{4}\.\d+$/),
  edition: z.string(),
  disclaimer: I18n,
  aliases: z.record(TermCode),
  stages: z.array(
    z.object({
      id: z.string(),
      label: I18n,
      labelByMode: LabelByMode,
      /** 手续类阶段（报关）没有单独的风险，沿用货物当时所在阶段的风险承担方 */
      riskFollows: z.string().optional(),
    }),
  ),
  terms: z.array(
    z.object({
      code: TermCode,
      group: z.enum(['E', 'F', 'C', 'D']),
      modes: z.array(z.enum(MODES)).min(1),
      name: I18n,
      riskPoint: I18n,
      costPoint: I18n,
      insurance: z.object({ minCover: z.enum(['ICC_A', 'ICC_B', 'ICC_C']), coverPct: z.number() }).nullable(),
    }),
  ).length(11),
  charges: z.array(z.object({ code: z.string(), stage: z.string(), label: I18n, labelByMode: LabelByMode, allocation: ByTerm })),
  riskStages: z.array(z.object({ code: z.string(), stage: z.string(), label: I18n, labelByMode: LabelByMode, allocation: ByTerm })),
  questions: z.array(
    z.object({
      field: z.string(),
      ruleId: z.string(),
      terms: z.array(TermCode),
      alsoWhen: z.object({ field: z.string(), in: z.array(z.string()), terms: z.array(TermCode) }).optional(),
      type: z.enum(['enum', 'tristate', 'boolean']),
      options: z.array(z.string()).optional(),
      default: z.union([z.string(), z.boolean()]).optional(),
      label: I18n,
      optionLabels: z.record(I18n).optional(),
      /** 回答“是”表示该费用已含在卖方运费里：询价清单里只需核对 */
      includedInFreight: z.boolean().optional(),
      labelByMode: LabelByMode,
      optionLabelsByMode: z.record(z.enum(MODES), z.record(I18n)).optional(),
    }),
  ),
  /** 询价清单：各方需要向对方国家代理询价的流程段 */
  farSide: z.object({ SELLER: z.array(z.string()), BUYER: z.array(z.string()) }),
  warnings: z.array(z.object({ id: z.string(), level: z.enum(['ERROR', 'WARN', 'INFO']), when: z.array(Predicate), message: I18n })),
  engineMessages: z.record(z.object({ level: z.enum(['ERROR', 'WARN', 'INFO']), message: I18n })),
});

export type Rules = z.infer<typeof RulesSchema>;
export type TermCode = (typeof TERM_CODES)[number];
export type Mode = (typeof MODES)[number];

/** 取某项在指定运输方式下的名称，没有专门名称时用默认名称 */
export function labelFor(item: { label: I18nText; labelByMode?: Partial<Record<Mode, I18nText>> }, mode: Mode): I18nText {
  return item.labelByMode?.[mode] ?? item.label;
}
