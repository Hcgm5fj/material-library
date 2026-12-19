import { describe, expect, it } from 'vitest';
import {
  CSV_HEADERS,
  decodeCsvBytes,
  exportMaterialsCsv,
  parseCsvRecords,
  parseMaterialCsv,
  templateCsv,
} from '../../src/lib/csv';
import { validateMaterialInput } from '../../src/lib/material';
import { makeMaterial } from './fixtures';

describe('CSV record parsing', () => {
  it('handles quotes, commas, doubled quotes, CRLF and embedded newlines', () => {
    const records = parseCsvRecords(
      'code,name,remark\r\nR1,"10kΩ, 电阻","第一行\r\n第二行"\r\nR2,"他说""好""",plain\r\n',
    );
    expect(records).toEqual([
      ['code', 'name', 'remark'],
      ['R1', '10kΩ, 电阻', '第一行\r\n第二行'],
      ['R2', '他说"好"', 'plain'],
    ]);
  });

  it('auto-detects semicolon and tab delimiters', () => {
    expect(parseCsvRecords('a;b;c\n1;"x;y";3')).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x;y', '3'],
    ]);
    expect(parseCsvRecords('a\tb\n1\t2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('throws on an unclosed quote', () => {
    expect(() => parseCsvRecords('a,b\n"oops,1')).toThrow('未闭合');
  });
});

describe('parseMaterialCsv', () => {
  it('parses a Chinese header and skips blank lines', () => {
    const text = [
      '\uFEFF物料编码,名称,类别,封装类型,数量,单位,存放位置,最低库存预警值,购买来源,备注,阻值,精度,功率',
      'R-1,10kΩ 电阻,电阻,0402,100,个,A柜,50,立创商城,备注,10kΩ,±1%,0.1W',
      '',
      ',,,,,,,,,,,,',
      'R-2,"22Ω, 电阻",电阻,0603,0,个,B柜,,拆机,"含""引号""备注",22Ω,±5%,0.063W',
    ].join('\r\n');
    const result = parseMaterialCsv(text);
    expect(result.fatalErrors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].rowNumber).toBe(2);
    expect(result.rows[0].raw).toMatchObject({
      code: 'R-1',
      name: '10kΩ 电阻',
      category: '电阻',
      package: '0402',
      quantity: '100',
      unit: '个',
      minStock: '50',
      resistance: '10kΩ',
      remark: '备注',
    });
    expect(result.rows[1]).toMatchObject({ rowNumber: 5, raw: { code: 'R-2', name: '22Ω, 电阻', remark: '含"引号"备注' } });
  });

  it('accepts English headers and aliases', () => {
    const text = [
      'code,name,category,package,qty,unit,location,min_stock,purchase_source,remark,resistance,tolerance,power',
      'R-1,电阻,Resistor,0402,10,个,A柜,,, ,10KΩ,±1%,0.1W',
    ].join('\n');
    const result = parseMaterialCsv(text);
    expect(result.fatalErrors).toEqual([]);
    expect(result.rows[0].raw).toMatchObject({
      code: 'R-1',
      category: 'Resistor',
      quantity: '10',
      unit: '个',
      resistance: '10KΩ',
    });
    expect(result.rows[0].raw.name).toBe('电阻');
  });

  it('reports missing required columns and duplicate headers before reading rows', () => {
    const missing = parseMaterialCsv('名称,数量\n电阻,1');
    expect(missing.rows).toEqual([]);
    expect(missing.fatalErrors[0]).toContain('物料编码');
    expect(missing.fatalErrors[0]).toContain('单位');

    const duplicate = parseMaterialCsv('物料编码,名称,类别,数量,数量,单位\nR1,电阻,电阻,1,2,个');
    expect(duplicate.rows).toEqual([]);
    expect(duplicate.fatalErrors[0]).toContain('表头重复');
  });

  it('rejects empty files, header-only files and files without data', () => {
    expect(parseMaterialCsv('').fatalErrors[0]).toBe('CSV 文件为空');
    expect(parseMaterialCsv(templateCsv()).fatalErrors[0]).toContain('没有可导入的数据行');
    expect(parseMaterialCsv('a,b\n1,2').fatalErrors[0]).toContain('缺少必需列');
  });

  it('marks extra non-empty cells as row errors instead of guessing', () => {
    const result = parseMaterialCsv('物料编码,名称,类别,数量,单位\nR1,电阻,电阻,1,个,extra');
    expect(result.fatalErrors).toEqual([]);
    expect(result.rows[0].rowErrors[0]).toContain('列数多于表头');
  });

  it('accepts a quoted newline inside a remark and keeps the field intact', () => {
    const result = parseMaterialCsv('物料编码,名称,类别,数量,单位,备注\nR1,电阻,电阻,1,个,"第一行\n第二行"');
    expect(result.fatalErrors).toEqual([]);
    expect(result.rows[0].raw.remark).toBe('第一行\n第二行');
  });
});

describe('template, export and encoding', () => {
  it('template contains all headers and a BOM for spreadsheet apps', () => {
    const csv = templateCsv();
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.trim().split(/\r?\n/)).toEqual([CSV_HEADERS.join(',')]);
    expect(CSV_HEADERS).toEqual(
      expect.arrayContaining(['物料编码', '名称', '类别', '封装类型', '数量', '单位', '存放位置', '最低库存预警值', '购买来源', '备注', '阻值', '精度', '功率', '容值', '耐压', '材质', '型号', '工作电压', '接口类型']),
    );
  });

  it('export round-trips through the parser and validator', () => {
    const resistor = makeMaterial({ minStock: 50 });
    const module = makeMaterial({
      id: 2,
      code: 'U-ESP32',
      name: 'ESP32 模块',
      category: 'module',
      package: 'SMD-38',
      quantity: 3,
      unit: '个',
      minStock: null,
      resistance: '',
      tolerance: '',
      power: '',
      capacitance: '',
      voltage: '',
      dielectric: '',
      model: 'ESP32-WROOM-32E',
      workingVoltage: '3.3V',
      interfaceType: 'Wi-Fi + BLE',
    });
    const csv = exportMaterialsCsv([resistor, module]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const parsed = parseMaterialCsv(csv);
    expect(parsed.fatalErrors).toEqual([]);
    expect(parsed.rows).toHaveLength(2);
    const first = validateMaterialInput(parsed.rows[0].raw, { rejectIrrelevantExtensions: true });
    const second = validateMaterialInput(parsed.rows[1].raw, { rejectIrrelevantExtensions: true });
    expect(first.errors).toEqual({});
    expect(second.errors).toEqual({});
    expect(first.value).toEqual(validateMaterialInput(resistor).value);
    expect(second.value).toMatchObject({
      code: 'U-ESP32',
      category: 'module',
      minStock: null,
      model: 'ESP32-WROOM-32E',
      workingVoltage: '3.3V',
      interfaceType: 'Wi-Fi + BLE',
    });
  });

  it('decodes UTF-8 BOM and GB18030 input', () => {
    const utf8 = new TextEncoder().encode('\uFEFF物料编码,名称').buffer;
    expect(decodeCsvBytes(utf8)).toBe('物料编码,名称');

    // "物料编码,名称" encoded as GB18030 (verified against Python's gb18030 codec).
    const gbkBytes = Uint8Array.from([
      0xce, 0xef, 0xc1, 0xcf, 0xb1, 0xe0, 0xc2, 0xeb, 0x2c, 0xc3, 0xfb, 0xb3, 0xc6,
    ]);
    expect(decodeCsvBytes(gbkBytes.buffer)).toBe('物料编码,名称');
  });
});
