import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FilterOptions, SortKey } from '../types';
import { SheetDialog } from './SheetDialog';

export interface DialogFilterValues {
  package: string;
  location: string;
  alertsOnly: boolean;
  sort: SortKey;
}

export const SORT_LABELS: Record<SortKey, string> = {
  urgent: '预警优先',
  recent: '最近更新',
  code: '编码 A–Z',
  name: '名称',
};

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'urgent', label: '预警优先' },
  { value: 'recent', label: '最近更新' },
  { value: 'code', label: '编码 A–Z' },
  { value: 'name', label: '名称' },
];

interface FilterDialogProps {
  open: boolean;
  values: DialogFilterValues;
  options: FilterOptions;
  onApply: (values: DialogFilterValues) => void;
  onClose: () => void;
}

const EMPTY_VALUES: DialogFilterValues = {
  package: '',
  location: '',
  alertsOnly: false,
  sort: 'urgent',
};

export function FilterDialog({ open, values, options, onApply, onClose }: FilterDialogProps) {
  const [draft, setDraft] = useState<DialogFilterValues>(values);

  useEffect(() => {
    if (open) setDraft(values);
    // Only reset the draft when the dialog is opened, not while the user is editing it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const packageOptions = Array.from(new Set([draft.package, ...options.packages].filter(Boolean)));
  const locationOptions = Array.from(new Set([draft.location, ...options.locations].filter(Boolean)));

  return (
    <SheetDialog
      open={open}
      title="筛选与排序"
      subtitle="多个条件会同时生效。"
      eyebrow="缩小范围"
      size="md"
      onClose={onClose}
      testId="filter-dialog"
      footer={
        <div className="dialog-actions">
          <button
            type="button"
            className="btn ghost dialog-action-start"
            onClick={() => setDraft(EMPTY_VALUES)}
            data-testid="filter-reset"
          >
            <RotateCcw size={16} />
            重置
          </button>
          <button type="button" className="btn secondary" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => onApply(draft)}
            data-testid="filter-apply"
          >
            <SlidersHorizontal size={16} />
            应用筛选
          </button>
        </div>
      }
    >
      <div className="filter-form">
        <div className="field">
          <label className="field-label" htmlFor="filter-package">
            封装类型
          </label>
          <select
            id="filter-package"
            className="input"
            value={draft.package}
            onChange={(event) => setDraft({ ...draft, package: event.target.value })}
          >
            <option value="">全部封装</option>
            {packageOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="filter-location">
            存放位置
          </label>
          <select
            id="filter-location"
            className="input"
            value={draft.location}
            onChange={(event) => setDraft({ ...draft, location: event.target.value })}
          >
            <option value="">全部位置</option>
            {locationOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <span className="field-label" id="filter-sort-label">
            排序方式
          </span>
          <div className="sort-options" role="group" aria-labelledby="filter-sort-label">
            {SORT_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`sort-option${draft.sort === option.value ? ' is-active' : ''}`}
                aria-pressed={draft.sort === option.value}
                onClick={() => setDraft({ ...draft, sort: option.value })}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <label className="toggle-row">
          <input
            type="checkbox"
            checked={draft.alertsOnly}
            onChange={(event) => setDraft({ ...draft, alertsOnly: event.target.checked })}
          />
          <span>
            <strong>只看库存预警</strong>
            <small>只显示数量小于或等于预警值的物料</small>
          </span>
        </label>
      </div>
    </SheetDialog>
  );
}
