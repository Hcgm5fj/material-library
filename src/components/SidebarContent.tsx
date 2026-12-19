import { AlertTriangle, Database, HardDrive, Package, X } from 'lucide-react';
import type { InventoryStats, StorageStatus } from '../types';

export type NavKey = 'all' | 'alerts' | 'data';

interface SidebarContentProps {
  active: NavKey;
  stats: InventoryStats | null;
  status: StorageStatus | null;
  onNavigate: (key: NavKey) => void;
  onClose?: () => void;
}

export function SidebarContent({ active, stats, status, onNavigate, onClose }: SidebarContentProps) {
  const memoryOnly = status?.storage === 'memory';
  return (
    <div className="sidebar-inner">
      <div className="sidebar-brand-row">
        <div className="sidebar-brand">
          <img className="brand-icon" src="/icons/icon-192.png" alt="" width={44} height={44} />
          <div>
            <div className="brand-name">物料库</div>
            <div className="brand-sub">电子元器件库存</div>
          </div>
        </div>
        {onClose ? (
          <button type="button" className="drawer-close" onClick={onClose} aria-label="关闭侧边栏">
            <X size={21} />
          </button>
        ) : null}
      </div>

      <nav className="sidebar-nav" aria-label="主导航">
        <p className="sidebar-section-label">工作台</p>
        <button
          type="button"
          className={`nav-item${active === 'all' ? ' is-active' : ''}`}
          aria-current={active === 'all' ? 'page' : undefined}
          onClick={() => onNavigate('all')}
          data-testid="nav-all"
        >
          <Package size={19} />
          <span className="nav-label">全部物料</span>
          <span className="nav-count">{stats?.total ?? '—'}</span>
        </button>
        <button
          type="button"
          className={`nav-item${active === 'alerts' ? ' is-active' : ''}`}
          aria-current={active === 'alerts' ? 'page' : undefined}
          onClick={() => onNavigate('alerts')}
          data-testid="nav-alerts"
        >
          <AlertTriangle size={19} />
          <span className="nav-label">库存预警</span>
          {stats && stats.warning > 0 ? <span className="nav-count is-warning">{stats.warning}</span> : null}
        </button>
        <button
          type="button"
          className={`nav-item${active === 'data' ? ' is-active' : ''}`}
          aria-current={active === 'data' ? 'page' : undefined}
          onClick={() => onNavigate('data')}
          data-testid="nav-data"
        >
          <Database size={19} />
          <span className="nav-label">数据管理</span>
        </button>
      </nav>

      <div className="sidebar-foot">
        <div className={`sidebar-storage${memoryOnly ? ' is-warning' : ''}`}>
          <HardDrive size={16} />
          <div>
            <strong>{memoryOnly ? '临时存储模式' : '本机存储 · 离线可用'}</strong>
            <span>{memoryOnly ? '关闭页面后数据不会保留' : 'SQLite 仅保存在这台手机'}</span>
          </div>
        </div>
        <p className="sidebar-version">物料库 v1.2 · 单人使用</p>
      </div>
    </div>
  );
}
