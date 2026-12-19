import {
  AlertTriangle,
  ChevronRight,
  Layers,
  MapPin,
  Minus,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { MAX_QUANTITY, type CategoryDef, type Material } from '../types';
import { categoryMetaFor, categoryToneFor, formatExtSummary, isLowStock } from '../lib/material';
import { formatNumber } from '../lib/format';

interface MaterialCardProps {
  material: Material;
  categories: CategoryDef[];
  adjusting: boolean;
  onEdit: (material: Material) => void;
  onDelete: (material: Material) => void;
  onAdjust: (material: Material, delta: number) => void;
}

export function MaterialCard({ material, categories, adjusting, onEdit, onDelete, onAdjust }: MaterialCardProps) {
  const low = isLowStock(material);
  const meta = categoryMetaFor(material.category, categories);
  const tone = categoryToneFor(material.category);
  const specs = formatExtSummary(material);

  let thresholdText = '未设预警';
  if (material.minStock !== null) {
    if (low) {
      thresholdText =
        material.quantity === 0
          ? `已缺货 · 预警值 ${formatNumber(material.minStock)}`
          : `已触及预警值 ${formatNumber(material.minStock)}`;
    } else {
      thresholdText = `预警值 ${formatNumber(material.minStock)}`;
    }
  }

  return (
    <article
      className={`material-card${low ? ' is-low' : ''}`}
      data-testid="material-card"
      data-code={material.code}
      data-low={low ? 'true' : 'false'}
    >
      <div className="card-topline">
        <span className={`category-badge cat-${material.category} tone-${tone}`}>{meta.label}</span>
        <span className="material-code" title={material.code}>
          {material.code}
        </span>
        {low ? (
          <span className="alert-badge" data-testid="alert-badge">
            <AlertTriangle size={13} strokeWidth={2.4} />
            库存预警
          </span>
        ) : null}
      </div>

      <button type="button" className="card-title-button" onClick={() => onEdit(material)} title="点击编辑物料">
        <span>{material.name}</span>
        <ChevronRight size={18} aria-hidden="true" />
      </button>

      {specs ? <p className="card-specs">{specs}</p> : null}

      <div className="card-meta">
        {material.package ? (
          <span className="meta-chip">
            <Layers size={14} aria-hidden="true" />
            {material.package}
          </span>
        ) : null}
        {material.location ? (
          <span className="meta-chip">
            <MapPin size={14} aria-hidden="true" />
            {material.location}
          </span>
        ) : null}
        {!material.package && !material.location ? <span className="meta-chip is-muted">未填写封装与位置</span> : null}
      </div>

      {material.purchaseSource ? <p className="card-source">购买来源：{material.purchaseSource}</p> : null}

      <div className="stock-row">
        <div className="stock-main">
          <span className="stock-label">当前库存</span>
          <span className="stock-value" data-testid="stock-value">
            {formatNumber(material.quantity)}
            <small>{material.unit}</small>
          </span>
        </div>
        <span className={`stock-threshold${low ? ' is-low' : ''}`}>{thresholdText}</span>
      </div>

      <div className="card-actions">
        <div className="quick-stepper" role="group" aria-label={`${material.name} 快捷库存调整`}>
          <button
            type="button"
            className="stepper-button"
            onClick={() => onAdjust(material, -1)}
            disabled={adjusting || material.quantity <= 0}
            aria-label={`${material.name} 库存减 1`}
            title="出库 1"
          >
            <Minus size={18} />
          </button>
          <span className="stepper-caption">{adjusting ? '更新中…' : '快捷调整'}</span>
          <button
            type="button"
            className="stepper-button"
            onClick={() => onAdjust(material, 1)}
            disabled={adjusting || material.quantity >= MAX_QUANTITY}
            aria-label={`${material.name} 库存加 1`}
            title="入库 1"
          >
            <Plus size={18} />
          </button>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={() => onEdit(material)}
          aria-label={`编辑 ${material.name}`}
          title="编辑"
        >
          <Pencil size={17} />
        </button>
        <button
          type="button"
          className="icon-button is-danger"
          onClick={() => onDelete(material)}
          aria-label={`删除 ${material.name}`}
          title="删除"
        >
          <Trash2 size={17} />
        </button>
      </div>
    </article>
  );
}
