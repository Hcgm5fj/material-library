import {
  AlertTriangle,
  Battery,
  Box,
  Cpu,
  MapPin,
  Minus,
  Pencil,
  Plus,
  Tag,
  Trash2,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { MAX_QUANTITY, type CategoryDef, type Material } from '../types';
import { formatNumber } from '../lib/format';
import { categoryMetaFor, categoryToneFor, formatExtSummary, isLowStock } from '../lib/material';

const CATEGORY_ICON: Record<string, LucideIcon> = {
  resistor: Zap,
  capacitor: Battery,
  module: Cpu,
  other: Box,
};

interface MaterialThumbnailCardProps {
  material: Material;
  categories: CategoryDef[];
  adjusting: boolean;
  onEdit: (material: Material) => void;
  onDelete: (material: Material) => void;
  onAdjust: (material: Material, delta: number) => void;
}

/**
 * Compact, file-manager-style tile. Tapping the tile opens the editor;
 * quick stock controls, edit and delete stay available in the footer.
 */
export function MaterialThumbnailCard({
  material,
  categories,
  adjusting,
  onEdit,
  onDelete,
  onAdjust,
}: MaterialThumbnailCardProps) {
  const low = isLowStock(material);
  const meta = categoryMetaFor(material.category, categories);
  const tone = categoryToneFor(material.category);
  const Icon = CATEGORY_ICON[material.category] ?? Tag;
  const specs = formatExtSummary(material);
  const specLine = specs || (meta.extFields.length === 0 ? material.remark || '无专属参数' : '未填写专属参数');

  return (
    <article
      className={`material-thumb${low ? ' is-low' : ''}`}
      data-testid="material-card"
      data-code={material.code}
      data-low={low ? 'true' : 'false'}
    >
      <button
        type="button"
        className="thumb-main"
        onClick={() => onEdit(material)}
        aria-label={`打开 ${material.name} 进行编辑${low ? '，库存预警' : ''}`}
        title="点击编辑物料"
      >
        <span className={`thumb-cover cat-${material.category} tone-${tone}`} aria-hidden="true">
          <span className="thumb-cover-icon">
            <Icon size={24} strokeWidth={2} />
          </span>
          <span className="thumb-cover-label">{meta.label}</span>
          {low ? (
            <span className="thumb-warn">
              <AlertTriangle size={12} strokeWidth={2.5} />
              预警
            </span>
          ) : null}
          <span className="thumb-code">{material.code}</span>
        </span>
        <span className="thumb-info">
          <strong className="thumb-name">{material.name}</strong>
          <span className="thumb-spec">{specLine}</span>
          <span className="thumb-stock-line">
            <span className="thumb-stock">
              {formatNumber(material.quantity)}
              <small>{material.unit}</small>
            </span>
            {low ? <span className="thumb-alert-text">库存预警</span> : null}
          </span>
          <span className="thumb-place">
            <MapPin size={12} aria-hidden="true" />
            <span className="thumb-place-text">{material.location || material.package || '未设置位置'}</span>
          </span>
        </span>
      </button>
      <div className="thumb-actions">
        <button
          type="button"
          className="thumb-action-btn"
          onClick={() => onAdjust(material, -1)}
          disabled={adjusting || material.quantity <= 0}
          aria-label={`${material.name} 库存减 1`}
          title="出库 1"
        >
          <Minus size={16} />
        </button>
        <button
          type="button"
          className="thumb-action-btn"
          onClick={() => onAdjust(material, 1)}
          disabled={adjusting || material.quantity >= MAX_QUANTITY}
          aria-label={`${material.name} 库存加 1`}
          title="入库 1"
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          className="thumb-action-btn"
          onClick={() => onEdit(material)}
          aria-label={`编辑 ${material.name}`}
          title="编辑"
        >
          <Pencil size={15} />
        </button>
        <button
          type="button"
          className="thumb-action-btn is-danger"
          onClick={() => onDelete(material)}
          aria-label={`删除 ${material.name}`}
          title="删除"
        >
          <Trash2 size={15} />
        </button>
      </div>
    </article>
  );
}
