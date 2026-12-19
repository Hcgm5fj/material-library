import type { ImportRawRow, Material, RawMaterialInput } from '../../src/types';
import { emptyRawMaterial } from '../../src/lib/material';

export function makeMaterial(overrides: Partial<Material> = {}): Material {
  return {
    id: 1,
    code: 'R-0402-10K',
    name: '10kΩ 贴片电阻',
    category: 'resistor',
    package: '0402',
    quantity: 100,
    unit: '个',
    location: 'A柜-3层-2盒',
    minStock: 50,
    purchaseSource: '立创商城',
    remark: '常用电阻',
    resistance: '10kΩ',
    tolerance: '±1%',
    power: '0.0625W',
    capacitance: '',
    voltage: '',
    dielectric: '',
    model: '',
    workingVoltage: '',
    interfaceType: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

export function makeRaw(overrides: Partial<RawMaterialInput> = {}): RawMaterialInput {
  return { ...emptyRawMaterial(), ...overrides };
}

export function makeRow(rowNumber: number, overrides: Partial<RawMaterialInput> = {}): ImportRawRow {
  return { rowNumber, raw: makeRaw(overrides), rowErrors: [] };
}
