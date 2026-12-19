import {
  AlertTriangle,
  Check,
  FileSpreadsheet,
  Info,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { db, messageOf } from '../db/client';
import { formatNumber } from '../lib/format';
import {
  MAX_QUANTITY,
  type ImportAction,
  type ImportConflictKind,
  type ImportDecisionMap,
  type ImportPreviewRow,
  type ImportRawRow,
  type ImportResult,
  type ImportRowStatus,
} from '../types';
import { SheetDialog } from './SheetDialog';

interface ImportDialogProps {
  open: boolean;
  fileName: string;
  rows: ImportRawRow[];
  fatalErrors: string[];
  onClose: () => void;
  onImported: () => void;
}

const ACTION_LABELS: Record<ImportAction, string> = {
  create: '新增一条',
  merge: '相加合并',
  update: '用 CSV 更新',
  skip: '跳过',
};

const CONFLICT_LABELS: Record<ImportConflictKind, string> = {
  none: '新物料',
  code: '编码相同',
  spec: '规格相同',
  unit: '规格相同 · 单位不同',
  both: '编码、规格分别命中',
  same: '已有相同物料',
  invalid: '数据有误',
};

const STATUS_LABELS: Record<ImportRowStatus, string> = {
  created: '新增',
  merged: '合并',
  updated: '更新',
  skipped: '跳过',
  failed: '失败',
};

function decisionLabel(conflict: ImportConflictKind): string {
  if (conflict === 'none') return '导入选项';
  return '处理方式';
}

function targetText(row: ImportPreviewRow): string {
  switch (row.conflictKind) {
    case 'none':
      return '未发现已有物料与它同编码或同规格。';
    case 'same':
      return `已有物料 ${row.specMatch?.code}（${row.specMatch?.name}）的编码、类别、封装和主规格都相同。`;
    case 'code':
      return row.unitMismatchMatch
        ? `已有同编码物料 ${row.codeMatch?.code}（${row.codeMatch?.name}），且规格相同，但现有单位为“${row.unitMismatchMatch.unit}”，CSV 为“${row.input?.unit}”；单位不同不能相加，只能更新或跳过。`
        : `已有同编码物料 ${row.codeMatch?.code}（${row.codeMatch?.name}），但规格不同。更新会用 CSV 内容覆盖已有物料。`;
    case 'spec':
      return `已有同规格物料 ${row.specMatch?.code}（${row.specMatch?.name}，现有 ${formatNumber(row.specMatch?.quantity ?? 0)} ${row.specMatch?.unit}），但编码不同。`;
    case 'unit':
      return `已有同规格物料 ${row.unitMismatchMatch?.code}（${row.unitMismatchMatch?.name}），但现有单位为“${row.unitMismatchMatch?.unit}”，CSV 为“${row.input?.unit}”。单位不同不能相加，可选择新建一条或跳过。`;
    case 'both':
      return `编码命中 ${row.codeMatch?.code}（${row.codeMatch?.name}），规格却命中另一条 ${row.specMatch?.code}（${row.specMatch?.name}）。请明确选择要合并或更新的对象。`;
    default:
      return '';
  }
}

function actionHelp(row: ImportPreviewRow, action: ImportAction): { text: string; warning?: boolean } {
  const qty = row.input?.quantity ?? 0;
  const unit = row.input?.unit ?? '';
  if (action === 'create') {
    return {
      text: row.specMatch
        ? `新增一条并保留 CSV 中的编码 ${row.input?.code}，不并入同规格物料 ${row.specMatch.code}。`
        : row.unitMismatchMatch
          ? `新增一条并保留 CSV 中的单位“${row.input?.unit}”，不与单位不同的 ${row.unitMismatchMatch.code} 合并。`
          : '新增一条物料。',
    };
  }
  if (action === 'merge' && row.specMatch) {
    const target = row.specMatch;
    const next = target.quantity + qty;
    if (next > MAX_QUANTITY) {
      return { text: '相加后数量超过系统上限，不能合并；请改用“用 CSV 更新”或“跳过”。', warning: true };
    }
    return {
      text: `数量 ${formatNumber(target.quantity)} + ${formatNumber(qty)} = ${formatNumber(next)} ${target.unit}；其他字段保留 ${target.code} 的现有值。`,
    };
  }
  if (action === 'update' && row.codeMatch) {
    return {
      text: `用 CSV 覆盖 ${row.codeMatch.code} 的全部物料字段，数量改为 ${formatNumber(qty)} ${unit}。`,
    };
  }
  return { text: '本行不改动。' };
}

export function ImportDialog({
  open,
  fileName,
  rows,
  fatalErrors,
  onClose,
  onImported,
}: ImportDialogProps) {
  const [phase, setPhase] = useState<'preview' | 'result'>('preview');
  const [previews, setPreviews] = useState<ImportPreviewRow[] | null>(null);
  const [decisions, setDecisions] = useState<ImportDecisionMap>({});
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  const previewSeq = useRef(0);

  useEffect(() => {
    if (!open) {
      previewSeq.current += 1;
      return;
    }
    setPhase('preview');
    setPreviews(null);
    setDecisions({});
    setPreviewError(null);
    setResult(null);
    setCommitError(null);
    setCommitting(false);
    if (fatalErrors.length > 0) {
      setPreviewLoading(false);
      return;
    }
    const seq = previewSeq.current + 1;
    previewSeq.current = seq;
    setPreviewLoading(true);
    db.previewCsvImport(rows)
      .then((list) => {
        if (previewSeq.current !== seq) return;
        setPreviews(list);
        const initial: ImportDecisionMap = {};
        for (const row of list) initial[row.rowNumber] = row.defaultAction;
        setDecisions(initial);
      })
      .catch((error) => {
        if (previewSeq.current !== seq) return;
        setPreviewError(messageOf(error, '生成导入预览失败，请重试'));
      })
      .finally(() => {
        if (previewSeq.current === seq) setPreviewLoading(false);
      });
    return () => {
      previewSeq.current += 1;
    };
  }, [open, rows, fatalErrors, reloadKey]);

  const validRows = previews?.filter((row) => row.valid) ?? [];
  const invalidCount = previews ? previews.filter((row) => !row.valid).length : 0;
  const counts = { create: 0, merge: 0, update: 0, skip: 0 };
  for (const row of validRows) {
    const action = decisions[row.rowNumber] ?? row.defaultAction;
    if (action === 'create') counts.create += 1;
    else if (action === 'merge') counts.merge += 1;
    else if (action === 'update') counts.update += 1;
    else counts.skip += 1;
  }
  const changes = counts.create + counts.merge + counts.update;
  const hasCodeConflict = validRows.some((row) => row.options.includes('update'));
  const hasSpecConflict = validRows.some((row) => row.options.includes('merge'));

  function setDecision(rowNumber: number, action: ImportAction) {
    setDecisions((previous) => ({ ...previous, [rowNumber]: action }));
    setCommitError(null);
  }

  function applyBulk(kind: 'recommended' | 'code' | 'spec' | 'skip') {
    if (!previews) return;
    const next: ImportDecisionMap = {};
    for (const row of previews) {
      let action = row.defaultAction;
      if (kind === 'code' && row.codeMatch && row.options.includes('update')) action = 'update';
      else if (kind === 'spec' && row.specMatch && row.options.includes('merge')) action = 'merge';
      else if (kind === 'skip' && row.options.includes('skip')) action = 'skip';
      next[row.rowNumber] = action;
    }
    setDecisions(next);
    setCommitError(null);
  }

  async function commitImport() {
    if (!previews || committing || changes === 0) return;
    setCommitting(true);
    setCommitError(null);
    try {
      const importResult = await db.commitCsvImport(rows, decisions);
      setResult(importResult);
      setPhase('result');
      onImported();
    } catch (error) {
      setCommitError(messageOf(error, '导入失败，未改动任何物料，请重试'));
    } finally {
      setCommitting(false);
    }
  }

  const sheetTitle =
    phase === 'result' ? '导入结果' : fatalErrors.length > 0 ? '无法读取 CSV' : '导入预览';
  const sheetSubtitle =
    phase === 'result'
      ? `${fileName} · 本次导入已结束`
      : fatalErrors.length > 0
        ? fileName
        : `${fileName} · 逐行确认处理方式后再写入数据库`;
  let footer = null;
  if (phase === 'result') {
    footer = (
      <div className="dialog-actions">
        <button type="button" className="btn primary" onClick={onClose} data-testid="import-finish">
          完成
        </button>
      </div>
    );
  } else if (fatalErrors.length > 0) {
    footer = (
      <div className="dialog-actions">
        <button type="button" className="btn primary" onClick={onClose}>
          关闭
        </button>
      </div>
    );
  } else {
    footer = (
      <div className="import-footer">
        <p className="import-footer-summary" data-testid="import-summary" aria-live="polite">
          {previews ? (
            <>
              将新增 <strong>{counts.create}</strong> · 合并 <strong>{counts.merge}</strong> · 更新{' '}
              <strong>{counts.update}</strong> · 跳过 <strong>{counts.skip}</strong>
              {invalidCount > 0 ? (
                <>
                  {' '}
                  · 有问题 <strong className="is-danger">{invalidCount}</strong>
                </>
              ) : null}
            </>
          ) : (
            '正在核对物料…'
          )}
        </p>
        {commitError ? (
          <p className="form-banner error import-commit-error" role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{commitError}</span>
          </p>
        ) : null}
        <div className="dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={committing}>
            取消
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={commitImport}
            disabled={!previews || committing || changes === 0}
            data-testid="commit-import"
          >
            {committing ? '正在写入 SQLite…' : changes === 0 ? '没有可执行变更' : `执行导入（${changes} 条）`}
          </button>
        </div>
      </div>
    );
  }

  return (
    <SheetDialog
      open={open}
      title={sheetTitle}
      subtitle={sheetSubtitle}
      eyebrow="CSV 批量导入"
      size="xl"
      fullHeight
      dismissible={!committing}
      hideClose={committing}
      onClose={() => {
        if (!committing) onClose();
      }}
      footer={footer}
      testId="import-dialog"
    >
      {phase === 'result' && result ? (
        <ResultView result={result} />
      ) : fatalErrors.length > 0 ? (
        <div className="import-fatal" role="alert" data-testid="import-fatal">
          <div className="import-fatal-icon" aria-hidden="true">
            <AlertTriangle size={28} />
          </div>
          <h3>这个 CSV 还不能导入</h3>
          <ul>
            {fatalErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
          <p>
            请对照“下载 CSV 模板”检查表头和内容；表头需包含物料编码、名称、类别、数量、单位。修改后重新选择文件即可。
          </p>
        </div>
      ) : previewLoading && !previews ? (
        <div className="import-loading" role="status">
          <div className="boot-spinner is-small" aria-hidden="true" />
          <strong>正在核对已有物料…</strong>
          <p>按编码、类别、封装和主规格逐行比对，马上就好。</p>
        </div>
      ) : previewError && !previews ? (
        <div className="import-fatal" role="alert">
          <div className="import-fatal-icon" aria-hidden="true">
            <AlertTriangle size={28} />
          </div>
          <h3>导入预览没有生成</h3>
          <p>{previewError}</p>
          <button type="button" className="btn secondary" onClick={() => setReloadKey((key) => key + 1)}>
            <RefreshCw size={16} />
            重新核对
          </button>
        </div>
      ) : previews ? (
        <div className="import-preview" data-testid="import-preview">
          <div className="import-overview">
            <div className="import-file">
              <span className="import-file-icon" aria-hidden="true">
                <FileSpreadsheet size={22} />
              </span>
              <div>
                <strong>{fileName}</strong>
                <span>
                  {previews.length} 行数据 · 新增 {previews.filter((row) => row.conflictKind === 'none').length} 行无冲突 ·{' '}
                  {validRows.length - previews.filter((row) => row.conflictKind === 'none').length} 行命中已有物料 ·{' '}
                  {invalidCount} 行有问题
                </span>
              </div>
            </div>
            <p className="import-rule-note">
              <Info size={15} aria-hidden="true" />
              <span>
                同类别、同封装、同主规格且单位相同（电阻看阻值，电容看容值，模块看型号，其他及自定义分类看名称）才能相加合并；规格相同但单位不同只能新建或跳过；同编码但规格不同只能更新或跳过。CSV 内重复编码或重复规格的行会标为有误并跳过。
              </span>
            </p>
          </div>

          {validRows.length > 0 ? (
            <div className="import-bulk" aria-label="批量套用处理方式">
              <span className="import-bulk-label">批量套用</span>
              <button type="button" className="bulk-button" onClick={() => applyBulk('recommended')} disabled={committing}>
                恢复推荐
              </button>
              <button
                type="button"
                className="bulk-button"
                onClick={() => applyBulk('code')}
                disabled={committing || !hasCodeConflict}
              >
                编码命中 → 更新
              </button>
              <button
                type="button"
                className="bulk-button"
                onClick={() => applyBulk('spec')}
                disabled={committing || !hasSpecConflict}
              >
                规格命中 → 合并
              </button>
              <button type="button" className="bulk-button is-quiet" onClick={() => applyBulk('skip')} disabled={committing}>
                全部跳过
              </button>
            </div>
          ) : null}

          <div className="import-rows">
            {previews.map((row) => (
              <ImportRowCard
                key={row.rowNumber}
                row={row}
                decision={decisions[row.rowNumber] ?? row.defaultAction}
                disabled={committing}
                onDecide={(action) => setDecision(row.rowNumber, action)}
              />
            ))}
          </div>
        </div>
      ) : null}
    </SheetDialog>
  );
}

interface ImportRowCardProps {
  row: ImportPreviewRow;
  decision: ImportAction;
  disabled: boolean;
  onDecide: (action: ImportAction) => void;
}

function ImportRowCard({ row, decision, disabled, onDecide }: ImportRowCardProps) {
  const title = row.input?.name || row.raw.name.trim() || '未填写名称';
  const code = row.input?.code || row.raw.code.trim() || '未填写编码';
  const pkg = row.input?.package || row.raw.package.trim() || '未填封装';
  const quantity = row.input
    ? `${formatNumber(row.input.quantity)} ${row.input.unit}`
    : row.raw.quantity.trim()
      ? `${row.raw.quantity.trim()} ${row.raw.unit.trim()}`.trim()
      : '—';
  const location = row.input?.location || row.raw.location.trim();
  const help = row.valid ? actionHelp(row, decision) : null;

  return (
    <article
      className={`import-row${row.valid ? '' : ' is-invalid'}`}
      data-testid={`import-row-${row.rowNumber}`}
      data-conflict={row.conflictKind}
      data-decision={row.valid ? decision : 'invalid'}
    >
      <div className="import-row-head">
        <span className="import-row-number">第 {row.rowNumber} 行</span>
        <span className={`conflict-badge conflict-${row.conflictKind}`}>{CONFLICT_LABELS[row.conflictKind]}</span>
      </div>

      <div className="import-row-main">
        <div className="import-row-title">
          <strong>{title}</strong>
          <span className="import-code mono">{code}</span>
        </div>
        <p className="import-row-spec">
          {row.categoryLabel} · 封装 {pkg}
          {row.valid && row.specSummary ? ` · ${row.specSummary}` : ''}
        </p>
        <div className="import-row-facts">
          <span>
            数量 <strong>{quantity}</strong>
          </span>
          {location ? <span>位置 {location}</span> : null}
        </div>
      </div>

      {row.valid ? (
        <>
          <p className="import-target">{targetText(row)}</p>
          <div className="import-actions" role="group" aria-label={`第 ${row.rowNumber} 行${decisionLabel(row.conflictKind)}`}>
            {row.options.map((action) => (
              <label
                key={action}
                className={`action-pill${decision === action ? ' is-checked' : ''}${action === 'skip' ? ' is-skip' : ''}`}
              >
                <input
                  type="radio"
                  name={`import-action-${row.rowNumber}`}
                  value={action}
                  checked={decision === action}
                  onChange={() => onDecide(action)}
                  disabled={disabled}
                />
                <span>{ACTION_LABELS[action]}</span>
              </label>
            ))}
          </div>
          {help ? (
            <p className={`import-action-help${help.warning ? ' is-warning' : ''}`}>
              {help.warning ? <AlertTriangle size={14} aria-hidden="true" /> : null}
              <span>{help.text}</span>
            </p>
          ) : null}
        </>
      ) : (
        <ul className="import-errors">
          {row.errors.map((error) => (
            <li key={error}>
              <AlertTriangle size={14} aria-hidden="true" />
              <span>{error}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function ResultView({ result }: { result: ImportResult }) {
  const changed = result.created + result.merged + result.updated;
  return (
    <div className="import-result" data-testid="import-result">
      <div className="result-hero">
        <span className={`result-hero-icon${changed === 0 ? ' is-warning' : ''}`} aria-hidden="true">
          {changed === 0 ? <AlertTriangle size={25} /> : <Check size={26} />}
        </span>
        <div>
          <h3>{changed > 0 && result.failed === 0 ? '导入完成' : changed > 0 ? '部分行未导入' : '没有物料被改动'}</h3>
          <p>
            共处理 {result.total} 行，成功变更 {changed} 条
            {result.failed > 0 ? `，${result.failed} 条失败或有误` : ''}。
          </p>
        </div>
      </div>

      <div className="result-stats" aria-label="导入结果统计">
        <div className="result-stat is-created">
          <span>新增</span>
          <strong>{result.created}</strong>
        </div>
        <div className="result-stat is-merged">
          <span>相加合并</span>
          <strong>{result.merged}</strong>
        </div>
        <div className="result-stat is-updated">
          <span>更新</span>
          <strong>{result.updated}</strong>
        </div>
        <div className="result-stat is-skipped">
          <span>跳过</span>
          <strong>{result.skipped}</strong>
        </div>
        <div className="result-stat is-failed">
          <span>失败 / 有误</span>
          <strong>{result.failed}</strong>
        </div>
      </div>

      <ul className="result-list">
        {result.results.map((row) => (
          <li key={row.rowNumber} className={`result-item status-${row.status}`}>
            <span className="result-item-icon" aria-hidden="true">
              {row.status === 'failed' ? <AlertTriangle size={16} /> : row.status === 'skipped' ? <Info size={16} /> : <Check size={16} />}
            </span>
            <div>
              <strong>
                第 {row.rowNumber} 行 ·{' '}
                {row.name && row.code && row.name !== row.code ? `${row.name}（${row.code}）` : row.name || row.code || '未命名'} ·{' '}
                {STATUS_LABELS[row.status]}
              </strong>
              <p>{row.message}</p>
            </div>
          </li>
        ))}
      </ul>

      <p className="dialog-hint">物料列表已刷新；成功变更已写入本机 SQLite。</p>
    </div>
  );
}
