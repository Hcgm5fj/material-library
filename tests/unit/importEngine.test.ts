import { describe, expect, it } from 'vitest';
import { previewImport, resolveImportPlan, summarizeImportResults } from '../../src/lib/importEngine';
import { BUILTIN_CATEGORIES, type CategoryDef, type ImportDecisionMap } from '../../src/types';
import { makeMaterial, makeRaw, makeRow } from './fixtures';

const existing = [
  makeMaterial({ id: 1, code: 'R-0402-10K', name: '10kΩ 电阻', package: '0402', quantity: 100, resistance: '10kΩ' }),
  makeMaterial({
    id: 2,
    code: 'C-0603-100N',
    name: '100nF 电容',
    category: 'capacitor',
    package: '0603',
    quantity: 50,
    resistance: '',
    capacitance: '100nF',
    tolerance: '',
    power: '',
  }),
  makeMaterial({
    id: 3,
    code: 'O-TERM',
    name: '接线端子',
    category: 'other',
    package: '直插',
    quantity: 10,
    resistance: '',
    tolerance: '',
    power: '',
  }),
  makeMaterial({
    id: 4,
    code: 'U-ESP32',
    name: 'ESP32 模块',
    category: 'module',
    package: 'SMD-38',
    quantity: 5,
    resistance: '',
    tolerance: '',
    power: '',
    model: 'ESP32-WROOM-32E',
  }),
  makeMaterial({
    id: 5,
    code: 'R-0603-22R',
    name: '22Ω 电阻',
    package: '0603',
    quantity: 7,
    resistance: '22Ω',
  }),
  makeMaterial({
    id: 6,
    code: 'R-1206-47R',
    name: '47Ω 电阻',
    package: '1206',
    quantity: 6,
    resistance: '47Ω',
  }),
  makeMaterial({
    id: 7,
    code: 'R-0805-100R',
    name: '100Ω 电阻',
    package: '0805',
    quantity: 9,
    resistance: '100Ω',
  }),
];

function row(overrides: Record<string, string> = {}) {
  return makeRaw({ code: 'R-NEW', name: '新电阻', quantity: '10', package: '0402', resistance: '10kΩ', ...overrides });
}

describe('previewImport matching', () => {
  it('classifies new, same, spec-only, code-only and ambiguous conflicts', () => {
    const previews = previewImport(
      [
        makeRow(2, row({ code: 'R-UNSEEN', resistance: '1kΩ', package: '1206' })),
        makeRow(3, row({ code: 'R-0402-10K' })),
        makeRow(4, row({ code: 'C-NEW-100N', category: '电容', package: '0603', capacitance: '100nF', resistance: '' })),
        makeRow(5, row({ code: 'R-1206-47R', resistance: '56Ω', package: '0805' })),
        makeRow(6, row({ code: 'R-0805-100R', resistance: '22Ω', package: '0603' })),
      ],
      existing,
    );
    expect(previews.map((item) => item.conflictKind)).toEqual(['none', 'same', 'spec', 'code', 'both']);
    expect(previews[0]).toMatchObject({ options: ['create', 'skip'], defaultAction: 'create', valid: true });
    expect(previews[1]).toMatchObject({ options: ['merge', 'update', 'skip'], defaultAction: 'merge' });
    expect(previews[1].codeMatch?.id).toBe(1);
    expect(previews[1].specMatch?.id).toBe(1);
    expect(previews[2].specMatch).toMatchObject({ id: 2, code: 'C-0603-100N' });
    expect(previews[2].codeMatch).toBeUndefined();
    expect(previews[3]).toMatchObject({ options: ['update', 'skip'], defaultAction: 'update' });
    expect(previews[3].codeMatch?.id).toBe(6);
    expect(previews[3].specMatch).toBeUndefined();
    expect(previews[4]).toMatchObject({ options: ['merge', 'update', 'skip'], defaultAction: 'skip' });
    expect(previews[4].codeMatch?.id).toBe(7);
    expect(previews[4].specMatch?.id).toBe(5);
  });

  it('matches capacitors by capacitance, modules by model and other by name', () => {
    const previews = previewImport(
      [
        makeRow(2, row({ code: 'C-ALT', category: '电容', package: '0603', capacitance: '100nF', resistance: '' })),
        makeRow(3, row({ code: 'U-ALT', category: '模块', package: 'SMD-38', model: 'ESP32-WROOM-32E', resistance: '' })),
        makeRow(4, row({ code: 'O-ALT', category: '其他', package: '直插', name: '接线端子', resistance: '' })),
      ],
      existing,
    );
    expect(previews.map((item) => item.conflictKind)).toEqual(['spec', 'spec', 'spec']);
    expect(previews.map((item) => item.specMatch?.id)).toEqual([2, 4, 3]);
  });

  it('rejects missing required values, bad quantities and wrong-category extension columns', () => {
    const previews = previewImport(
      [
        makeRow(2, row({ code: '' })),
        makeRow(3, row({ code: 'R-BAD-QTY', quantity: '-2' })),
        makeRow(4, row({ code: 'C-BAD-EXT', category: '电容', resistance: '10kΩ', capacitance: '100nF' })),
        makeRow(5, row({ code: 'C-OK', category: '电容', resistance: '', capacitance: '1uF' })),
      ],
      existing,
    );
    expect(previews[0]).toMatchObject({ valid: false, conflictKind: 'invalid', options: ['skip'] });
    expect(previews[0].errors.join(' ')).toContain('物料编码');
    expect(previews[1].errors.join(' ')).toContain('数量');
    expect(previews[2].errors.join(' ')).toContain('阻值');
    expect(previews[3].valid).toBe(true);
  });

  it('turns duplicate codes and duplicate specs inside the CSV into errors on the later row', () => {
    const previews = previewImport(
      [
        makeRow(2, row({ code: 'R-A', resistance: '33Ω', package: '0805' })),
        makeRow(3, row({ code: 'r-a', resistance: '47Ω', package: '0805' })),
        makeRow(4, row({ code: 'R-B', resistance: '33Ω', package: '0805' })),
        makeRow(5, row({ code: 'R-C', resistance: '56Ω', package: '0805' })),
      ],
      existing,
    );
    expect(previews[0].valid).toBe(true);
    expect(previews[1].valid).toBe(false);
    expect(previews[1].errors.join(' ')).toContain('文件内物料编码重复');
    expect(previews[2].valid).toBe(false);
    expect(previews[2].errors.join(' ')).toContain('文件内同规格重复');
    expect(previews[3].valid).toBe(true);
  });

  it('keeps a valid row usable after an earlier invalid row with the same code', () => {
    const previews = previewImport(
      [
        makeRow(2, row({ code: 'R-X', name: '', resistance: '33Ω', package: '0805' })),
        makeRow(3, row({ code: 'R-X', resistance: '33Ω', package: '0805' })),
      ],
      existing,
    );
    expect(previews[0].valid).toBe(false);
    expect(previews[1].valid).toBe(true);
  });

  it('carries rowErrors from the CSV parser into the preview', () => {
    const source = makeRow(2, row({ code: 'R-EXTRA' }));
    source.rowErrors = ['本行列数多于表头'];
    const previews = previewImport([source], existing);
    expect(previews[0].valid).toBe(false);
    expect(previews[0].errors).toContain('本行列数多于表头');
  });
});

describe('resolveImportPlan', () => {
  const previews = previewImport(
    [
      makeRow(2, row({ code: 'R-NEW', resistance: '1kΩ', package: '1206' })),
      makeRow(3, row({ code: 'R-0402-10K' })),
      makeRow(4, row({ code: 'C-NEW-100N', category: '电容', package: '0603', capacitance: '100nF', resistance: '' })),
      makeRow(5, row({ code: 'R-1206-47R', resistance: '56Ω', package: '0805' })),
      makeRow(6, row({ code: 'R-0805-100R', resistance: '22Ω', package: '0603' })),
      makeRow(7, row({ code: '', name: '' })),
    ],
    existing,
  );

  it('uses the default actions and targets the correct existing ids', () => {
    const decisions: ImportDecisionMap = Object.fromEntries(previews.map((item) => [item.rowNumber, item.defaultAction]));
    const plans = resolveImportPlan(previews, decisions);
    expect(plans.map((plan) => plan.action)).toEqual(['create', 'merge', 'merge', 'update', 'skip', 'skip']);
    expect(plans[1]).toMatchObject({ targetId: 1, addQuantity: 10 });
    expect(plans[2]).toMatchObject({ targetId: 2, addQuantity: 10 });
    expect(plans[3]).toMatchObject({ targetId: 6 });
    expect(plans[4].error).toBeUndefined();
    expect(plans[5].error).toContain('物料编码');
  });

  it('honours per-row overrides, including both-conflict targets', () => {
    const decisions: ImportDecisionMap = { 2: 'skip', 3: 'update', 4: 'create', 5: 'update', 6: 'merge', 7: 'skip' };
    const plans = resolveImportPlan(previews, decisions);
    expect(plans.map((plan) => plan.action)).toEqual(['skip', 'update', 'create', 'update', 'merge', 'skip']);
    expect(plans[4]).toMatchObject({ targetId: 5, addQuantity: 10 });
    expect(plans[3]).toMatchObject({ targetId: 6 });
    expect(plans[5].error).toBeTruthy();
  });

  it('turns an unavailable action into a failed row instead of guessing', () => {
    const decisions: ImportDecisionMap = { 2: 'merge', 3: 'merge', 4: 'merge', 5: 'merge', 6: 'create', 7: 'skip' };
    const plans = resolveImportPlan(previews, decisions);
    expect(plans[0]).toMatchObject({ action: 'skip' });
    expect(plans[0].error).toContain('已失效');
    expect(plans[1].action).toBe('merge');
    expect(plans[2].action).toBe('merge');
    expect(plans[3]).toMatchObject({ action: 'skip' });
    expect(plans[3].error).toContain('已失效');
    expect(plans[4].error).toContain('已失效');
  });

  it('summarizes row statuses into import totals', () => {
    const decisions: ImportDecisionMap = { 2: 'create', 3: 'merge', 4: 'create', 5: 'update', 6: 'merge', 7: 'skip' };
    const plans = resolveImportPlan(previews, decisions);
    const messages: Record<number, { status: 'created' | 'merged' | 'updated' | 'skipped' | 'failed'; message: string }> = {
      2: { status: 'created', message: 'ok' },
      3: { status: 'merged', message: 'ok' },
      4: { status: 'created', message: 'ok' },
      5: { status: 'updated', message: 'ok' },
      6: { status: 'merged', message: 'ok' },
      7: { status: 'failed', message: 'bad row' },
    };
    const summary = summarizeImportResults(plans, messages);
    expect(summary).toMatchObject({ total: 6, created: 2, merged: 2, updated: 1, skipped: 0, failed: 1 });
    expect(summary.results[4]).toMatchObject({ rowNumber: 6, status: 'merged' });
    expect(summary.results[4].code).toBe('R-0805-100R');
  });

  it('previews a spec match even when only package case/whitespace differs', () => {
    const incoming = previewImport([makeRow(2, row({ code: 'R-LOWER', resistance: '10KΩ', package: ' 0402 ' }))], existing);
    expect(incoming[0].conflictKind).toBe('spec');
  });

  it('validates and labels custom categories supplied by the database', () => {
    const categories: CategoryDef[] = [
      ...BUILTIN_CATEGORIES,
      { key: 'c_diode', label: '二极管', builtin: false, sortOrder: 50 },
    ];
    const previews = previewImport(
      [
        makeRow(2, row({ code: 'D-1N4148', name: '1N4148 开关二极管', category: '二极管', package: 'SOD-123', resistance: '', quantity: '25' })),
        makeRow(3, row({ code: 'D-BAD', name: '错列二极管', category: 'c_diode', package: 'SOD-123', resistance: '10kΩ' })),
      ],
      existing,
      categories,
    );
    expect(previews[0]).toMatchObject({
      valid: true,
      conflictKind: 'none',
      categoryLabel: '二极管',
      specSummary: '无专属参数',
      defaultAction: 'create',
    });
    expect(previews[0].input?.category).toBe('c_diode');
    expect(previews[1].valid).toBe(false);
    expect(previews[1].errors.join(' ')).toContain('不属于二极管类别');
  });

  it('never merges quantities when the existing and incoming units differ', () => {
    const capacitorRow = (code: string) =>
      makeRow(2, row({ code, category: '电容', package: '0603', capacitance: '100nF', unit: '盘', quantity: '2', resistance: '' }));
    const newUnit = previewImport([capacitorRow('C-UNIT-NEW')], existing)[0];
    const sameCodeUnit = previewImport([capacitorRow('C-0603-100N')], existing)[0];

    expect(newUnit).toMatchObject({ conflictKind: 'unit', options: ['create', 'skip'], defaultAction: 'create' });
    expect(newUnit.specMatch).toBeUndefined();
    expect(newUnit.unitMismatchMatch).toMatchObject({ id: 2, unit: '个' });
    expect(sameCodeUnit).toMatchObject({ conflictKind: 'code', options: ['update', 'skip'], defaultAction: 'update' });
    expect(sameCodeUnit.specMatch).toBeUndefined();
    expect(sameCodeUnit.unitMismatchMatch).toMatchObject({ id: 2, unit: '个' });

    const newPlan = resolveImportPlan([newUnit], { 2: 'merge' });
    expect(newPlan[0]).toMatchObject({ action: 'skip' });
    expect(newPlan[0].error).toContain('已失效');
    const sameCodePlan = resolveImportPlan([sameCodeUnit], { 2: 'merge' });
    expect(sameCodePlan[0]).toMatchObject({ action: 'skip' });
    expect(sameCodePlan[0].error).toContain('已失效');
  });
});
