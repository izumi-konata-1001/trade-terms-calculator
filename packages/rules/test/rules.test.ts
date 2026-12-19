import { describe, expect, it } from 'vitest';
import raw from '../src/incoterms-2020.json';
import { labelFor, RulesSchema, TERM_CODES, type Allocation } from '../src/schema';

const rules = RulesSchema.parse(raw);

function fieldsUsed(a: Allocation, out = new Set<string>()): Set<string> {
  if (typeof a === 'string') return out;
  out.add(a.field);
  Object.values(a.cases).forEach((c) => fieldsUsed(c, out));
  fieldsUsed(a.default, out);
  return out;
}

describe('rules 2020.1', () => {
  it('passes schema validation', () => {
    expect(rules.version).toBe('2020.1');
  });

  it('has rules for every term', () => {
    expect(rules.terms.map((t) => t.code)).toEqual([...TERM_CODES]);
  });

  it('attaches every charge and risk stage to a defined leg', () => {
    const ids = new Set(rules.stages.map((s) => s.id));
    for (const row of [...rules.charges, ...rules.riskStages]) expect(ids.has(row.stage), row.code).toBe(true);
  });

  it('names the followed stage for every leg without risk stages', () => {
    for (const st of rules.stages) {
      const own = rules.riskStages.some((r) => r.stage === st.id);
      if (own) expect(st.riskFollows, st.id).toBeUndefined();
      else expect(rules.riskStages.some((r) => r.stage === st.riskFollows), st.id).toBe(true);
    }
  });

  it('has a question for every field used in conditions', () => {
    const asked = new Set(rules.questions.map((q) => q.field));
    for (const row of [...rules.charges, ...rules.riskStages])
      for (const a of Object.values(row.allocation)) for (const f of fieldsUsed(a)) expect(asked.has(f), `${row.code}: ${f}`).toBe(true);
  });

  it('replaces port wording with airport wording for air', () => {
    const items = [...rules.stages, ...rules.charges, ...rules.riskStages];
    for (const x of items) {
      const air = labelFor(x, 'AIR');
      expect(air.zh, air.zh).not.toMatch(/港|船/);
      expect(air.en, air.en).not.toMatch(/\bport\b|vessel|\bship|on board|B\/L/i);
    }
  });

  it('gives an insurance obligation only to CIF and CIP', () => {
    const ins = rules.charges.find((c) => c.code === 'cargo_insurance')!;
    for (const t of TERM_CODES) expect(ins.allocation[t]).toBe(t === 'CIF' || t === 'CIP' ? 'SELLER' : 'NONE');
    expect(rules.terms.filter((t) => t.insurance).map((t) => t.code)).toEqual(['CIF', 'CIP']);
  });
});
