import {
  AlertTriangle,
  ChevronRight,
  LayoutGrid,
  List,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { BUILTIN_CATEGORIES, type Category, type InventoryFilters, type ListResult, type Material, type MaterialViewMode } from '../types';
import { SORT_LABELS } from './FilterDialog';
import { MaterialCard } from './MaterialCard';
import { MaterialThumbnailCard } from './MaterialThumbnailCard';

interface InventoryPageProps {
  data: ListResult | null;
  filters: InventoryFilters;
  viewMode: MaterialViewMode;
  searchText: string;
  loading: boolean;
  loadError: string | null;
  adjustingIds: Set<number>;
  onSearchChange: (value: string) => void;
  onCategoryChange: (category: Category | 'all') => void;
  onViewModeChange: (mode: MaterialViewMode) => void;
  onManageCategories: () => void;
  onOpenFilters: () => void;
  onRemoveFilter: (key: 'package' | 'location' | 'alertsOnly') => void;
  onResetAllFilters: () => void;
  onShowAlerts: () => void;
  onRetry: () => void;
  onAdd: () => void;
  onEdit: (material: Material) => void;
  onDelete: (material: Material) => void;
  onAdjust: (material: Material, delta: number) => void;
}

export function InventoryPage({
  data,
  filters,
  viewMode,
  searchText,
  loading,
  loadError,
  adjustingIds,
  onSearchChange,
  onCategoryChange,
  onViewModeChange,
  onManageCategories,
  onOpenFilters,
  onRemoveFilter,
  onResetAllFilters,
  onShowAlerts,
  onRetry,
  onAdd,
  onEdit,
  onDelete,
  onAdjust,
}: InventoryPageProps) {
  const stats = data?.stats ?? null;
  const items = data?.items ?? [];
  const alertMode = filters.alertsOnly;
  const title = alertMode ? '库存预警' : '全部物料';
  const subtitle = !stats
    ? '正在读取本机 SQLite 物料库…'
    : alertMode
      ? `数量小于或等于预警值的物料集中显示在这里，当前共 ${stats.warning} 项。`
      : stats.warning > 0
        ? `共 ${stats.total} 种物料，其中 ${stats.warning} 种需要补货。`
        : `共 ${stats.total} 种物料，库存状态平稳。`;

  const extraFilterCount = (filters.package ? 1 : 0) + (filters.location ? 1 : 0) + (filters.alertsOnly ? 1 : 0);
  const hasExtraFilters = Boolean(filters.package || filters.location || filters.alertsOnly);
  const hasAnyCondition =
    hasExtraFilters ||
    filters.category !== 'all' ||
    Boolean(searchText.trim()) ||
    Boolean(filters.search.trim()) ||
    filters.sort !== 'urgent';
  const hasVisibleConditions =
    hasExtraFilters || filters.category !== 'all' || Boolean(searchText.trim()) || filters.sort !== 'urgent';

  const categories = data?.categories ?? BUILTIN_CATEGORIES;
  const categoryChips: Array<{ key: Category | 'all'; label: string; count: number }> = [
    { key: 'all', label: '全部', count: stats?.total ?? 0 },
    ...categories.map((category) => ({
      key: category.key,
      label: category.label,
      count: stats?.categories[category.key] ?? 0,
    })),
  ];

  return (
    <div className="inventory-page">
      <header className="page-header">
        <div className="page-heading">
          <p className="page-eyebrow">{alertMode ? '需要补货的物料' : '手机里的元器件仓库'}</p>
          <h1>{title}</h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>
        <button type="button" className="btn primary desktop-add-button" onClick={onAdd} data-testid="add-material">
          <Plus size={19} strokeWidth={2.4} />
          新增物料
        </button>
      </header>

      {stats && stats.warning > 0 && !alertMode ? (
        <button type="button" className="alert-banner" onClick={onShowAlerts} data-testid="alert-banner">
          <span className="alert-banner-icon" aria-hidden="true">
            <AlertTriangle size={21} />
          </span>
          <span className="alert-banner-copy">
            <strong>{stats.warning} 种物料需要补货</strong>
            <small>数量已小于或等于预警值</small>
          </span>
          <span className="alert-banner-action">
            查看预警
            <ChevronRight size={16} />
          </span>
        </button>
      ) : null}

      <div className="search-toolbar">
        <div className="search-field">
          <Search size={19} className="search-field-icon" aria-hidden="true" />
          <label htmlFor="material-search" className="sr-only">
            搜索物料名称或编码
          </label>
          <input
            id="material-search"
            type="search"
            value={searchText}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="搜索名称或物料编码"
            autoComplete="off"
            enterKeyHint="search"
            data-testid="material-search"
          />
          {searchText ? (
            <button type="button" className="search-clear" onClick={() => onSearchChange('')} aria-label="清空搜索">
              <X size={17} />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className={`filter-trigger${extraFilterCount > 0 ? ' has-filters' : ''}`}
          onClick={onOpenFilters}
          aria-label="打开筛选与排序"
          data-testid="open-filters"
        >
          <SlidersHorizontal size={18} />
          <span>筛选</span>
          {extraFilterCount > 0 ? <span className="filter-count">{extraFilterCount}</span> : null}
        </button>
      </div>

      <div className="category-chips" role="group" aria-label="按类别筛选">
        {categoryChips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            className={`category-chip${filters.category === chip.key ? ' is-active' : ''}`}
            aria-pressed={filters.category === chip.key}
            onClick={() => onCategoryChange(chip.key)}
            data-testid={`category-chip-${chip.key}`}
          >
            <span>{chip.label}</span>
            <span className="category-chip-count">{chip.count}</span>
          </button>
        ))}
      </div>

      {hasExtraFilters ? (
        <div className="active-filter-row" aria-label="已启用的筛选条件">
          {filters.package ? (
            <button type="button" className="filter-chip" onClick={() => onRemoveFilter('package')}>
              封装 · {filters.package}
              <X size={14} />
            </button>
          ) : null}
          {filters.location ? (
            <button type="button" className="filter-chip" onClick={() => onRemoveFilter('location')}>
              位置 · {filters.location}
              <X size={14} />
            </button>
          ) : null}
          {filters.alertsOnly ? (
            <button type="button" className="filter-chip" onClick={() => onRemoveFilter('alertsOnly')}>
              只看库存预警
              <X size={14} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="result-row">
        <div className="result-meta">
          <p data-testid="result-summary" aria-live="polite">
            {data ? (
              <>
                找到 <strong>{data.totalMatched}</strong> 条
                {hasAnyCondition && stats ? `（共 ${stats.total} 种）` : ''}
                <span className="result-sort">· {SORT_LABELS[filters.sort]}</span>
              </>
            ) : (
              '正在加载物料…'
            )}
          </p>
          {hasVisibleConditions ? (
            <button type="button" className="clear-filters-link" onClick={onResetAllFilters} data-testid="reset-all-filters">
              重置全部
            </button>
          ) : null}
        </div>
        <div className="view-switch" role="group" aria-label="物料显示方式">
          <button
            type="button"
            className={`view-switch-button${viewMode === 'thumbnail' ? ' is-active' : ''}`}
            aria-pressed={viewMode === 'thumbnail'}
            aria-label="缩略视图"
            title="缩略视图：双列紧凑卡片"
            onClick={() => onViewModeChange('thumbnail')}
            data-testid="view-thumbnail"
          >
            <LayoutGrid size={15} aria-hidden="true" />
            <span className="view-switch-label">缩略</span>
          </button>
          <button
            type="button"
            className={`view-switch-button${viewMode === 'detail' ? ' is-active' : ''}`}
            aria-pressed={viewMode === 'detail'}
            aria-label="详细视图"
            title="详细视图：完整信息卡片"
            onClick={() => onViewModeChange('detail')}
            data-testid="view-detail"
          >
            <List size={15} aria-hidden="true" />
            <span className="view-switch-label">详细</span>
          </button>
          <span className="view-switch-divider" aria-hidden="true" />
          <button
            type="button"
            className="view-switch-button view-manage-button"
            onClick={onManageCategories}
            aria-label="管理分类"
            title="添加、重命名或删除分类"
            data-testid="manage-categories"
          >
            <Settings2 size={15} aria-hidden="true" />
            <span className="view-switch-label">分类</span>
          </button>
        </div>
      </div>

      {loadError ? (
        <div className="inline-error" role="alert">
          <span>{loadError}</span>
          <button type="button" className="btn small secondary" onClick={onRetry}>
            <RefreshCw size={15} />
            重试
          </button>
        </div>
      ) : null}

      {!data && loading ? (
        <div className="materials-grid" aria-hidden="true">
          {[0, 1, 2].map((item) => (
            <div className="skeleton-card" key={item}>
              <div className="skeleton-line is-short" />
              <div className="skeleton-line is-title" />
              <div className="skeleton-line is-medium" />
              <div className="skeleton-line is-short" />
              <div className="skeleton-line is-block" />
            </div>
          ))}
        </div>
      ) : null}

      {!data && !loading && !loadError ? (
        <div className="empty-state" data-testid="empty-state">
          <div className="empty-state-art" aria-hidden="true">
            <Package size={34} />
          </div>
          <h2>正在准备物料库</h2>
          <p>请稍候片刻，稍后重试。</p>
        </div>
      ) : null}

      {data && data.stats.total === 0 && !hasAnyCondition ? (
        <div className="empty-state" data-testid="empty-state">
          <div className="empty-state-art" aria-hidden="true">
            <Package size={34} />
          </div>
          <h2>库存还是空的</h2>
          <p>从第一条物料开始记录。之后可以随时在“数据管理”里用 CSV 批量导入。</p>
          <button type="button" className="btn primary" onClick={onAdd}>
            <Plus size={18} />
            新增第一条物料
          </button>
        </div>
      ) : null}

      {data && data.stats.total > 0 && items.length === 0 ? (
        <div className="empty-state" data-testid="empty-state">
          <div className="empty-state-art" aria-hidden="true">
            <Search size={32} />
          </div>
          <h2>没有找到符合条件的物料</h2>
          <p>换个关键词，或者清除筛选条件再试试。</p>
          <button type="button" className="btn secondary" onClick={onResetAllFilters}>
            清除全部条件
          </button>
        </div>
      ) : null}

      {items.length > 0 ? (
        <div
          className={`materials-grid view-${viewMode}${loading ? ' is-refreshing' : ''}`}
          aria-busy={loading}
          data-testid="materials-grid"
          data-view={viewMode}
        >
          {items.map((material) => (
            viewMode === 'thumbnail' ? (
              <MaterialThumbnailCard
                key={material.id}
                material={material}
                categories={categories}
                adjusting={adjustingIds.has(material.id)}
                onEdit={onEdit}
                onDelete={onDelete}
                onAdjust={onAdjust}
              />
            ) : (
              <MaterialCard
                key={material.id}
                material={material}
                categories={categories}
                adjusting={adjustingIds.has(material.id)}
                onEdit={onEdit}
                onDelete={onDelete}
                onAdjust={onAdjust}
              />
            )
          ))}
        </div>
      ) : null}

      <button type="button" className="fab" onClick={onAdd} aria-label="新增物料" data-testid="fab-add">
        <Plus size={22} strokeWidth={2.5} />
        <span>新增物料</span>
      </button>
    </div>
  );
}
