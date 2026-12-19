import { describe, expect, it } from 'vitest';
import { SAMPLE_MATERIALS } from '../../src/db/seed';
import {
  BUILTIN_CATEGORIES,
  type CategoryDef,
} from '../../src/types';
import {
  categoryFromText,
  categoryMetaFor,
  categoryToneFor,
  codeKey,
  emptyRawMaterial,
  formatExtSummary,
  isLowStock,
  specKey,
  validateMaterialInput,
} from '../../src/lib/material';

function raw(overrides: Record<string, unknown> = {}) {
  return {
    ...emptyRawMaterial(),
    code: 'R-TEST',
    name: '测试电阻',
    quantity: '10',
    ...overrides,
  };
}

describe('validateMaterialInput', () => {
  it('accepts a complete resistor and normalizes numeric fields', () => {
    const result = validateMaterialInput(
      raw({
        code: '  R-TEST  ',
        name: '  10kΩ 电阻  ',
        package: ' 0402 ',
        quantity: ' 12 ',
        minStock: ' 20 ',
        resistance: ' 10kΩ ',
        tolerance: ' ±1% ',
        power: ' 0.1W ',
        location: ' A柜 ',
      }),
    );
    expect(result.errors).toEqual({});
    expect(result.value).toMatchObject({
      code: 'R-TEST',
      name: '10kΩ 电阻',
      category: 'resistor',
      package: '0402',
      quantity: 12,
      minStock: 20,
      unit: '个',
      resistance: '10kΩ',
      location: 'A柜',
    });
  });

  it('requires code, name, category, quantity and unit', () => {
    const result = validateMaterialInput(raw({ code: ' ', name: '', category: 'wat', quantity: '', unit: 'pcs' }));
    expect(result.value).toBeNull();
    expect(Object.keys(result.errors).sort()).toEqual(['category', 'code', 'name', 'quantity', 'unit']);
  });

  it.each(['-1', '1.5', 'abc', '1e3', '1,000', '1000000000'])('rejects an invalid quantity %s', (quantity) => {
    const result = validateMaterialInput(raw({ quantity }));
    expect(result.errors.quantity).toBeTruthy();
    expect(result.value).toBeNull();
  });

  it('allows quantity 0 and treats a blank minimum as no alert', () => {
    const result = validateMaterialInput(raw({ quantity: '0', minStock: '' }));
    expect(result.errors).toEqual({});
    expect(result.value?.quantity).toBe(0);
    expect(result.value?.minStock).toBeNull();
  });

  it('accepts minStock 0 and rejects negative/invalid alert values', () => {
    expect(validateMaterialInput(raw({ minStock: '0' })).value?.minStock).toBe(0);
    expect(validateMaterialInput(raw({ minStock: '-1' })).errors.minStock).toBeTruthy();
    expect(validateMaterialInput(raw({ minStock: '2.5' })).errors.minStock).toBeTruthy();
  });

  it('accepts Chinese or English categories and only 个/盘/卷 units', () => {
    expect(validateMaterialInput(raw({ category: '电容', unit: '盘' })).value).toMatchObject({
      category: 'capacitor',
      unit: '盘',
    });
    expect(validateMaterialInput(raw({ category: 'module', unit: '卷' })).value).toMatchObject({
      category: 'module',
      unit: '卷',
    });
    expect(validateMaterialInput(raw({ unit: '盒' })).errors.unit).toBeTruthy();
  });

  it('clears irrelevant extension values for form saves by default', () => {
    const result = validateMaterialInput(raw({ category: '电容', resistance: '10kΩ', capacitance: '100nF' }));
    expect(result.errors).toEqual({});
    expect(result.value?.resistance).toBe('');
    expect(result.value?.capacitance).toBe('100nF');
  });

  it('rejects extension columns that do not belong to the category for CSV', () => {
    const result = validateMaterialInput(
      raw({ category: '电容', resistance: '10kΩ' }),
      { rejectIrrelevantExtensions: true },
    );
    expect(result.value).toBeNull();
    expect(result.errors.resistance).toContain('不属于电容类别');
  });

  it('enforces length limits', () => {
    const result = validateMaterialInput(raw({ code: 'x'.repeat(65), remark: 'y'.repeat(1001) }));
    expect(result.errors.code).toContain('64');
    expect(result.errors.remark).toContain('1000');
  });
});

describe('matching, summaries and alerts', () => {
  const customCategories: CategoryDef[] = [
    ...BUILTIN_CATEGORIES,
    { key: 'c_diode', label: '二极管', builtin: false, sortOrder: 50 },
    { key: 'c_sensor', label: '传感器', builtin: false, sortOrder: 60 },
  ];

  it('resolves editable category labels and keys, including renamed built-ins and legacy aliases', () => {
    expect(categoryFromText('二极管', customCategories)).toBe('c_diode');
    expect(categoryFromText('c_diode', customCategories)).toBe('c_diode');
    expect(categoryFromText('电容', customCategories)).toBe('capacitor');
    expect(categoryFromText('resistor', customCategories)).toBe('resistor');
    expect(categoryFromText('不存在', customCategories)).toBeNull();

    const renamed: CategoryDef[] = customCategories.map((category) =>
      category.key === 'resistor' ? { ...category, label: '电阻器' } : category,
    );
    expect(categoryFromText('电阻器', renamed)).toBe('resistor');
    expect(categoryFromText('电阻', renamed)).toBe('resistor');
    // A custom category reusing an old built-in label takes precedence over the legacy alias.
    const reused: CategoryDef[] = [
      ...renamed,
      { key: 'c_old_resistor', label: '电阻', builtin: false, sortOrder: 70 },
    ];
    expect(categoryFromText('电阻', reused)).toBe('c_old_resistor');
    expect(categoryFromText('resistor', reused)).toBe('resistor');
  });

  it('validates custom categories with no exclusive fields and custom meta labels', () => {
    const result = validateMaterialInput(
      raw({ category: '二极管', name: '1N4148 开关二极管', package: 'SOD-123' }),
      { categories: customCategories, rejectIrrelevantExtensions: true },
    );
    expect(result.errors).toEqual({});
    expect(result.value).toMatchObject({ category: 'c_diode', name: '1N4148 开关二极管' });
    expect(categoryMetaFor('c_diode', customCategories)).toMatchObject({
      label: '二极管',
      mainSpecField: 'name',
      extFields: [],
    });
    expect(categoryMetaFor('capacitor', customCategories).extFields).toHaveLength(3);
    expect(categoryToneFor('c_diode')).toBe(categoryToneFor('c_diode'));

    const withExtension = validateMaterialInput(
      raw({ category: '二极管', resistance: '10kΩ' }),
      { categories: customCategories, rejectIrrelevantExtensions: true },
    );
    expect(withExtension.value).toBeNull();
    expect(withExtension.errors.resistance).toContain('不属于二极管类别');
  });

  it('uses the name as the main spec for custom categories', () => {
    const a = validateMaterialInput(raw({ category: '二极管', name: '1N4148 二极管', package: 'SOD-123' }), {
      categories: customCategories,
    }).value!;
    const same = validateMaterialInput(raw({ category: 'c_diode', name: '1n4148 二极管', package: 'sod-123' }), {
      categories: customCategories,
    }).value!;
    const different = validateMaterialInput(raw({ category: '二极管', name: '1N4007 二极管', package: 'SOD-123' }), {
      categories: customCategories,
    }).value!;
    expect(specKey(a)).toBe(specKey(same));
    expect(specKey(a)).not.toBe(specKey(different));
    expect(specKey(a)).toContain('c_diode\u001fsod-123\u001f1n4148二极管');
  });

  it('normalizes codes for case-insensitive, full-width-safe comparisons', () => {
    expect(codeKey('  r－１ ')).toBe('r-1');
    expect(codeKey('ESP32')).toBe(codeKey('esp32'));
  });

  it('matches spec keys by category + package + main spec, ignoring spaces and ASCII case', () => {
    const a = raw({ package: '0402', resistance: '10KΩ', capacitance: '' });
    const b = raw({ code: 'R-OTHER', package: ' 0402 ', resistance: '10 kΩ', capacitance: '' });
    expect(specKey(validateMaterialInput(a).value!)).toBe(specKey(validateMaterialInput(b).value!));

    const capacitor = raw({ category: 'capacitor', package: '0402', resistance: '10KΩ', capacitance: '' });
    expect(specKey(validateMaterialInput(capacitor).value!)).toBeNull();
  });

  it('uses capacitance for capacitors, model for modules and name for other', () => {
    const capacitor = validateMaterialInput(raw({ category: '电容', package: '0603', capacitance: '100nF' })).value!;
    const module = validateMaterialInput(
      raw({ category: '模块', package: 'SMD-38', model: 'ESP32-WROOM-32E' }),
    ).value!;
    const other = validateMaterialInput(raw({ category: '其他', name: '接线端子', package: '直插' })).value!;
    expect(specKey(capacitor)).toContain('capacitor\u001f0603\u001f100nf');
    expect(specKey(module)).toContain('module\u001fsmd-38\u001fesp32-wroom-32e');
    expect(specKey(other)).toContain('other\u001f直插\u001f接线端子');
  });

  it('does not match a spec when either package or main spec is empty', () => {
    expect(specKey(validateMaterialInput(raw({ resistance: '10kΩ' })).value!)).toBeNull();
    const noSpec = validateMaterialInput(raw({ package: '0402', resistance: '' })).value!;
    expect(specKey(noSpec)).toBeNull();
  });

  it('highlights quantity equal to the alert value and never highlights a blank threshold', () => {
    expect(isLowStock({ quantity: 50, minStock: 50 })).toBe(true);
    expect(isLowStock({ quantity: 51, minStock: 50 })).toBe(false);
    expect(isLowStock({ quantity: 0, minStock: 0 })).toBe(true);
    expect(isLowStock({ quantity: 0, minStock: null })).toBe(false);
  });

  it('formats category extension summaries', () => {
    expect(
      formatExtSummary({ category: 'resistor', resistance: '10kΩ', tolerance: '±1%', power: '0.1W', capacitance: '1F' }),
    ).toBe('10kΩ · ±1% · 0.1W');
    expect(formatExtSummary({ category: 'other' })).toBe('');
  });
});

describe('sample inventory', () => {
  it('contains valid seed rows covering all categories and units', () => {
    expect(SAMPLE_MATERIALS.length).toBeGreaterThanOrEqual(6);
    const validated = SAMPLE_MATERIALS.map((item) => validateMaterialInput(item, { rejectIrrelevantExtensions: true }));
    expect(validated.every((result) => result.value !== null)).toBe(true);
    const materials = validated.map((result) => result.value!);
    expect(new Set(materials.map((item) => item.category))).toEqual(new Set(['resistor', 'capacitor', 'module', 'other']));
    expect(new Set(materials.map((item) => item.unit))).toEqual(new Set(['个', '盘', '卷']));
    expect(materials.filter((item) => isLowStock(item))).toHaveLength(3);
    expect(materials.some((item) => item.code === 'R-0402-10K' && item.resistance === '10kΩ')).toBe(true);
    expect(materials.some((item) => item.code === 'C-0603-100N' && item.capacitance === '100nF')).toBe(true);
    expect(materials.some((item) => item.code === 'U-ESP32-WROOM-32E' && item.model === 'ESP32-WROOM-32E')).toBe(true);
    expect(new Set(materials.map((item) => item.code)).size).toBe(materials.length);
  });
});
