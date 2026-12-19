import { z } from 'zod';

export const TERM_CODES = ['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'] as const;
export const MODES = ['SEA', 'AIR', 'RAIL', 'ROAD', 'MULTIMODAL'] as const;

const I18n = z.object({ zh: z.string().min(1), en: z.string().min(1) });
export type I18nText = z.infer<typeof I18n>;

/** Value of each cell in the rule table: a fixed payer, or a (possibly nested) condition */
export type Party = 'SELLER' | 'BUYER' | 'NONE' | 'FAULT' | 'PENDING';
export type Allocation = Party | ConditionalAllocation;
export interface ConditionalAllocation {
  ruleId: string;
  field: string;
  cases: Record<string, Allocation>;
  /** Used when the field is not answered or no case matches */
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
/** Per-mode label overrides, e.g. "port of loading" becomes "airport of departure" for air; other modes use label */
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
      /** Formality legs (customs) carry no risk of their own; they use the bearer of the stage the goods are in */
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
      /** A "yes" answer means the charge is included in the seller's freight, so the inquiry list only asks to check it */
      includedInFreight: z.boolean().optional(),
      labelByMode: LabelByMode,
      optionLabelsByMode: z.record(z.enum(MODES), z.record(I18n)).optional(),
    }),
  ),
  /** Inquiry list: the legs each side must get quoted by the agent in the other country */
  farSide: z.object({ SELLER: z.array(z.string()), BUYER: z.array(z.string()) }),
  warnings: z.array(z.object({ id: z.string(), level: z.enum(['ERROR', 'WARN', 'INFO']), when: z.array(Predicate), message: I18n })),
  engineMessages: z.record(z.object({ level: z.enum(['ERROR', 'WARN', 'INFO']), message: I18n })),
});

export type Rules = z.infer<typeof RulesSchema>;
export type TermCode = (typeof TERM_CODES)[number];
export type Mode = (typeof MODES)[number];

/** Label of an item for the given mode, falling back to the default label */
export function labelFor(item: { label: I18nText; labelByMode?: Partial<Record<Mode, I18nText>> }, mode: Mode): I18nText {
  return item.labelByMode?.[mode] ?? item.label;
}
