import raw from './incoterms-2020.json';
import { RulesSchema, type Rules } from './schema';

export * from './schema';

/** The rule table in use. It is validated on load, so a data-entry mistake fails immediately. */
export const rules: Rules = RulesSchema.parse(raw);
