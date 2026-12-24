import { describe, expect, it } from 'vitest';
import { rules, TERM_CODES } from '@ttc/rules';
import { calculate, inquiryList, insurancePremium, milestones, riskProfile, stageRisks, type ChargeLine, type Shipment } from '../src';

// Benchmark case from the tech doc: USD 4,000 in total, excluding duties and taxes
const lines: ChargeLine[] = [
  ['pre_carriage', '300'],
  ['export_clearance', '50'],
  ['origin_thc', '150'], // origin terminal handling (incl. loading on board)
  ['main_freight', '2000'],
  ['dest_thc', '280'],
  ['on_carriage', '900'],
  ['import_clearance', '120'],
  ['final_unloading', '200'],
].map(([code, amount]) => ({ code, amount, currency: 'USD' }));

const ship = (term: string, answers: Shipment['answers'] = {}): Shipment => ({
  term, namedPlace: 'Hamburg', mode: 'SEA', cargoType: 'OTHER', settlementCurrency: 'USD', answers,
});

describe('benchmark (tech doc)', () => {
  const cases: Array<[string, Shipment, [string, string, string]]> = [
    ['EXW', ship('EXW'), ['0.00', '4000.00', '0.00']],
    ['FCA, delivery at seller premises', ship('FCA', { originPlaceType: 'SELLER_PREMISES' }), ['50.00', '3950.00', '0.00']],
    ['FCA, delivery at the port area', ship('FCA', { originPlaceType: 'OTHER' }), ['350.00', '3650.00', '0.00']],
    ['FOB', ship('FOB'), ['500.00', '3500.00', '0.00']],
    ['CFR, freight excludes destination terminal charges', ship('CFR', { freightIncludesDestTerminal: false }), ['2500.00', '1500.00', '0.00']],
    ['CFR, inclusion not answered', ship('CFR'), ['2500.00', '1220.00', '280.00']],
    ['DAP', ship('DAP'), ['3680.00', '320.00', '0.00']],
    ['DPU', ship('DPU'), ['3880.00', '120.00', '0.00']],
    ['DDP', ship('DDP'), ['3800.00', '200.00', '0.00']],
  ];
  it.each(cases)('%s', (_name, s, [seller, buyer, pending]) => {
    const r = calculate(s, lines);
    expect(r.ok).toBe(true);
    expect(r.totals).toEqual({ seller, buyer, pending, total: '4000.00' });
  });
});

describe('rule details', () => {
  it('a contract override beats the rule table', () => {
    const r = calculate(ship('EXW'), [{ code: 'export_clearance', amount: '50', currency: 'USD', payerOverride: 'SELLER' }]);
    expect(r.totals!.seller).toBe('50.00');
    expect(r.lines[0].basis.kind).toBe('OVERRIDE');
  });

  it('premium entered under a term with no insurance duty -> pending with a message', () => {
    const r = calculate(ship('FOB'), [{ code: 'cargo_insurance', amount: '30', currency: 'USD' }]);
    expect(r.totals!.pending).toBe('30.00');
    expect(r.warnings.map((w) => w.id)).toContain('INSURANCE_NO_OBLIGATION');
  });

  it('demurrage with no party at fault chosen -> pending', () => {
    const r = calculate(ship('DAP'), [{ code: 'demurrage_storage', amount: '100', currency: 'USD' }]);
    expect(r.totals!.pending).toBe('100.00');
  });

  it('DDP with VAT excluded: VAT to buyer, duty stays with seller', () => {
    const l = [{ code: 'import_duty', amount: '100', currency: 'USD' }, { code: 'import_vat', amount: '50', currency: 'USD' }];
    expect(calculate(ship('DDP'), l).totals).toMatchObject({ seller: '150.00', buyer: '0.00' });
    expect(calculate(ship('DDP', { ddpVatExcluded: true }), l).totals).toMatchObject({ seller: '100.00', buyer: '50.00' });
  });

  it('D terms with a port destination: delivery goes to the buyer', () => {
    const l = [{ code: 'on_carriage', amount: '900', currency: 'USD' }];
    expect(calculate(ship('DAP', { destinationType: 'PORT' }), l).totals!.buyer).toBe('900.00');
  });

  it('converts multiple currencies and errors on a missing rate', () => {
    const l = [{ code: 'main_freight', amount: '1000', currency: 'EUR' }];
    expect(calculate({ ...ship('CFR'), fxRates: { EUR: '1.1' } }, l).totals!.seller).toBe('1100.00');
    const r = calculate(ship('CFR'), l);
    expect(r.ok).toBe(false);
    expect(r.warnings).toContainEqual({ id: 'MISSING_FX', level: 'ERROR', params: { currency: 'EUR' } });
  });

  it('does not calculate without a named place', () => {
    expect(calculate({ ...ship('FOB'), namedPlace: ' ' }, lines).ok).toBe(false);
  });

  it('FOB for air -> error; containers -> warning', () => {
    expect(calculate({ ...ship('FOB'), mode: 'AIR' }, lines).ok).toBe(false);
    const r = calculate({ ...ship('FOB'), cargoType: 'CONTAINER' }, lines);
    expect(r.ok).toBe(true);
    expect(r.warnings.map((w) => w.id)).toContain('G01');
  });

  it('maps DDU and DAT to DAP and DPU', () => {
    const r = calculate(ship('DDU'), lines);
    expect(r.term).toBe('DAP');
    expect(r.warnings).toContainEqual({ id: 'ALIAS', level: 'INFO', params: { from: 'DDU', to: 'DAP' } });
  });

  it('C02 China export practice: FOB and FCA origin local charges move to the shipper', () => {
    const l = [
      { code: 'origin_thc', amount: '150', currency: 'USD' },
      { code: 'origin_docs', amount: '60', currency: 'USD' },
    ];
    expect(calculate(ship('FCA'), l).totals).toMatchObject({ seller: '0.00', buyer: '210.00' });
    expect(calculate(ship('FCA', { originLocalCharges: 'CN_PRACTICE' }), l).totals).toMatchObject({ seller: '210.00', buyer: '0.00' });
    expect(calculate(ship('FOB'), l).totals).toMatchObject({ seller: '150.00', buyer: '60.00' });
    expect(calculate(ship('FOB', { originLocalCharges: 'CN_PRACTICE' }), l).totals).toMatchObject({ seller: '210.00', buyer: '0.00' });
  });

  it('C07 unloading at destination: buyer when not answered, seller when included', () => {
    const l = [{ code: 'final_unloading', amount: '200', currency: 'USD' }];
    expect(calculate(ship('DAP'), l).totals).toMatchObject({ buyer: '200.00', pending: '0.00' });
    expect(calculate(ship('DAP', { freightIncludesUnloading: true }), l).totals).toMatchObject({ seller: '200.00' });
  });

  it('risk transfer: FOB on board, CPT on handover to carrier, DPU after unloading', () => {
    const at = (t: string, a = {}) => {
      const p = riskProfile(ship(t, a));
      return p.stages[p.transferIndex]?.code ?? 'never';
    };
    expect(at('EXW')).toBe('origin_loading');
    expect(at('FOB')).toBe('main_carriage');
    expect(at('FAS')).toBe('vessel_loading');
    expect(at('CPT')).toBe('pre_carriage');
    expect(at('CPT', { originPlaceType: 'OTHER' })).toBe('origin_terminal');
    expect(at('DAP')).toBe('final_unloading');
    expect(at('DPU')).toBe('never');
  });

  it('seller view: DAP inquiry list has destination terminal and delivery, not duty', () => {
    const items = inquiryList(ship('DAP'));
    expect(items.map((i) => i.code)).toEqual(['vessel_discharge', 'dest_thc', 'on_carriage']);
    expect(items.every((i) => i.reason === 'MUST')).toBe(true);
  });

  it('seller view: CFR freight incl. destination charges -> check, unanswered -> pending', () => {
    const yes = inquiryList(ship('CFR', { freightIncludesDestTerminal: true, freightIncludesTransit: false }));
    expect(yes).toEqual([
      { code: 'vessel_discharge', reason: 'CHECK', ruleIds: ['C05'] },
      { code: 'dest_thc', reason: 'CHECK', ruleIds: ['C05'] },
    ]);
    expect(inquiryList(ship('CFR')).filter((i) => i.reason === 'PENDING').map((i) => i.code)).toEqual([
      'transit_clearance', 'vessel_discharge', 'dest_thc',
    ]);
  });

  it('buyer view: EXW needs origin quotes, FOB only the booking doc fee, DDP none', () => {
    expect(inquiryList(ship('EXW'), 'BUYER').map((i) => i.code)).toEqual([
      'origin_loading', 'pre_carriage', 'export_clearance', 'origin_thc', 'origin_docs', 'vessel_loading',
    ]);
    expect(inquiryList(ship('FOB'), 'BUYER').map((i) => i.code)).toEqual(['origin_docs']);
    expect(inquiryList(ship('DDP'), 'BUYER')).toEqual([]);
  });

  it('back-calculates the premium: C = 10000, rate 0.3%', () => {
    expect(insurancePremium('10000', '0.003')).toBe('33.11');
  });
});

describe('for any input: seller + buyer + pending = total', () => {
  let seed = 42;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
  it('2,000 random shipments', () => {
    for (let i = 0; i < 2000; i++) {
      const answers = Object.fromEntries(
        rules.questions.map((q) => [q.field, pick([undefined, ...(q.options ?? [true, false])])]),
      );
      const s: Shipment = { ...ship(pick(TERM_CODES), answers), fxRates: { EUR: '1.0873', CNY: '0.1381' } };
      const ls: ChargeLine[] = rules.charges
        .filter(() => rand() < 0.7)
        .map((c) => ({
          code: c.code,
          amount: (rand() * 5000).toFixed(pick([0, 2])),
          currency: pick(['USD', 'EUR', 'CNY']),
          payerOverride: rand() < 0.1 ? pick(['SELLER', 'BUYER'] as const) : undefined,
        }));
      const r = calculate(s, ls);
      expect(r.ok).toBe(true);
      const t = r.totals!;
      expect((+t.seller + +t.buyer + +t.pending).toFixed(2)).toBe((+t.total).toFixed(2));
    }
  });
});

describe('diagram: risk transfer point and seller cost end', () => {
  const m = (term: string, a: Shipment['answers'] = {}) => milestones(ship(term, a));
  it('CIF: risk transfers at the start of main carriage, cost runs to its end, points differ', () => {
    expect(m('CIF', { freightIncludesTransit: true }).risk).toMatchObject({ stage: 'main_carriage', position: 'START' });
    expect(m('CIF', { freightIncludesTransit: true }).costEnd).toMatchObject({ stage: 'main_carriage', position: 'END' });
    expect(m('CIF').samePoint).toBe(false);
  });
  it('FOB: risk and cost meet on board', () => {
    const x = m('FOB');
    expect(x.risk).toMatchObject({ stage: 'main_carriage', position: 'START' });
    expect(x.costEnd).toMatchObject({ stage: 'origin_port', position: 'END' });
    expect(x.samePoint).toBe(true);
  });
  it('EXW and DAP: transfer happens part-way through a leg', () => {
    expect(m('EXW').risk).toMatchObject({ stage: 'factory', position: 'WITHIN', at: 'origin_loading' });
    expect(m('EXW').costEnd).toMatchObject({ stage: 'factory', position: 'WITHIN', lastCharge: 'packaging' });
    expect(m('DAP').risk).toMatchObject({ stage: 'delivery', position: 'WITHIN', at: 'final_unloading' });
    expect(m('DAP').samePoint).toBe(true);
  });
  it('DPU: risk never transfers', () => {
    expect(m('DPU').risk).toBeNull();
  });
  it('both customs legs follow the risk of the stage the goods are in', () => {
    const r = stageRisks(ship('CIF'));
    expect(r.find((x) => x.stage === 'export_clearance')).toEqual({ stage: 'export_clearance', bearers: ['SELLER'], followsStage: 'pre_carriage' });
    expect(r.find((x) => x.stage === 'import_clearance')).toEqual({ stage: 'import_clearance', bearers: ['BUYER'], followsStage: 'dest_port' });
    expect(stageRisks(ship('DDP')).find((x) => x.stage === 'import_clearance')!.bearers).toEqual(['SELLER']);
  });
});
