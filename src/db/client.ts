import type {
  AppErrorShape,
  BackupFile,
  CategoryDef,
  ImportDecisionMap,
  ImportPreviewRow,
  ImportRawRow,
  ImportResult,
  ListResult,
  Material,
  MaterialInput,
  MaterialQuery,
  StorageStatus,
} from '../types';

interface RpcResponse {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: AppErrorShape;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

export class DbRequestError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'DbRequestError';
    this.code = code;
  }
}

export function messageOf(error: unknown, fallback = '操作失败，请重试'): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export class DbClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, PendingRequest>();
  private readonly tabId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;
  private channel: BroadcastChannel | null = null;
  private readonly listeners = new Set<() => void>();

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('./dbWorker.ts', import.meta.url), { type: 'module', name: 'material-library-db' });
    worker.addEventListener('message', (event: MessageEvent<RpcResponse>) => this.onMessage(event.data));
    worker.addEventListener('error', (event) => {
      console.error('[material-library] database worker error', event);
      this.failAll(new DbRequestError('WORKER_ERROR', '本地数据库进程异常退出，请刷新页面后重试'));
      worker.terminate();
      if (this.worker === worker) this.worker = null;
    });
    worker.addEventListener('messageerror', () => {
      console.error('[material-library] database worker message could not be decoded');
    });
    this.worker = worker;
    return worker;
  }

  private onMessage(message: RpcResponse): void {
    const request = this.pending.get(message.id);
    if (!request) return;
    this.pending.delete(message.id);
    if (message.ok) request.resolve(message.result);
    else request.reject(new DbRequestError(message.error?.code ?? 'DB_ERROR', message.error?.message ?? '操作失败，请重试'));
  }

  private failAll(error: DbRequestError): void {
    for (const request of this.pending.values()) request.reject(error);
    this.pending.clear();
  }

  private call<T>(method: string, params?: unknown): Promise<T> {
    let worker: Worker;
    try {
      worker = this.ensureWorker();
    } catch (error) {
      return Promise.reject(
        new DbRequestError('WORKER_UNAVAILABLE', '无法启动本地数据库，请刷新页面或换用较新的 Chrome / Edge 浏览器'),
      );
    }
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      worker.postMessage({ id, method, params });
    });
  }

  private ensureChannel(): BroadcastChannel | null {
    if (this.channel) return this.channel;
    if (typeof BroadcastChannel === 'undefined') return null;
    try {
      const channel = new BroadcastChannel('material-library-sync');
      channel.addEventListener('message', (event: MessageEvent<{ type?: string; source?: string }>) => {
        if (event.data?.type === 'changed' && event.data.source !== this.tabId) {
          for (const listener of this.listeners) listener();
        }
      });
      this.channel = channel;
    } catch {
      this.channel = null;
    }
    return this.channel;
  }

  private notifyChanged(): void {
    this.ensureChannel()?.postMessage({ type: 'changed', source: this.tabId });
  }

  subscribeToOtherTabs(listener: () => void): () => void {
    this.listeners.add(listener);
    this.ensureChannel();
    return () => this.listeners.delete(listener);
  }

  init(): Promise<StorageStatus> {
    return this.call<StorageStatus>('init');
  }

  listMaterials(query: MaterialQuery = {}): Promise<ListResult> {
    return this.call<ListResult>('listMaterials', query);
  }

  async getAllMaterials(): Promise<Material[]> {
    return this.call<Material[]>('getAllMaterials');
  }

  listCategories(): Promise<CategoryDef[]> {
    return this.call<CategoryDef[]>('listCategories');
  }

  async createCategory(label: string): Promise<CategoryDef[]> {
    const result = await this.call<CategoryDef[]>('createCategory', { label });
    this.notifyChanged();
    return result;
  }

  async renameCategory(key: string, label: string): Promise<CategoryDef[]> {
    const result = await this.call<CategoryDef[]>('renameCategory', { key, label });
    this.notifyChanged();
    return result;
  }

  async deleteCategory(key: string): Promise<CategoryDef[]> {
    const result = await this.call<CategoryDef[]>('deleteCategory', { key });
    this.notifyChanged();
    return result;
  }

  async createMaterial(input: MaterialInput): Promise<Material> {
    const result = await this.call<Material>('createMaterial', input);
    this.notifyChanged();
    return result;
  }

  async updateMaterial(id: number, input: MaterialInput): Promise<Material> {
    const result = await this.call<Material>('updateMaterial', { id, input });
    this.notifyChanged();
    return result;
  }

  async deleteMaterial(id: number): Promise<{ id: number }> {
    const result = await this.call<{ id: number }>('deleteMaterial', { id });
    this.notifyChanged();
    return result;
  }

  async adjustQuantity(id: number, delta: number): Promise<Material> {
    const result = await this.call<Material>('adjustQuantity', { id, delta });
    this.notifyChanged();
    return result;
  }

  previewCsvImport(rows: ImportRawRow[]): Promise<ImportPreviewRow[]> {
    return this.call<ImportPreviewRow[]>('previewImport', { rows });
  }

  async commitCsvImport(rows: ImportRawRow[], decisions: ImportDecisionMap): Promise<ImportResult> {
    const result = await this.call<ImportResult>('commitImport', { rows, decisions });
    this.notifyChanged();
    return result;
  }

  exportBackup(): Promise<BackupFile> {
    return this.call<BackupFile>('exportBackup');
  }

  async restoreBackup(backup: BackupFile): Promise<{ restored: number }> {
    const result = await this.call<{ restored: number }>('restoreBackup', { backup });
    this.notifyChanged();
    return result;
  }

  exportSqlite(): Promise<Uint8Array> {
    return this.call<Uint8Array>('exportSqlite');
  }
}

export const db = new DbClient();
