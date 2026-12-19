import {
  BUILTIN_CATEGORIES,
  type ImportAction,
  type ImportConflictKind,
  type ImportDecisionMap,
  type ImportMatchSummary,
  type ImportPreviewRow,
  type ImportRawRow,
  type ImportResult,
  type ImportRowResult,
  type Material,
  type MaterialInput,
  type CategoryDef,
} from '../types';
import {
  categoryFromText,
  categoryMetaFor,
  codeKey,
  formatExtSummary,
  mainSpecValue,
  specKey,
  textValue,
  validateMaterialInput,
} from './material';

function toMatchSummary(material: Material): ImportMatchSummary {
  return {
    id: material.id,
    code: material.code,
    name: material.name,
    quantity: material.quantity,
    unit: material.unit,
    package: material.package,
    location: material.location,
    category: material.category,
    mainSpec: mainSpecValue(material),
    minStock: material.minStock,
  };
}

function conflictFor(
  input: MaterialInput,
  existing: Material[],
): {
  kind: ImportConflictKind;
  codeMatch?: ImportMatchSummary;
  specMatch?: ImportMatchSummary;
  unitMismatchMatch?: ImportMatchSummary;
} {
  const incomingCode = codeKey(input.code);
  const incomingSpec = specKey(input);
  const codeFound = existing.find((item) => codeKey(item.code) === incomingCode);
  const specFound = incomingSpec ? existing.find((item) => specKey(item) === incomingSpec) : undefined;
  const codeMatch = codeFound ? toMatchSummary(codeFound) : undefined;
  // "个", "盘" and "卷" are not interchangeable: only merge when the unit also matches.
  const unitMismatch = Boolean(specFound && specFound.unit !== input.unit);
  const specMatch = specFound && !unitMismatch ? toMatchSummary(specFound) : undefined;
  const unitMismatchMatch = specFound && unitMismatch ? toMatchSummary(specFound) : undefined;

  if (codeMatch && specMatch) {
    return { kind: codeMatch.id === specMatch.id ? 'same' : 'both', codeMatch, specMatch };
  }
  if (codeMatch) return { kind: 'code', codeMatch, unitMismatchMatch };
  if (specMatch) return { kind: 'spec', specMatch };
  if (unitMismatchMatch) return { kind: 'unit', unitMismatchMatch };
  return { kind: 'none' };
}

function optionsFor(kind: ImportConflictKind): { options: ImportAction[]; defaultAction: ImportAction } {
  switch (kind) {
    case 'none':
      return { options: ['create', 'skip'], defaultAction: 'create' };
    case 'same':
      return { options: ['merge', 'update', 'skip'], defaultAction: 'merge' };
    case 'spec':
      return { options: ['merge', 'create', 'skip'], defaultAction: 'merge' };
    case 'unit':
      return { options: ['create', 'skip'], defaultAction: 'create' };
    case 'code':
      return { options: ['update', 'skip'], defaultAction: 'update' };
    case 'both':
      return { options: ['merge', 'update', 'skip'], defaultAction: 'skip' };
    default:
      return { options: ['skip'], defaultAction: 'skip' };
  }
}

function emptyPreview(row: ImportRawRow, errors: string[], categories: CategoryDef[]): ImportPreviewRow {
  const category = categoryFromText(row.raw.category, categories);
  return {
    rowNumber: row.rowNumber,
    raw: row.raw,
    input: null,
    errors,
    valid: false,
    categoryLabel: category ? categoryMetaFor(category, categories).label : row.raw.category || '未填类别',
    specSummary: '',
    conflictKind: 'invalid',
    options: ['skip'],
    defaultAction: 'skip',
  };
}

/**
 * Preview every CSV row against the database snapshot.
 *
 * Existing inventory is matched by:
 *  - code (case-insensitive), and
 *  - category + package + main specification (resistance / capacitance / model;
 *    for "other", the material name).
 *
 * Duplicate codes or duplicate "same material" keys inside the CSV itself are
 * reported as row errors, so a single import never silently merges two CSV lines.
 */
export function previewImport(
  rawRows: ImportRawRow[],
  existing: Material[],
  categories: CategoryDef[] = BUILTIN_CATEGORIES,
): ImportPreviewRow[] {
  const sortedExisting = [...existing].sort((a, b) => a.id - b.id);
  const firstByCode = new Map<string, number>();
  const firstBySpec = new Map<string, number>();
  const previews: ImportPreviewRow[] = [];

  for (const rawRow of rawRows) {
    const validation = validateMaterialInput(rawRow.raw, {
      rejectIrrelevantExtensions: true,
      categories,
    });
    const errors = [...rawRow.rowErrors, ...Object.values(validation.errors).filter((item): item is string => Boolean(item))];
    let input = validation.value;

    if (input && errors.length === 0) {
      const ck = codeKey(input.code);
      const sk = specKey(input);
      const previousCodeRow = firstByCode.get(ck);
      const previousSpecRow = sk ? firstBySpec.get(sk) : undefined;
      if (previousCodeRow !== undefined) {
        errors.push(`文件内物料编码重复（与第 ${previousCodeRow} 行相同）`);
        input = null;
      } else if (previousSpecRow !== undefined) {
        errors.push(
          `文件内同规格重复（与第 ${previousSpecRow} 行相同），请先在 CSV 中合并数量，或改成不同规格/封装后再导入`,
        );
        input = null;
      } else {
        firstByCode.set(ck, rawRow.rowNumber);
        if (sk) firstBySpec.set(sk, rawRow.rowNumber);
      }
    }

    if (!input || errors.length > 0) {
      previews.push(emptyPreview(rawRow, errors.length > 0 ? errors : ['该行数据无效'], categories));
      continue;
    }

    const conflict = conflictFor(input, sortedExisting);
    const { options, defaultAction } = optionsFor(conflict.kind);
    previews.push({
      rowNumber: rawRow.rowNumber,
      raw: rawRow.raw,
      input,
      errors: [],
      valid: true,
      categoryLabel: categoryMetaFor(input.category, categories).label,
      specSummary:
        formatExtSummary(input) ||
        (categoryMetaFor(input.category, categories).extFields.length === 0 ? '无专属参数' : '未填写专属参数'),
      codeMatch: conflict.codeMatch,
      specMatch: conflict.specMatch,
      unitMismatchMatch: conflict.unitMismatchMatch,
      conflictKind: conflict.kind,
      options,
      defaultAction,
    });
  }
  return previews;
}

export interface ImportPlanRow {
  preview: ImportPreviewRow;
  input: MaterialInput | null;
  action: ImportAction;
  targetId?: number;
  addQuantity?: number;
  error?: string;
}

export function resolveImportPlan(previews: ImportPreviewRow[], decisions: ImportDecisionMap): ImportPlanRow[] {
  return previews.map((preview) => {
    if (!preview.valid || !preview.input) {
      return {
        preview,
        input: null,
        action: 'skip',
        error: preview.errors.length > 0 ? preview.errors.join('；') : '数据校验未通过',
      };
    }

    const requested = decisions[preview.rowNumber];
    const action = requested ?? preview.defaultAction;
    if (!preview.options.includes(action)) {
      return {
        preview,
        input: preview.input,
        action: 'skip',
        error: '所选处理方式已失效，请重新预览后再导入',
      };
    }
    if (action === 'skip') return { preview, input: preview.input, action };
    if (action === 'create') return { preview, input: preview.input, action };
    if (action === 'merge') {
      if (!preview.specMatch) {
        return { preview, input: preview.input, action: 'skip', error: '未找到可合并的同规格物料' };
      }
      return {
        preview,
        input: preview.input,
        action,
        targetId: preview.specMatch.id,
        addQuantity: preview.input.quantity,
      };
    }
    if (action === 'update') {
      if (!preview.codeMatch) {
        return { preview, input: preview.input, action: 'skip', error: '未找到可更新的同编码物料' };
      }
      return { preview, input: preview.input, action, targetId: preview.codeMatch.id };
    }
    return { preview, input: preview.input, action: 'skip', error: '不支持的导入操作' };
  });
}

export function summarizeImportResults(
  plans: ImportPlanRow[],
  messages: Record<number, { status: ImportRowResult['status']; message: string }>,
): ImportResult {
  const results: ImportRowResult[] = plans.map((plan) => {
    const info = messages[plan.preview.rowNumber];
    const chosen = info ?? {
      status: plan.error ? ('failed' as const) : plan.action === 'skip' ? ('skipped' as const) : ('failed' as const),
      message: plan.error ?? '未执行',
    };
    return {
      rowNumber: plan.preview.rowNumber,
      code: plan.input?.code ?? textValue(plan.preview.raw.code),
      name: plan.input?.name ?? textValue(plan.preview.raw.name),
      action: plan.action,
      status: chosen.status,
      message: chosen.message,
    };
  });
  return {
    total: results.length,
    created: results.filter((row) => row.status === 'created').length,
    merged: results.filter((row) => row.status === 'merged').length,
    updated: results.filter((row) => row.status === 'updated').length,
    skipped: results.filter((row) => row.status === 'skipped').length,
    failed: results.filter((row) => row.status === 'failed').length,
    results,
  };
}
