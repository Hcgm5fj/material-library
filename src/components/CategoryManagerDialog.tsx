import { Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { db, messageOf } from '../db/client';
import { categoryToneFor } from '../lib/material';
import type { CategoryDef } from '../types';
import { SheetDialog } from './SheetDialog';

const MAX_CATEGORY_LABEL_LENGTH = 24;

interface CategoryManagerDialogProps {
  open: boolean;
  categories: CategoryDef[];
  usageCounts: Record<string, number>;
  onClose: () => void;
  onChanged: () => void;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

function normalizeLabel(label: string): string {
  return label.normalize('NFKC').toLowerCase();
}

export function CategoryManagerDialog({
  open,
  categories,
  usageCounts,
  onClose,
  onChanged,
  showToast,
}: CategoryManagerDialogProps) {
  const [items, setItems] = useState<CategoryDef[]>(categories);
  const [newLabel, setNewLabel] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setItems(categories);
    setNewLabel('');
    setAddError(null);
    setAdding(false);
    setEditingKey(null);
    setEditLabel('');
    setEditError(null);
    setSavingKey(null);
    setDeletingKey(null);
    setDeleteError(null);
    // Refresh local rows only when the dialog opens; CRUD calls below update items directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const busy = adding || savingKey !== null || deletingKey !== null;
  const usageOf = (key: string) => usageCounts[key] ?? 0;

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const label = newLabel.trim().replace(/\s+/g, ' ');
    if (!label) {
      setAddError('请输入分类名称');
      return;
    }
    if (label.length > MAX_CATEGORY_LABEL_LENGTH) {
      setAddError(`分类名称不能超过 ${MAX_CATEGORY_LABEL_LENGTH} 个字符`);
      return;
    }
    if (items.some((category) => normalizeLabel(category.label) === normalizeLabel(label))) {
      setAddError('分类名称已存在，请换一个名称');
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      const fresh = await db.createCategory(label);
      setItems(fresh);
      setNewLabel('');
      onChanged();
      showToast(`已添加分类“${label}”`);
    } catch (error) {
      setAddError(messageOf(error, '添加分类失败，请重试'));
    } finally {
      setAdding(false);
    }
  }

  function startRename(category: CategoryDef) {
    if (busy) return;
    setEditingKey(category.key);
    setEditLabel(category.label);
    setEditError(null);
    setDeleteError(null);
  }

  function cancelRename() {
    if (savingKey !== null) return;
    setEditingKey(null);
    setEditLabel('');
    setEditError(null);
  }

  async function saveRename(category: CategoryDef) {
    if (busy) return;
    const label = editLabel.trim().replace(/\s+/g, ' ');
    if (!label) {
      setEditError('请输入分类名称');
      return;
    }
    if (label.length > MAX_CATEGORY_LABEL_LENGTH) {
      setEditError(`分类名称不能超过 ${MAX_CATEGORY_LABEL_LENGTH} 个字符`);
      return;
    }
    if (label === category.label) {
      cancelRename();
      return;
    }
    if (items.some((item) => item.key !== category.key && normalizeLabel(item.label) === normalizeLabel(label))) {
      setEditError('分类名称已存在，请换一个名称');
      return;
    }
    setSavingKey(category.key);
    setEditError(null);
    try {
      const fresh = await db.renameCategory(category.key, label);
      setItems(fresh);
      setEditingKey(null);
      setEditLabel('');
      onChanged();
      showToast(`分类已重命名为“${label}”`);
    } catch (error) {
      setEditError(messageOf(error, '重命名失败，请重试'));
    } finally {
      setSavingKey(null);
    }
  }

  async function handleDelete(category: CategoryDef) {
    if (busy || category.builtin || usageOf(category.key) > 0) return;
    setDeletingKey(category.key);
    setDeleteError(null);
    try {
      const fresh = await db.deleteCategory(category.key);
      setItems(fresh);
      if (editingKey === category.key) cancelRename();
      onChanged();
      showToast(`已删除分类“${category.label}”`);
    } catch (error) {
      setDeleteError(messageOf(error, '删除分类失败，请重试'));
      onChanged();
    } finally {
      setDeletingKey(null);
    }
  }

  return (
    <SheetDialog
      open={open}
      title="管理分类"
      eyebrow="分类"
      subtitle="内置类别可以重命名，但不能删除；自定义分类没有物料使用时可删除。"
      size="md"
      dismissible={!busy}
      hideClose={busy}
      onClose={() => {
        if (!busy) onClose();
      }}
      testId="category-manager-dialog"
      footer={
        <div className="dialog-actions">
          <button type="button" className="btn primary" onClick={onClose} disabled={busy} data-testid="category-manager-done">
            完成
          </button>
        </div>
      }
    >
      <div className="category-manager">
        <form className="category-add-form" onSubmit={handleAdd} noValidate>
          <label className="field-label" htmlFor="category-new-label">
            添加自定义分类
          </label>
          <div className="category-add-row">
            <input
              id="category-new-label"
              className={`input${addError ? ' has-error' : ''}`}
              value={newLabel}
              onChange={(event) => {
                setNewLabel(event.target.value);
                setAddError(null);
              }}
              placeholder="如：二极管、连接器、传感器"
              autoComplete="off"
              maxLength={MAX_CATEGORY_LABEL_LENGTH}
              disabled={busy}
              aria-invalid={addError ? true : undefined}
              aria-describedby={addError ? 'category-add-error' : undefined}
            />
            <button type="submit" className="btn primary category-add-button" disabled={busy} data-testid="add-category">
              <Plus size={17} />
              {adding ? '添加中…' : '添加'}
            </button>
          </div>
          {addError ? (
            <p className="field-error" id="category-add-error" role="alert">
              {addError}
            </p>
          ) : (
            <p className="field-hint">自定义分类没有专属扩展字段，用名称作为主规格；例如“二极管”“连接器”。</p>
          )}
        </form>

        {deleteError ? (
          <p className="form-banner error category-delete-error" role="alert">
            {deleteError}
          </p>
        ) : null}

        <ul className="category-list">
          {items.map((category) => {
            const usage = usageOf(category.key);
            const editing = editingKey === category.key;
            const saving = savingKey === category.key;
            const deleteDisabled = category.builtin || usage > 0 || busy;
            const deleteTitle = category.builtin
              ? '内置类别不可删除，可以重命名它'
              : usage > 0
                ? `还有 ${usage} 条物料使用，请先更改这些物料的分类`
                : '删除这个分类';
            return (
              <li
                key={category.key}
                className={`category-item${editing ? ' is-editing' : ''}`}
                data-testid={`category-item-${category.key}`}
              >
                <span className={`category-item-swatch tone-${categoryToneFor(category.key)}`} aria-hidden="true">
                  <Tag size={15} />
                </span>
                <div className="category-item-main">
                  {editing ? (
                    <div className="category-edit-block">
                      <input
                        className={`input category-edit-input${editError ? ' has-error' : ''}`}
                        value={editLabel}
                        onChange={(event) => {
                          setEditLabel(event.target.value);
                          setEditError(null);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void saveRename(category);
                          } else if (event.key === 'Escape') {
                            event.preventDefault();
                            cancelRename();
                          }
                        }}
                        maxLength={MAX_CATEGORY_LABEL_LENGTH}
                        autoFocus
                        disabled={saving}
                        aria-label={`重命名 ${category.label}`}
                        aria-invalid={editError ? true : undefined}
                        data-testid={`category-rename-input-${category.key}`}
                      />
                      {editError ? (
                        <p className="field-error" role="alert">
                          {editError}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <div className="category-item-name">
                      <strong>{category.label}</strong>
                      {category.builtin ? <span className="category-builtin-badge">内置</span> : null}
                    </div>
                  )}
                  <span className="category-item-meta">
                    {usage > 0 ? `${usage} 条物料` : '暂无物料'}
                    {editing ? ' · 改名后物料仍保留在这个分类' : ''}
                  </span>
                </div>
                <div className="category-item-actions">
                  {editing ? (
                    <>
                      <button
                        type="button"
                        className="btn small primary"
                        onClick={() => void saveRename(category)}
                        disabled={busy}
                        data-testid={`category-rename-save-${category.key}`}
                      >
                        {saving ? '保存中…' : '保存'}
                      </button>
                      <button type="button" className="btn small secondary" onClick={cancelRename} disabled={busy}>
                        取消
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="icon-button category-icon-button"
                        onClick={() => startRename(category)}
                        disabled={busy}
                        aria-label={`重命名 ${category.label}`}
                        title="重命名"
                        data-testid={`category-rename-${category.key}`}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-button category-icon-button is-danger"
                        onClick={() => void handleDelete(category)}
                        disabled={deleteDisabled}
                        aria-label={`删除 ${category.label}`}
                        title={deleteTitle}
                        data-testid={`category-delete-${category.key}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <p className="dialog-hint">
          重命名内置类别不会改变它的专属字段；自定义分类没有专属字段，使用名称作主规格。删除只影响分类选项，不会删除任何物料。
        </p>
      </div>
    </SheetDialog>
  );
}
