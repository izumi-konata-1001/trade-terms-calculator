import { describe, expect, it } from 'vitest';
import { rules, TERM_CODES } from '@ttc/rules';
import { calculate, inquiryList, insurancePremium, milestones, riskProfile, stageRisks, type ChargeLine, type Shipment } from '../src';

// 技术文档的测试基准：总额 4,000 美元，不含关税与税金
const lines: ChargeLine[] = [
  ['pre_carriage', '300'],
  ['export_clearance', '50'],
  ['origin_thc', '150'], // 起运港码头费（含装船）
  ['main_freight', '2000'],
  ['dest_thc', '280'],
  ['on_carriage', '900'],
  ['import_clearance', '120'],
  ['final_unloading', '200'],
].map(([code, amount]) => ({ code, amount, currency: 'USD' }));

const ship = (term: string, answers: Shipment['answers'] = {}): Shipment => ({
  term, namedPlace: 'Hamburg', mode: 'SEA', cargoType: 'OTHER', settlementCurrency: 'USD', answers,
});

describe('测试基准（技术文档）', () => {
  const cases: Array<[string, Shipment, [string, string, string]]> = [
    ['EXW', ship('EXW'), ['0.00', '4000.00', '0.00']],
    ['FCA，交货地为卖方工厂', ship('FCA', { originPlaceType: 'SELLER_PREMISES' }), ['50.00', '3950.00', '0.00']],
    ['FCA，交货地为港区', ship('FCA', { originPlaceType: 'OTHER' }), ['350.00', '3650.00', '0.00']],
    ['FOB', ship('FOB'), ['500.00', '3500.00', '0.00']],
    ['CFR，海运费不含目的港费用', ship('CFR', { freightIncludesDestTerminal: false }), ['2500.00', '1500.00', '0.00']],
    ['CFR，未回答是否包含', ship('CFR'), ['2500.00', '1220.00', '280.00']],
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

describe('规则细节', () => {
  it('合同另有约定优先于规则表', () => {
    const r = calculate(ship('EXW'), [{ code: 'export_clearance', amount: '50', currency: 'USD', payerOverride: 'SELLER' }]);
    expect(r.totals!.seller).toBe('50.00');
    expect(r.lines[0].basis.kind).toBe('OVERRIDE');
  });

  it('无投保义务的术语填了保费 → 待确认并提示', () => {
    const r = calculate(ship('FOB'), [{ code: 'cargo_insurance', amount: '30', currency: 'USD' }]);
    expect(r.totals!.pending).toBe('30.00');
    expect(r.warnings.map((w) => w.id)).toContain('INSURANCE_NO_OBLIGATION');
  });

  it('滞港费未指定责任方 → 待确认', () => {
    const r = calculate(ship('DAP'), [{ code: 'demurrage_storage', amount: '100', currency: 'USD' }]);
    expect(r.totals!.pending).toBe('100.00');
  });

  it('DDP 写明不含 VAT 时，增值税归买方、关税仍归卖方', () => {
    const l = [{ code: 'import_duty', amount: '100', currency: 'USD' }, { code: 'import_vat', amount: '50', currency: 'USD' }];
    expect(calculate(ship('DDP'), l).totals).toMatchObject({ seller: '150.00', buyer: '0.00' });
    expect(calculate(ship('DDP', { ddpVatExcluded: true }), l).totals).toMatchObject({ seller: '100.00', buyer: '50.00' });
  });

  it('目的地为港口时，D 组的派送归买方', () => {
    const l = [{ code: 'on_carriage', amount: '900', currency: 'USD' }];
    expect(calculate(ship('DAP', { destinationType: 'PORT' }), l).totals!.buyer).toBe('900.00');
  });

  it('多币种按汇率换算，缺汇率时报错', () => {
    const l = [{ code: 'main_freight', amount: '1000', currency: 'EUR' }];
    expect(calculate({ ...ship('CFR'), fxRates: { EUR: '1.1' } }, l).totals!.seller).toBe('1100.00');
    const r = calculate(ship('CFR'), l);
    expect(r.ok).toBe(false);
    expect(r.warnings).toContainEqual({ id: 'MISSING_FX', level: 'ERROR', params: { currency: 'EUR' } });
  });

  it('没有指定地点时不计算', () => {
    expect(calculate({ ...ship('FOB'), namedPlace: ' ' }, lines).ok).toBe(false);
  });

  it('FOB 用于空运 → 错误；集装箱 → 警告', () => {
    expect(calculate({ ...ship('FOB'), mode: 'AIR' }, lines).ok).toBe(false);
    const r = calculate({ ...ship('FOB'), cargoType: 'CONTAINER' }, lines);
    expect(r.ok).toBe(true);
    expect(r.warnings.map((w) => w.id)).toContain('G01');
  });

  it('DDU、DAT 映射到 DAP、DPU', () => {
    const r = calculate(ship('DDU'), lines);
    expect(r.term).toBe('DAP');
    expect(r.warnings).toContainEqual({ id: 'ALIAS', level: 'INFO', params: { from: 'DDU', to: 'DAP' } });
  });

  it('风险转移点：FOB 在装船，CPT 在交承运人，DPU 在卸货后', () => {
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

  it('卖方视角：DAP 询价清单包含目的港费用和派送，不含关税', () => {
    const items = inquiryList(ship('DAP'));
    expect(items.map((i) => i.code)).toEqual(['vessel_discharge', 'dest_thc', 'on_carriage']);
    expect(items.every((i) => i.reason === 'MUST')).toBe(true);
  });

  it('卖方视角：CFR 运费已含目的港费用 → 核对，未回答 → 待确认', () => {
    const yes = inquiryList(ship('CFR', { freightIncludesDestTerminal: true, freightIncludesTransit: false }));
    expect(yes).toEqual([
      { code: 'vessel_discharge', reason: 'CHECK', ruleIds: ['C05'] },
      { code: 'dest_thc', reason: 'CHECK', ruleIds: ['C05'] },
    ]);
    expect(inquiryList(ship('CFR')).filter((i) => i.reason === 'PENDING').map((i) => i.code)).toEqual([
      'transit_clearance', 'vessel_discharge', 'dest_thc',
    ]);
  });

  it('买方视角：EXW 要向起运地代理询价，FOB 只剩订舱文件费，DDP 无需询价', () => {
    expect(inquiryList(ship('EXW'), 'BUYER').map((i) => i.code)).toEqual([
      'origin_loading', 'pre_carriage', 'export_clearance', 'origin_thc', 'origin_docs', 'vessel_loading',
    ]);
    expect(inquiryList(ship('FOB'), 'BUYER').map((i) => i.code)).toEqual(['origin_docs']);
    expect(inquiryList(ship('DDP'), 'BUYER')).toEqual([]);
  });

  it('保费反算：C = 10000，费率 0.3%', () => {
    expect(insurancePremium('10000', '0.003')).toBe('33.11');
  });
});

describe('任何输入下：卖方 + 买方 + 待确认 = 总额', () => {
  let seed = 42;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
  it('随机 2,000 票', () => {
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

describe('图示：风险转移点与卖方费用终点', () => {
  const m = (term: string, a: Shipment['answers'] = {}) => milestones(ship(term, a));
  it('CIF：风险在主运输开始时转移，费用付到主运输结束，两点分开', () => {
    expect(m('CIF', { freightIncludesTransit: true }).risk).toMatchObject({ stage: 'main_carriage', position: 'START' });
    expect(m('CIF', { freightIncludesTransit: true }).costEnd).toMatchObject({ stage: 'main_carriage', position: 'END' });
    expect(m('CIF').samePoint).toBe(false);
  });
  it('FOB：装上船时，风险和费用在同一点', () => {
    const x = m('FOB');
    expect(x.risk).toMatchObject({ stage: 'main_carriage', position: 'START' });
    expect(x.costEnd).toMatchObject({ stage: 'origin_port', position: 'END' });
    expect(x.samePoint).toBe(true);
  });
  it('EXW、DAP：转移发生在段中', () => {
    expect(m('EXW').risk).toMatchObject({ stage: 'factory', position: 'WITHIN', at: 'origin_loading' });
    expect(m('EXW').costEnd).toMatchObject({ stage: 'factory', position: 'WITHIN', lastCharge: 'packaging' });
    expect(m('DAP').risk).toMatchObject({ stage: 'delivery', position: 'WITHIN', at: 'final_unloading' });
    expect(m('DAP').samePoint).toBe(true);
  });
  it('DPU：风险从不转移', () => {
    expect(m('DPU').risk).toBeNull();
  });
  it('报关两段的风险沿用货物所在阶段', () => {
    const r = stageRisks(ship('CIF'));
    expect(r.find((x) => x.stage === 'export_clearance')).toEqual({ stage: 'export_clearance', bearers: ['SELLER'], followsStage: 'pre_carriage' });
    expect(r.find((x) => x.stage === 'import_clearance')).toEqual({ stage: 'import_clearance', bearers: ['BUYER'], followsStage: 'dest_port' });
    expect(stageRisks(ship('DDP')).find((x) => x.stage === 'import_clearance')!.bearers).toEqual(['SELLER']);
  });
});
