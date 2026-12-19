import { AlertTriangle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  EXTENSION_FIELDS,
  UNITS,
  type CategoryDef,
  type FilterOptions,
  type Material,
  type MaterialFieldKey,
  type RawMaterialInput,
} from '../types';
import { DbRequestError, db, messageOf } from '../db/client';
import {
  categoryFromText,
  categoryMetaFor,
  emptyRawMaterial,
  inputFromMaterial,
  rawFromMaterial,
  validateMaterialInput,
  type ValidationErrors,
} from '../lib/material';
import { SheetDialog } from './SheetDialog';

interface MaterialFormDialogProps {
  open: boolean;
  material: Material | null;
  categories: CategoryDef[];
  options: FilterOptions;
  onClose: () => void;
  onSaved: (material: Material, mode: 'create' | 'edit') => void;
}

const BASE_PACKAGES = ['0402', '0603', '0805', '1206', 'SOT-23', '直插'];

function initialValues(material: Material | null): RawMaterialInput {
  if (material) return rawFromMaterial(inputFromMaterial(material));
  const blank = emptyRawMaterial();
  blank.quantity = '1';
  return blank;
}

export function MaterialFormDialog({ open, material, categories, options, onClose, onSaved }: MaterialFormDialogProps) {
  const isEdit = material !== null;
  const [values, setValues] = useState<RawMaterialInput>(() => initialValues(material));
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValues(initialValues(material));
    setErrors({});
    setSubmitError(null);
    setSaving(false);
  }, [open, material]);

  const category = categoryFromText(values.category, categories) ?? 'resistor';
  const meta = categoryMetaFor(category, categories);

  function focusField(field: MaterialFieldKey) {
    window.requestAnimationFrame(() => {
      const element = document.getElementById(`material-field-${field}`) as HTMLElement | null;
      element?.focus();
    });
  }

  function clearFieldError(field: MaterialFieldKey) {
    setErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
    setSubmitError(null);
  }

  function changeField(field: MaterialFieldKey, value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
    clearFieldError(field);
  }

  function changeCategory(nextCategory: string) {
    if (nextCategory === category) return;
    const next = { ...values, category: nextCategory } as RawMaterialInput;
    // Category switches intentionally discard every extension value from the old category.
    for (const field of EXTENSION_FIELDS) next[field] = '';
    setValues(next);
    setErrors({});
    setSubmitError(null);
  }

  function invalidProps(field: MaterialFieldKey) {
    if (!errors[field]) return {};
    return { 'aria-invalid': true as const, 'aria-describedby': `material-error-${field}` };
  }

  function fieldError(field: MaterialFieldKey) {
    const message = errors[field];
    if (!message) return null;
    return (
      <p className="field-error" id={`material-error-${field}`} role="alert">
        {message}
      </p>
    );
  }

  const packageSuggestions = Array.from(new Set([...BASE_PACKAGES, ...options.packages])).slice(0, 10);
  const locationSuggestions = options.locations.slice(0, 6);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const validation = validateMaterialInput(values, { categories });
    if (!validation.value) {
      setErrors(validation.errors);
      setSubmitError('请检查标记的字段后再保存。');
      const firstField = (Object.keys(validation.errors) as MaterialFieldKey[])[0];
      if (firstField) focusField(firstField);
      return;
    }

    setSaving(true);
    setSubmitError(null);
    try {
      const input = validation.value;
      const saved = material ? await db.updateMaterial(material.id, input) : await db.createMaterial(input);
      onSaved(saved, isEdit ? 'edit' : 'create');
    } catch (error) {
      const message = messageOf(error, '保存失败，请重试');
      if (error instanceof DbRequestError && error.code === 'DUPLICATE_CODE') {
        setErrors((previous) => ({ ...previous, code: message }));
        focusField('code');
      } else if (error instanceof DbRequestError && error.code === 'NOT_FOUND') {
        setSubmitError(`${message}。请关闭后刷新列表再试。`);
      } else {
        setSubmitError(message);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <SheetDialog
      open={open}
      title={isEdit ? '编辑物料' : '新增物料'}
      eyebrow={isEdit ? `编辑 · ${material.code}` : '录入新库存'}
      subtitle={isEdit ? '修改会立即保存到本机 SQLite 数据库。' : '带 * 的字段必填，其他信息可以之后补充。'}
      size="lg"
      dismissible={false}
      hideClose={saving}
      onClose={() => {
        if (!saving) onClose();
      }}
      testId="material-form-dialog"
      footer={
        <div className="dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button
            type="submit"
            form="material-form"
            className="btn primary"
            disabled={saving}
            data-testid="save-material"
          >
            {saving ? '保存中…' : isEdit ? '保存修改' : '保存物料'}
          </button>
        </div>
      }
    >
      <form id="material-form" className="material-form" onSubmit={handleSubmit} noValidate>
        {submitError ? (
          <p className="form-banner error" role="alert" data-testid="form-error">
            <AlertTriangle size={17} aria-hidden="true" />
            <span>{submitError}</span>
          </p>
        ) : null}

        <section className="form-section" aria-labelledby="form-section-basic">
          <h3 id="form-section-basic">基本信息</h3>
          <div className="form-grid cols-2">
            <div className="field">
              <label className="field-label" htmlFor="material-field-code">
                物料编码<span className="req">*</span>
              </label>
              <input
                id="material-field-code"
                className={`input mono${errors.code ? ' has-error' : ''}`}
                value={values.code}
                onChange={(event) => changeField('code', event.target.value)}
                placeholder="如 R-0402-10K"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={64}
                autoFocus
                {...invalidProps('code')}
              />
              {errors.code ? (
                fieldError('code')
              ) : (
                <p className="field-hint">唯一标识，英文不区分大小写，可随时修改。</p>
              )}
            </div>
            <div className="field">
              <label className="field-label" htmlFor="material-field-name">
                名称<span className="req">*</span>
              </label>
              <input
                id="material-field-name"
                className={`input${errors.name ? ' has-error' : ''}`}
                value={values.name}
                onChange={(event) => changeField('name', event.target.value)}
                placeholder="如 10kΩ 贴片电阻"
                autoComplete="off"
                maxLength={120}
                {...invalidProps('name')}
              />
              {fieldError('name')}
            </div>
          </div>

          <div className="field">
            <span className="field-label" id="material-category-label">
              类别<span className="req">*</span>
            </span>
            <div className="category-options" role="group" aria-labelledby="material-category-label">
              {categories.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`category-option${category === item.key ? ' is-active' : ''}`}
                  aria-pressed={category === item.key}
                  onClick={() => changeCategory(item.key)}
                  data-testid={`form-category-${item.key}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {fieldError('category')}
            <p className="field-hint">切换类别会清空旧类别的专属参数；自定义分类没有专属参数。</p>
          </div>

          <div className="extension-panel" data-testid="extension-panel">
            {meta.extFields.length > 0 ? (
              <>
                <div className="extension-heading">
                  <strong>{meta.label}参数</strong>
                  <span>按类别动态显示</span>
                </div>
                <div className="form-grid cols-3">
                  {meta.extFields.map((field) => (
                    <div className="field" key={field.key}>
                      <label className="field-label" htmlFor={`material-field-${field.key}`}>
                        {field.label}
                      </label>
                      <input
                        id={`material-field-${field.key}`}
                        className={`input${errors[field.key] ? ' has-error' : ''}`}
                        value={values[field.key]}
                        onChange={(event) => changeField(field.key, event.target.value)}
                        placeholder={field.placeholder}
                        autoComplete="off"
                        maxLength={120}
                        {...invalidProps(field.key)}
                      />
                      {fieldError(field.key)}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="extension-empty">“{meta.label}”类别没有专属扩展字段，填写名称、封装和位置即可。</p>
            )}
          </div>
        </section>

        <section className="form-section" aria-labelledby="form-section-storage">
          <h3 id="form-section-storage">封装与存放</h3>
          <div className="form-grid cols-2">
            <div className="field">
              <label className="field-label" htmlFor="material-field-package">
                封装类型
              </label>
              <input
                id="material-field-package"
                className="input"
                value={values.package}
                onChange={(event) => changeField('package', event.target.value)}
                placeholder="如 0402、SOT-23、直插"
                list="package-suggestion-list"
                autoComplete="off"
                maxLength={64}
              />
              <datalist id="package-suggestion-list">
                {packageSuggestions.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
              <div className="suggestion-chips" aria-label="选择常用封装">
                {packageSuggestions.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={`suggestion-chip${values.package === item ? ' is-active' : ''}`}
                    onClick={() => changeField('package', item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="material-field-location">
                存放位置
              </label>
              <input
                id="material-field-location"
                className="input"
                value={values.location}
                onChange={(event) => changeField('location', event.target.value)}
                placeholder="如 A柜-3层-2盒"
                autoComplete="off"
                maxLength={120}
              />
              {locationSuggestions.length > 0 ? (
                <div className="suggestion-chips" aria-label="选择已有存放位置">
                  {locationSuggestions.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={`suggestion-chip${values.location === item ? ' is-active' : ''}`}
                      onClick={() => changeField('location', item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="material-field-purchaseSource">
              购买来源
              <span className="optional">选填</span>
            </label>
            <input
              id="material-field-purchaseSource"
              className="input"
              value={values.purchaseSource}
              onChange={(event) => changeField('purchaseSource', event.target.value)}
              placeholder="如 立创商城 C25804、淘宝、拆机"
              autoComplete="off"
              maxLength={200}
            />
          </div>
        </section>

        <section className="form-section" aria-labelledby="form-section-stock">
          <h3 id="form-section-stock">库存与提醒</h3>
          <div className="form-grid stock-grid">
            <div className="field">
              <label className="field-label" htmlFor="material-field-quantity">
                数量<span className="req">*</span>
              </label>
              <input
                id="material-field-quantity"
                className={`input${errors.quantity ? ' has-error' : ''}`}
                value={values.quantity}
                onChange={(event) => changeField('quantity', event.target.value)}
                placeholder="0"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                {...invalidProps('quantity')}
              />
              {fieldError('quantity')}
            </div>
            <div className="field">
              <label className="field-label" htmlFor="material-field-unit">
                单位<span className="req">*</span>
              </label>
              <select
                id="material-field-unit"
                className={`input${errors.unit ? ' has-error' : ''}`}
                value={values.unit}
                onChange={(event) => changeField('unit', event.target.value)}
                {...invalidProps('unit')}
              >
                {UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
              {fieldError('unit')}
            </div>
            <div className="field">
              <label className="field-label" htmlFor="material-field-minStock">
                最低库存预警值
                <span className="optional">选填</span>
              </label>
              <input
                id="material-field-minStock"
                className={`input${errors.minStock ? ' has-error' : ''}`}
                value={values.minStock}
                onChange={(event) => changeField('minStock', event.target.value)}
                placeholder="留空 = 不预警"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                {...invalidProps('minStock')}
              />
              {errors.minStock ? (
                fieldError('minStock')
              ) : (
                <p className="field-hint">数量小于或等于该值时高亮；留空不预警，填 0 表示缺货时预警。</p>
              )}
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="material-field-remark">
              备注
              <span className="optional">选填</span>
            </label>
            <textarea
              id="material-field-remark"
              className="input textarea"
              value={values.remark}
              onChange={(event) => changeField('remark', event.target.value)}
              placeholder="用途、替代料、批次等，可留空"
              rows={3}
              maxLength={1000}
            />
          </div>
        </section>
      </form>
    </SheetDialog>
  );
}
