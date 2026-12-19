import { AlertTriangle, Check, HardDrive, Info, Menu, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DataPage } from './components/DataPage';
import { CategoryManagerDialog } from './components/CategoryManagerDialog';
import { FilterDialog, type DialogFilterValues } from './components/FilterDialog';
import { InventoryPage } from './components/InventoryPage';
import { MaterialFormDialog } from './components/MaterialFormDialog';
import { ConfirmDialog } from './components/ConfirmDialog';
import { SideDrawer } from './components/SideDrawer';
import { SidebarContent, type NavKey } from './components/SidebarContent';
import { db, messageOf } from './db/client';
import { isNativeAndroidApp } from './lib/platform';
import {
  BUILTIN_CATEGORIES,
  type InventoryFilters,
  type ListResult,
  type Material,
  type MaterialViewMode,
  type SortKey,
  type StorageStatus,
} from './types';

const DEFAULT_FILTERS: InventoryFilters = {
  search: '',
  category: 'all',
  package: '',
  location: '',
  alertsOnly: false,
  sort: 'urgent',
};

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type ToastTone = 'success' | 'error' | 'info';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

type View = 'inventory' | 'data';

const VIEW_MODE_STORAGE_KEY = 'material-library-view-mode';

function readStoredViewMode(): MaterialViewMode {
  try {
    return window.localStorage.getItem(VIEW_MODE_STORAGE_KEY) === 'thumbnail' ? 'thumbnail' : 'detail';
  } catch {
    return 'detail';
  }
}

function isStandaloneDisplay(): boolean {
  if (isNativeAndroidApp()) return true;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export default function App() {
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const [ready, setReady] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [view, setView] = useState<View>('inventory');
  const [filters, setFilters] = useState<InventoryFilters>(DEFAULT_FILTERS);
  const [viewMode, setViewMode] = useState<MaterialViewMode>(readStoredViewMode);
  const [searchText, setSearchText] = useState('');
  const [data, setData] = useState<ListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [formState, setFormState] = useState<{ open: boolean; material: Material | null }>({
    open: false,
    material: null,
  });
  const [deleteTarget, setDeleteTarget] = useState<Material | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [adjustingIds, setAdjustingIds] = useState<Set<number>>(new Set());
  const [toast, setToast] = useState<ToastState | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(isStandaloneDisplay);
  const requestSeq = useRef(0);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: ToastTone = 'success') => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    const id = Date.now();
    setToast({ id, message, tone });
    toastTimer.current = window.setTimeout(
      () => {
        setToast((current) => (current?.id === id ? null : current));
      },
      tone === 'error' ? 5200 : 3400,
    );
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  // 1) Open the local SQLite database (seed on first run only).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await db.init();
        if (!cancelled) {
          setStatus(result);
          setReady(true);
        }
      } catch (error) {
        if (!cancelled) setFatalError(messageOf(error, '无法打开本机物料库，请重新加载页面重试'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = useCallback(() => setRefreshTick((value) => value + 1), []);

  // If a custom category is deleted while it is selected as a filter, fall back to "全部".
  useEffect(() => {
    if (!data || filters.category === 'all') return;
    if (!data.categories.some((category) => category.key === filters.category)) {
      setFilters((previous) => (previous.category === filters.category ? { ...previous, category: 'all' } : previous));
    }
  }, [data, filters.category]);

  // 2) Debounce typing before it becomes part of the SQLite search query.
  useEffect(() => {
    if (searchText === filters.search) return;
    const timer = window.setTimeout(() => {
      setFilters((previous) => (previous.search === searchText ? previous : { ...previous, search: searchText }));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchText, filters.search]);

  // 3) Load the filtered list, all-time stats, filter options and category counts.
  useEffect(() => {
    if (!ready) return;
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setLoading(true);
    db.listMaterials(filters)
      .then((result) => {
        if (requestSeq.current !== seq) return;
        setData(result);
        setLoadError(null);
      })
      .catch((error) => {
        if (requestSeq.current !== seq) return;
        setLoadError(messageOf(error, '读取物料列表失败，请重试'));
      })
      .finally(() => {
        if (requestSeq.current === seq) setLoading(false);
      });
  }, [ready, filters, refreshTick]);

  // 4) If another tab or installed window changes the database, refresh this view.
  useEffect(() => {
    if (!ready) return;
    const unsubscribe = db.subscribeToOtherTabs(refresh);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ready, refresh]);

  // 5) Capture Chrome's install prompt when the PWA meets the install criteria.
  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
    };
    const media = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = () => setIsStandalone(isStandaloneDisplay());
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    media.addEventListener?.('change', onDisplayModeChange);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      media.removeEventListener?.('change', onDisplayModeChange);
    };
  }, []);

  const activeNav: NavKey = view === 'data' ? 'data' : filters.alertsOnly ? 'alerts' : 'all';

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function navigate(key: NavKey) {
    setDrawerOpen(false);
    scrollToTop();
    if (key === 'data') {
      setView('data');
      return;
    }
    setView('inventory');
    setSearchText('');
    setFilters(key === 'alerts' ? { ...DEFAULT_FILTERS, alertsOnly: true } : DEFAULT_FILTERS);
  }

  function showAlerts() {
    scrollToTop();
    setView('inventory');
    setSearchText('');
    setFilters({ ...DEFAULT_FILTERS, alertsOnly: true });
  }

  function changeCategory(category: InventoryFilters['category']) {
    setFilters((previous) => ({ ...previous, category }));
  }

  function removeFilter(key: 'package' | 'location' | 'alertsOnly') {
    setFilters((previous) => ({
      ...previous,
      [key]: key === 'alertsOnly' ? false : '',
    }));
  }

  function resetAllFilters() {
    setSearchText('');
    setFilters(DEFAULT_FILTERS);
  }

  function applyFilters(values: DialogFilterValues) {
    setFilters((previous) => ({ ...previous, ...values }));
    setFilterOpen(false);
  }

  function changeViewMode(mode: MaterialViewMode) {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // The view toggle still works for this session if the preference cannot be saved.
    }
  }

  function openCreateForm() {
    setFormState({ open: true, material: null });
  }

  function openEditForm(material: Material) {
    setFormState({ open: true, material });
  }

  function closeForm() {
    setFormState((previous) => ({ ...previous, open: false }));
  }

  function handleSaved(saved: Material, mode: 'create' | 'edit') {
    setFormState({ open: false, material: null });
    refresh();
    showToast(mode === 'create' ? `已新增「${saved.name}」` : `已保存「${saved.name}」`);
  }

  function openDeleteDialog(material: Material) {
    setDeleteError(null);
    setDeleteTarget(material);
  }

  function closeDeleteDialog() {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const name = deleteTarget.name;
      await db.deleteMaterial(deleteTarget.id);
      setDeleteTarget(null);
      refresh();
      showToast(`已删除「${name}」`);
    } catch (error) {
      setDeleteError(messageOf(error, '删除失败，请重试'));
    } finally {
      setDeleting(false);
    }
  }

  async function adjustStock(material: Material, delta: number) {
    if (adjustingIds.has(material.id)) return;
    setAdjustingIds((previous) => new Set(previous).add(material.id));
    try {
      const updated = await db.adjustQuantity(material.id, delta);
      refresh();
      showToast(
        `「${updated.name}」${delta > 0 ? '入库 +1' : '出库 −1'}，现有 ${updated.quantity} ${updated.unit}`,
        'success',
      );
    } catch (error) {
      showToast(messageOf(error, '库存调整失败，请重试'), 'error');
    } finally {
      setAdjustingIds((previous) => {
        const next = new Set(previous);
        next.delete(material.id);
        return next;
      });
    }
  }

  async function installApp() {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === 'accepted') showToast('正在添加到主屏幕，请在系统提示中确认', 'info');
    } catch {
      showToast('没有完成安装，可以使用浏览器菜单中的“安装应用”', 'info');
    }
  }

  if (!ready && !fatalError) {
    return (
      <div className="boot-screen">
        <img className="boot-icon" src="/icons/icon-192.png" alt="" width={72} height={72} />
        <p className="page-eyebrow">电子元器件库存</p>
        <h1>物料库</h1>
        <div className="boot-spinner" aria-hidden="true" />
        <p className="boot-text" role="status">
          正在打开本机 SQLite 物料库…
        </p>
      </div>
    );
  }

  if (fatalError) {
    return (
      <div className="boot-screen is-error">
        <div className="boot-error-icon" aria-hidden="true">
          <AlertTriangle size={30} />
        </div>
        <p className="page-eyebrow">物料库</p>
        <h1>暂时无法打开物料库</h1>
        <p className="boot-text" role="alert">
          {fatalError}
        </p>
        <button type="button" className="btn primary" onClick={() => window.location.reload()}>
          <RefreshCw size={17} />
          重新加载
        </button>
        <p className="boot-footnote">如果反复失败，请确认浏览器允许本站保存数据，或换用较新的 Chrome / Edge 浏览器。</p>
      </div>
    );
  }

  const pageLabel = view === 'data' ? '数据管理' : filters.alertsOnly ? '库存预警' : '全部物料';
  const filterValues: DialogFilterValues = {
    package: filters.package,
    location: filters.location,
    alertsOnly: filters.alertsOnly,
    sort: filters.sort as SortKey,
  };

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        跳到主要内容
      </a>

      <aside className="desktop-sidebar" aria-label="物料库侧边栏">
        <SidebarContent active={activeNav} stats={data?.stats ?? null} status={status} onNavigate={navigate} />
      </aside>

      <div className="app-main">
        <header className="mobile-topbar">
          <button
            type="button"
            className="topbar-menu"
            onClick={() => setDrawerOpen(true)}
            aria-label="打开侧边栏"
            data-testid="open-menu"
          >
            <Menu size={23} />
          </button>
          <img className="topbar-logo" src="/icons/icon-192.png" alt="" width={30} height={30} />
          <span className="topbar-title">物料库</span>
          <span className="topbar-divider" aria-hidden="true" />
          <span className="topbar-page">{pageLabel}</span>
          <span className="topbar-chip" title="数据保存在这台手机，离线也能使用">
            <HardDrive size={13} />
            本机
          </span>
        </header>

        <main className="page-container" id="main-content">
          {view === 'inventory' ? (
            <InventoryPage
              data={data}
              filters={filters}
              viewMode={viewMode}
              searchText={searchText}
              loading={loading}
              loadError={loadError}
              adjustingIds={adjustingIds}
              onSearchChange={setSearchText}
              onCategoryChange={changeCategory}
              onViewModeChange={changeViewMode}
              onManageCategories={() => setCategoryManagerOpen(true)}
              onOpenFilters={() => setFilterOpen(true)}
              onRemoveFilter={removeFilter}
              onResetAllFilters={resetAllFilters}
              onShowAlerts={showAlerts}
              onRetry={refresh}
              onAdd={openCreateForm}
              onEdit={openEditForm}
              onDelete={openDeleteDialog}
              onAdjust={adjustStock}
            />
          ) : (
            <DataPage
              status={status as StorageStatus}
              totalCount={data?.stats.total ?? 0}
              warningCount={data?.stats.warning ?? 0}
              canInstall={Boolean(installPrompt)}
              isStandalone={isStandalone}
              onInstall={installApp}
              onDataChanged={refresh}
              showToast={showToast}
            />
          )}
        </main>
      </div>

      <SideDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <SidebarContent
          active={activeNav}
          stats={data?.stats ?? null}
          status={status}
          onNavigate={navigate}
          onClose={() => setDrawerOpen(false)}
        />
      </SideDrawer>

      <FilterDialog
        open={filterOpen}
        values={filterValues}
        options={data?.filterOptions ?? { packages: [], locations: [] }}
        onApply={applyFilters}
        onClose={() => setFilterOpen(false)}
      />

      <CategoryManagerDialog
        open={categoryManagerOpen}
        categories={data?.categories ?? BUILTIN_CATEGORIES}
        usageCounts={data?.stats.categories ?? {}}
        onClose={() => setCategoryManagerOpen(false)}
        onChanged={refresh}
        showToast={showToast}
      />

      <MaterialFormDialog
        open={formState.open}
        material={formState.material}
        categories={data?.categories ?? BUILTIN_CATEGORIES}
        options={data?.filterOptions ?? { packages: [], locations: [] }}
        onClose={closeForm}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="删除这条物料？"
        confirmLabel="删除物料"
        tone="danger"
        busy={deleting}
        error={deleteError}
        onConfirm={confirmDelete}
        onClose={closeDeleteDialog}
        testId="delete-dialog"
      >
        {deleteTarget ? (
          <>
            <p>
              确定要删除 <strong>{deleteTarget.name}</strong>（<span className="mono">{deleteTarget.code}</span>）吗？
            </p>
            <p className="dialog-hint">删除后无法撤销。建议定期在“数据管理”中导出备份。</p>
          </>
        ) : null}
      </ConfirmDialog>

      {toast ? (
        <div className="toast-region" aria-live="polite" aria-atomic="true">
          <div className={`toast toast-${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'} key={toast.id}>
            {toast.tone === 'success' ? <Check size={17} /> : toast.tone === 'error' ? <AlertTriangle size={17} /> : <Info size={17} />}
            <span>{toast.message}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
