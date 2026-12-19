import {
  AlertTriangle,
  Check,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Info,
  ShieldCheck,
  Smartphone,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { db, messageOf } from '../db/client';
import { decodeCsvBytes, exportMaterialsCsv, parseMaterialCsv, templateCsv } from '../lib/csv';
import {
  downloadBytes,
  downloadText,
  fileTimestamp,
  formatBytes,
  formatDateTime,
} from '../lib/format';
import { isNativeAndroidApp, nativeExportLocationLabel } from '../lib/platform';
import type { BackupFile, ImportRawRow, StorageStatus } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { ImportDialog } from './ImportDialog';

interface DataPageProps {
  status: StorageStatus;
  totalCount: number;
  warningCount: number;
  canInstall: boolean;
  isStandalone: boolean;
  onInstall: () => void;
  onDataChanged: () => void;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

interface ImportState {
  open: boolean;
  fileName: string;
  rows: ImportRawRow[];
  fatalErrors: string[];
}

const EMPTY_IMPORT: ImportState = { open: false, fileName: '', rows: [], fatalErrors: [] };

interface StorageInfo {
  supported: boolean;
  persisted: boolean;
  usage?: number;
  quota?: number;
}

interface PendingRestore {
  fileName: string;
  backup: BackupFile;
}

function isBackupShape(value: unknown): value is BackupFile {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.app === 'material-library' &&
    candidate.version === 1 &&
    Array.isArray(candidate.materials) &&
    typeof candidate.exportedAt === 'string'
  );
}

export function DataPage({
  status,
  totalCount,
  warningCount,
  canInstall,
  isStandalone,
  onInstall,
  onDataChanged,
  showToast,
}: DataPageProps) {
  const [csvBusy, setCsvBusy] = useState(false);
  const [importState, setImportState] = useState<ImportState>(EMPTY_IMPORT);
  const [backupBusy, setBackupBusy] = useState<'export' | 'sqlite' | null>(null);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageInfo>({ supported: false, persisted: false });
  const [persistBusy, setPersistBusy] = useState(false);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const nativeApp = isNativeAndroidApp();
  const nativeTarget = nativeExportLocationLabel();
  const saveFailure = '无法写入手机存储，请检查剩余空间后重试';

  const refreshStorageInfo = useCallback(async () => {
    const manager = navigator.storage;
    if (!manager || typeof manager.persisted !== 'function') {
      setStorageInfo({ supported: false, persisted: false });
      return;
    }
    try {
      const persisted = await manager.persisted();
      const estimate = typeof manager.estimate === 'function' ? await manager.estimate() : {};
      setStorageInfo({
        supported: true,
        persisted,
        usage: estimate.usage,
        quota: estimate.quota,
      });
    } catch {
      setStorageInfo({ supported: false, persisted: false });
    }
  }, []);

  useEffect(() => {
    void refreshStorageInfo();
  }, [refreshStorageInfo]);

  function closeImportDialog() {
    setImportState((previous) => ({ ...previous, open: false }));
  }

  async function handleCsvFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('CSV 文件不能超过 5 MB，请拆分后再导入', 'error');
      return;
    }
    setCsvBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const text = decodeCsvBytes(buffer);
      const parsed = parseMaterialCsv(text);
      setImportState({
        open: true,
        fileName: file.name,
        rows: parsed.rows,
        fatalErrors: parsed.fatalErrors,
      });
    } catch (error) {
      showToast(messageOf(error, '读取 CSV 文件失败，请重试'), 'error');
    } finally {
      setCsvBusy(false);
    }
  }

  function downloadTemplate() {
    const saved = downloadText(templateCsv(), '物料库-CSV模板.csv', 'text/csv;charset=utf-8');
    showToast(
      saved
        ? nativeApp
          ? `CSV 模板已保存到${nativeTarget}`
          : 'CSV 模板已开始下载；表头已按导入格式准备好'
        : saveFailure,
      saved ? 'info' : 'error',
    );
  }

  async function handleExportCsv() {
    if (csvBusy) return;
    setCsvBusy(true);
    try {
      const [materials, categories] = await Promise.all([db.getAllMaterials(), db.listCategories()]);
      if (materials.length === 0) {
        showToast('还没有可导出的物料', 'info');
        return;
      }
      const saved = downloadText(
        exportMaterialsCsv(materials, categories),
        `物料库-${fileTimestamp()}.csv`,
        'text/csv;charset=utf-8',
      );
      showToast(
        saved ? (nativeApp ? `已将 ${materials.length} 条物料保存到${nativeTarget}` : `已导出 ${materials.length} 条物料为 CSV`) : saveFailure,
        saved ? 'success' : 'error',
      );
    } catch (error) {
      showToast(messageOf(error, '导出 CSV 失败，请重试'), 'error');
    } finally {
      setCsvBusy(false);
    }
  }

  async function handleExportBackup() {
    if (backupBusy) return;
    setBackupBusy('export');
    try {
      const backup = await db.exportBackup();
      const saved = downloadText(
        JSON.stringify(backup, null, 2),
        `物料库备份-${fileTimestamp()}.json`,
        'application/json;charset=utf-8',
      );
      showToast(
        saved
          ? nativeApp
            ? `备份已保存到${nativeTarget}，共 ${backup.materials.length} 条物料`
            : `已导出备份，共 ${backup.materials.length} 条物料`
          : saveFailure,
        saved ? 'success' : 'error',
      );
    } catch (error) {
      showToast(messageOf(error, '导出备份失败，请重试'), 'error');
    } finally {
      setBackupBusy(null);
    }
  }

  async function handleExportSqlite() {
    if (backupBusy) return;
    setBackupBusy('sqlite');
    try {
      const bytes = await db.exportSqlite();
      const saved = downloadBytes(bytes, `物料库-${fileTimestamp()}.sqlite`, 'application/vnd.sqlite3');
      showToast(
        saved
          ? nativeApp
            ? `SQLite 数据库文件已保存到${nativeTarget}`
            : 'SQLite 数据库文件已开始下载'
          : saveFailure,
        saved ? 'info' : 'error',
      );
    } catch (error) {
      showToast(messageOf(error, '导出 SQLite 文件失败，请重试'), 'error');
    } finally {
      setBackupBusy(null);
    }
  }

  async function handleBackupFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      showToast('备份文件不能超过 20 MB', 'error');
      return;
    }
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isBackupShape(parsed)) {
        showToast('这不是受支持的物料库备份文件，请选择由“导出 JSON 备份”生成的 .json 文件', 'error');
        return;
      }
      setRestoreError(null);
      setPendingRestore({ fileName: file.name, backup: parsed });
    } catch {
      showToast('备份文件无法读取，可能不是有效的 JSON 文件', 'error');
    }
  }

  async function confirmRestore() {
    if (!pendingRestore || restoring) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const { restored } = await db.restoreBackup(pendingRestore.backup);
      setPendingRestore(null);
      onDataChanged();
      showToast(`已从备份恢复 ${restored} 条物料`, 'success');
    } catch (error) {
      setRestoreError(messageOf(error, '恢复备份失败，当前物料未改动'));
    } finally {
      setRestoring(false);
    }
  }

  async function requestPersistentStorage() {
    if (persistBusy) return;
    const manager = navigator.storage;
    if (!manager || typeof manager.persist !== 'function') {
      showToast('当前浏览器不支持申请持久存储', 'error');
      return;
    }
    setPersistBusy(true);
    try {
      const granted = await manager.persist();
      showToast(
        granted ? '已开启持久存储，浏览器不会在空间紧张时自动清理数据' : '浏览器暂未授予持久存储；安装到主屏幕后再试一次',
        granted ? 'success' : 'info',
      );
      await refreshStorageInfo();
    } catch {
      showToast('申请持久存储失败，请稍后重试', 'error');
    } finally {
      setPersistBusy(false);
    }
  }

  return (
    <div className="data-page">
      <header className="page-header">
        <div className="page-heading">
          <p className="page-eyebrow">导入 · 导出 · 备份</p>
          <h1>数据管理</h1>
          <p className="page-subtitle">批量录入、导出与换机备份。所有物料只保存在这台手机。</p>
        </div>
      </header>

      <div className="data-overview" aria-label="数据概览">
        <div className="overview-item">
          <span>物料种类</span>
          <strong>{totalCount}</strong>
        </div>
        <div className="overview-item">
          <span>库存预警</span>
          <strong className={warningCount > 0 ? 'is-warning' : ''}>{warningCount}</strong>
        </div>
        <div className="overview-item is-wide">
          <span>数据库引擎</span>
          <strong className="overview-engine">SQLite {status.sqliteVersion}</strong>
        </div>
        <div className="overview-item is-wide">
          <span>存储方式</span>
          <strong className="overview-engine">{status.storage === 'indexeddb' ? '本机 · 可离线' : '临时内存'}</strong>
        </div>
      </div>

      <div className="data-grid">
        <article className="data-card data-card-csv">
          <div className="data-card-head">
            <span className="data-card-icon" aria-hidden="true">
              <FileSpreadsheet size={22} />
            </span>
            <div>
              <h2>CSV 批量导入与导出</h2>
              <p>
                从 Excel / WPS 导出 CSV，或使用模板整理。导入前会先逐行预览；遇到同类别、同封装、同主规格的已有物料，由你决定相加合并、更新、新建或跳过。
              </p>
            </div>
          </div>
          <div className="data-actions">
            <button
              type="button"
              className="btn primary"
              onClick={() => csvInputRef.current?.click()}
              disabled={csvBusy}
              data-testid="choose-csv"
            >
              <Upload size={17} />
              {csvBusy ? '读取中…' : '选择 CSV 文件'}
            </button>
            <button
              type="button"
              className="btn secondary"
              onClick={handleExportCsv}
              disabled={csvBusy}
              data-testid="export-csv"
            >
              <Download size={17} />
              导出全部 CSV
            </button>
          </div>
          <div className="data-links">
            <button type="button" className="text-link" onClick={downloadTemplate} data-testid="download-template">
              <FileText size={15} />
              下载 CSV 模板
            </button>
            <span className="data-link-note">UTF-8 / GB18030 · 支持中英文表头 · 最大 5 MB</span>
          </div>
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            className="visually-hidden-input"
            onChange={handleCsvFile}
            tabIndex={-1}
            aria-hidden="true"
            data-testid="csv-file-input"
          />
        </article>

        <article className="data-card">
          <div className="data-card-head">
            <span className="data-card-icon is-amber" aria-hidden="true">
              <Database size={22} />
            </span>
            <div>
              <h2>本地备份与恢复</h2>
              <p>把物料库打包为一个 JSON 备份文件。换手机、卸载应用或清除浏览器数据前，请先导出一份。</p>
            </div>
          </div>
          <div className="data-actions">
            <button
              type="button"
              className="btn primary"
              onClick={handleExportBackup}
              disabled={backupBusy !== null}
              data-testid="export-backup"
            >
              <Download size={17} />
              {backupBusy === 'export' ? '导出中…' : '导出 JSON 备份'}
            </button>
            <button
              type="button"
              className="btn secondary"
              onClick={() => backupInputRef.current?.click()}
              disabled={backupBusy !== null}
              data-testid="restore-backup"
            >
              <Upload size={17} />
              恢复备份
            </button>
          </div>
          <div className="data-links">
            <button
              type="button"
              className="text-link"
              onClick={handleExportSqlite}
              disabled={backupBusy !== null}
              data-testid="export-sqlite"
            >
              <HardDrive size={15} />
              {backupBusy === 'sqlite' ? '导出中…' : '下载 SQLite 原始文件（.sqlite）'}
            </button>
            <span className="data-link-note">JSON 用于恢复；.sqlite 可用 SQLite 工具直接查看</span>
          </div>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden-input"
            onChange={handleBackupFile}
            tabIndex={-1}
            aria-hidden="true"
            data-testid="backup-file-input"
          />
        </article>

        <article className="data-card install-card">
          <div className="data-card-head">
            <span className="data-card-icon is-blue" aria-hidden="true">
              <Smartphone size={22} />
            </span>
            <div>
              <h2>安装到手机主屏幕</h2>
              <p>像 App 一样从主屏幕打开，不需要每次输入网址，离线也能使用。</p>
            </div>
          </div>
          {isStandalone ? (
            <div className="status-line is-ok" data-testid="installed-status">
              <Check size={17} />
              已作为独立应用运行
            </div>
          ) : canInstall ? (
            <div className="data-actions">
              <button type="button" className="btn primary" onClick={onInstall} data-testid="install-app">
                <Download size={17} />
                安装到主屏幕
              </button>
            </div>
          ) : (
            <div className="install-steps">
              <p>
                在 Android Chrome 中打开本页，点右上角的三个点菜单，选择 <strong>“安装应用”</strong> 或{' '}
                <strong>“添加到主屏幕”</strong>。
              </p>
            </div>
          )}
          {!isStandalone ? (
            <p className="data-tip">
              <Info size={15} aria-hidden="true" />
              首次成功打开后，应用外壳会缓存到本机；之后断网也能记录和查询。
            </p>
          ) : null}
        </article>

        <article className="data-card">
          <div className="data-card-head">
            <span className="data-card-icon is-green" aria-hidden="true">
              <ShieldCheck size={22} />
            </span>
            <div>
              <h2>本机存储</h2>
              <p>物料保存在手机本机的 SQLite 数据库中，不会上传到任何服务器。</p>
            </div>
          </div>

          {status.storage === 'memory' ? (
            <p className="form-banner error">
              <AlertTriangle size={17} aria-hidden="true" />
              <span>当前浏览器不能持久保存数据，仅本次会话有效。请用 Android Chrome / Edge 通过 HTTPS 打开，或安装到主屏幕后再使用。</span>
            </p>
          ) : null}

          <div className="storage-pills">
            <span className="status-pill">
              <Database size={14} />
              SQLite {status.sqliteVersion}
            </span>
            <span className="status-pill">
              <HardDrive size={14} />
              {status.storage === 'indexeddb' ? 'IndexedDB 数据库镜像' : '临时内存数据库'}
            </span>
            <span className={`status-pill${storageInfo.persisted ? ' is-ok' : ''}`}>
              {storageInfo.persisted ? <Check size={14} /> : <Info size={14} />}
              {!storageInfo.supported ? '持久存储不可查询' : storageInfo.persisted ? '持久存储已开启' : '持久存储未开启'}
            </span>
          </div>

          <dl className="storage-facts">
            <div>
              <dt>站点已用（含离线缓存）</dt>
              <dd>{formatBytes(storageInfo.usage)}</dd>
            </div>
            <div>
              <dt>浏览器可用配额</dt>
              <dd>{formatBytes(storageInfo.quota)}</dd>
            </div>
          </dl>

          <div className="data-actions">
            <button
              type="button"
              className="btn secondary"
              onClick={requestPersistentStorage}
              disabled={persistBusy || !storageInfo.supported || storageInfo.persisted}
              data-testid="persist-storage"
            >
              <ShieldCheck size={17} />
              {persistBusy ? '申请中…' : storageInfo.persisted ? '持久存储已开启' : '申请持久存储'}
            </button>
            <button type="button" className="btn ghost" onClick={() => void refreshStorageInfo()}>
              刷新状态
            </button>
          </div>

          <p className="data-tip">
            <Info size={15} aria-hidden="true" />
            调整系统清洁工具、清除浏览器站点数据或卸载应用会删除本机物料，请定期导出备份。
          </p>
        </article>

        <article className="data-card rules-card">
          <h2>导入前要知道的三件事</h2>
          <ol className="rules-list">
            <li>
              <strong>“相同物料”怎么判定？</strong>
              <span>
                同类别、同封装、同主规格且单位相同：电阻看阻值，电容看容值，模块看型号，其他及自定义分类看名称。编码不同但命中时，默认相加合并，只增加数量，其他字段保留已有值；规格相同但单位不同（如“个”和“盘”）不会合并。
              </span>
            </li>
            <li>
              <strong>编码相同但规格不同怎么办？</strong>
              <span>只能选择“用 CSV 更新”或“跳过”，不会自动相加；更新会用 CSV 数据覆盖该物料的全部字段。</span>
            </li>
            <li>
              <strong>为什么有行被标为“数据有误”？</strong>
              <span>
                非必填留空可以，但必填项缺失、数量不是非负整数、单位或类别不认识，或者 CSV 内重复编码 / 重复规格，都会让该行跳过；其余有效行仍可导入。
              </span>
            </li>
          </ol>
        </article>
      </div>

      <ImportDialog
        open={importState.open}
        fileName={importState.fileName}
        rows={importState.rows}
        fatalErrors={importState.fatalErrors}
        onClose={closeImportDialog}
        onImported={onDataChanged}
      />

      <ConfirmDialog
        open={pendingRestore !== null}
        title="恢复这份备份？"
        confirmLabel="恢复并替换"
        tone="danger"
        busy={restoring}
        error={restoreError}
        onConfirm={confirmRestore}
        onClose={() => {
          if (restoring) return;
          setPendingRestore(null);
          setRestoreError(null);
        }}
        testId="restore-dialog"
      >
        {pendingRestore ? (
          <>
            <p>
              备份文件 <strong>{pendingRestore.fileName}</strong> 包含{' '}
              <strong>{pendingRestore.backup.materials.length}</strong> 条物料，导出于{' '}
              {formatDateTime(pendingRestore.backup.exportedAt)}。
            </p>
            <p className="dialog-hint">
              恢复后会<strong>替换当前全部 {totalCount} 条物料</strong>，此操作不可撤销。建议先关闭本窗口并导出当前备份。
            </p>
          </>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
