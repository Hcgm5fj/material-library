import {
  BUILTIN_CATEGORIES,
  EXTENSION_FIELDS,
  FIELD_LABELS,
  MATERIAL_FIELD_KEYS,
} from '../types';
import type { CategoryDef, ImportRawRow, Material, MaterialFieldKey, RawMaterialInput } from '../types';
import { categoryMetaFor, emptyRawMaterial, textValue } from './material';

const EXTRA_HEADER_ALIASES: Partial<Record<MaterialFieldKey, string[]>> = {
  code: ['编码', '物料编号', '料号', '物料号', 'materialcode', 'partnumber', 'sku'],
  name: ['物料名称', '品名', 'materialname'],
  category: ['分类', '物料类别', 'type'],
  package: ['封装', '封装形式', 'footprint'],
  quantity: ['库存数量', '库存', 'qty', 'stock', 'onhand'],
  unit: ['计量单位'],
  location: ['位置', '库位', '存储位置', '库房位置', 'storage', 'storage location'],
  minStock: [
    '库存预警值',
    '预警值',
    '最低库存',
    '最低库存量',
    '警戒值',
    'minstock',
    'minimumstock',
    'minimum stock',
    'alertthreshold',
    'reorderpoint',
  ],
  purchaseSource: ['来源', '采购来源', '采购渠道', 'purchasesource', 'purchase source', 'source', 'supplier'],
  remark: ['说明', '备注信息', 'notes', 'remark', 'note'],
  resistance: ['电阻值', 'resistance', 'resistorvalue', 'resistor value'],
  tolerance: ['误差', '容差', 'tolerance', 'accuracy'],
  power: ['额定功率', 'power', 'ratedpower', 'rated power'],
  capacitance: ['电容值', 'capacitance', 'capacitorvalue', 'capacitor value'],
  voltage: ['额定电压', '耐压值', 'voltage', 'ratedvoltage', 'rated voltage'],
  dielectric: ['介质', '电介质', 'dielectric'],
  model: ['模块型号', 'model', 'modulemodel', 'module model'],
  workingVoltage: ['供电电压', '工作电压值', 'workingvoltage', 'working voltage', 'operatingvoltage', 'operating voltage'],
  interfaceType: ['接口', '界面类型', 'interfacetype', 'interface type', 'interface'],
};

const REQUIRED_HEADERS: MaterialFieldKey[] = ['code', 'name', 'category', 'quantity', 'unit'];

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\s_\-]+/g, '');
}

const HEADER_TO_FIELD = new Map<string, MaterialFieldKey>();
for (const field of MATERIAL_FIELD_KEYS) {
  const aliases = [FIELD_LABELS[field], field, ...(EXTRA_HEADER_ALIASES[field] ?? [])];
  for (const alias of aliases) {
    if (alias) HEADER_TO_FIELD.set(normalizeHeader(alias), field);
  }
}

export const CSV_HEADERS: string[] = MATERIAL_FIELD_KEYS.map((field) => FIELD_LABELS[field]);

export interface CsvParseResult {
  rows: ImportRawRow[];
  fatalErrors: string[];
}

function detectDelimiter(text: string): string {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') i += 1;
      else inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === '\n' || ch === '\r') break;
      if (ch in counts) counts[ch] += 1;
    }
  }
  let best = ',';
  let bestCount = -1;
  for (const candidate of [',', ';', '\t']) {
    if (counts[candidate] > bestCount) {
      best = candidate;
      bestCount = counts[candidate];
    }
  }
  return best;
}

/**
 * RFC 4180-style CSV parser with quoted fields, doubled quotes and embedded newlines.
 * The first row is not treated specially here.
 */
export function parseCsvRecords(input: string, delimiter?: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const delim = delimiter ?? detectDelimiter(text);
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let quoteClosed = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
          quoteClosed = true;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.trim() === '' && !quoteClosed) {
      inQuotes = true;
      field = '';
    } else if (ch === delim) {
      row.push(field);
      field = '';
      quoteClosed = false;
    } else if (ch === '\n') {
      row.push(field.replace(/\r$/, ''));
      records.push(row);
      row = [];
      field = '';
      quoteClosed = false;
    } else if (ch === '\r') {
      if (text[i + 1] !== '\n') {
        row.push(field);
        records.push(row);
        row = [];
        field = '';
        quoteClosed = false;
      }
    } else {
      field += ch;
    }
  }

  if (inQuotes) throw new Error('CSV 中存在未闭合的双引号');
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }
  return records;
}

function emptyCsvRow(): RawMaterialInput {
  const empty = emptyRawMaterial();
  empty.category = '';
  empty.unit = '';
  return empty;
}

export function parseMaterialCsv(text: string): CsvParseResult {
  let records: string[][];
  try {
    records = parseCsvRecords(text);
  } catch (error) {
    return { rows: [], fatalErrors: [error instanceof Error ? error.message : 'CSV 解析失败'] };
  }

  if (records.length === 0) return { rows: [], fatalErrors: ['CSV 文件为空'] };
  const headerCells = records[0].map((cell) => cell.replace(/^\uFEFF/, '').trim());
  const headerFields: Array<MaterialFieldKey | null> = headerCells.map((cell) => HEADER_TO_FIELD.get(normalizeHeader(cell)) ?? null);
  const seenHeaders = new Map<MaterialFieldKey, number>();
  const duplicateHeaders: string[] = [];
  headerFields.forEach((field) => {
    if (!field) return;
    if (seenHeaders.has(field)) {
      if (!duplicateHeaders.includes(FIELD_LABELS[field])) duplicateHeaders.push(FIELD_LABELS[field]);
    } else {
      seenHeaders.set(field, 0);
    }
  });
  const missingHeaders = REQUIRED_HEADERS.filter((field) => !seenHeaders.has(field)).map((field) => FIELD_LABELS[field]);

  const fatalErrors: string[] = [];
  if (missingHeaders.length > 0) fatalErrors.push(`缺少必需列：${missingHeaders.join('、')}`);
  if (duplicateHeaders.length > 0) fatalErrors.push(`表头重复：${duplicateHeaders.join('、')}`);
  if (fatalErrors.length > 0) return { rows: [], fatalErrors };

  const rows: ImportRawRow[] = [];
  for (let recordIndex = 1; recordIndex < records.length; recordIndex += 1) {
    const record = records[recordIndex];
    if (record.every((cell) => cell.trim() === '')) continue;
    const rowNumber = recordIndex + 1;
    const raw = emptyCsvRow();
    const rowErrors: string[] = [];
    headerFields.forEach((field, cellIndex) => {
      if (!field) return;
      raw[field] = textValue(record[cellIndex]).trim();
    });
    const extras = record.slice(headerCells.length);
    if (extras.some((cell) => cell.trim() !== '')) {
      rowErrors.push('本行列数多于表头，请检查是否有多余的逗号或未加引号的换行');
    }
    rows.push({ rowNumber, raw, rowErrors });
  }

  if (rows.length === 0) fatalErrors.push('CSV 中没有可导入的数据行');
  return { rows, fatalErrors };
}

export function decodeCsvBytes(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return '';
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('gb18030', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

export function escapeCsvField(value: unknown): string {
  const text = textValue(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const content = [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvField(cell)).join(','))
    .join('\r\n');
  return `\uFEFF${content}\r\n`;
}

export function templateCsv(): string {
  return buildCsv(CSV_HEADERS, []);
}

export function exportMaterialsCsv(materials: Material[], categories: CategoryDef[] = BUILTIN_CATEGORIES): string {
  const rows = materials.map((material) =>
    MATERIAL_FIELD_KEYS.map((field) => {
      if (field === 'category') {
        return categoryMetaFor(material.category, categories).label;
      }
      if (field === 'minStock') return material.minStock === null ? '' : material.minStock;
      if (field === 'quantity') return material.quantity;
      return material[field as Exclude<MaterialFieldKey, 'category' | 'minStock' | 'quantity'>];
    }),
  );
  return buildCsv(CSV_HEADERS, rows);
}

/** Export all extension columns, including blank ones, for a predictable round-trip. */
export function allExtensionColumns(): MaterialFieldKey[] {
  return [...EXTENSION_FIELDS];
}

export function acceptedCategoryValues(categories: CategoryDef[] = BUILTIN_CATEGORIES): string {
  return categories.map((category) => category.label).join(' / ');
}
