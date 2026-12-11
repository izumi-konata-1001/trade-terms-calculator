import raw from './incoterms-2020.json';
import { RulesSchema, type Rules } from './schema';

export * from './schema';

/** 当前使用的规则表。加载时校验格式，规则录错会立刻报错。 */
export const rules: Rules = RulesSchema.parse(raw);
