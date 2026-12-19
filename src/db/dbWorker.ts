import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import {
  BUILTIN_CATEGORIES,
  BUILTIN_CATEGORY_KEYS,
  MAX_QUANTITY,
  MATERIAL_FIELD_KEYS,
  type BackupFile,
  type Category,
  type CategoryDef,
  type FilterOptions,
  type ImportDecisionMap,
  type ImportRawRow,
  type ImportResult,
  type ImportRowResult,
  type InventoryStats,
  type ListResult,
  type Material,
  type MaterialFieldKey,
  type MaterialInput,
  type StorageStatus,
} from '../types';
import { previewImport, resolveImportPlan, summarizeImportResults } from '../lib/importEngine';
import { cleanText, codeKey, validateMaterialInput } from '../lib/material';
import {
  CATEGORIES_TABLE_SQL,
  INDEXES_SQL,
  MATERIAL_COLUMNS,
  MATERIALS_TABLE_SQL,
  SCHEMA_SQL,
  SCHEMA_VERSION,
} from './schema';
import { SAMPLE_CATEGORIES, SAMPLE_MATERIALS } from './seed';

type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModule>>;
type Db = InstanceType<Sqlite3['oo1']['DB']>;
type SqlParam = string | number | null | Uint8Array;
type SqlRow = Record<string, unknown>;

interface WorkerRequest {
  id: number;
  method: string;
  params?: unknown;
}

interface WorkerSuccess {
  id: number;
  ok: true;
  result: unknown;
}

interface WorkerFailure {
  id: number;
  ok: false;
  error: { code: string; message: string };
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerSuccess | WorkerFailure): void;
}

class AppError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

const workerScope = self as unknown as WorkerScope;
const IDB_NAME = 'material-library-local';
const IDB_STORE = 'kv';
const IDB_KEY = 'sqlite-database';
const DB_LOCK_NAME = 'material-library-database';
const hasIndexedDb = typeof indexedDB !== 'undefined';
let memoryImage: Uint8Array | undefined;
let sqlite3: Sqlite3 | null = null;
let localQueue: Promise<unknown> = Promise.resolve();

function nowIso(): string {
  return new Date().toISOString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(IDB_STORE)) database.createObjectStore(IDB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    request.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function normalizeImage(value: unknown): Uint8Array | undefined {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return undefined;
}

async function readImage(): Promise<Uint8Array | undefined> {
  if (!hasIndexedDb) return memoryImage;
  let database: IDBDatabase | null = null;
  try {
    database = await openIdb();
    const store = database.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE);
    return normalizeImage(await requestResult(store.get(IDB_KEY)));
  } catch (error) {
    console.error('[material-library] read storage failed', error);
    throw new AppError('STORAGE_UNAVAILABLE', '无法读取手机本机存储，请确认浏览器没有禁用站点数据后重试');
  } finally {
    database?.close();
  }
}

async function writeImage(bytes: Uint8Array): Promise<void> {
  if (!hasIndexedDb) {
    memoryImage = bytes.slice();
    return;
  }
  let database: IDBDatabase | null = null;
  try {
    database = await openIdb();
    const transaction = database.transaction(IDB_STORE, 'readwrite');
    transaction.objectStore(IDB_STORE).put(bytes, IDB_KEY);
    await transactionDone(transaction);
  } catch (error) {
    console.error('[material-library] write storage failed', error);
    throw new AppError('STORAGE_WRITE_FAILED', '写入本机存储失败，可能是存储空间不足。本次修改未保存，请释放空间后重试');
  } finally {
    database?.close();
  }
}

function exportDbImage(db: Db, sqlite: Sqlite3): Uint8Array {
  return sqlite.capi.sqlite3_js_db_export(db);
}

async function persistDb(db: Db, sqlite: Sqlite3): Promise<void> {
  await writeImage(exportDbImage(db, sqlite));
}

function query<T>(db: Db, sql: string, params: SqlParam[] = []): T[] {
  const rows = db.exec({
    sql,
    bind: params,
    rowMode: 'object',
    returnValue: 'resultRows',
  }) as SqlRow[];
  return rows.map((row) => ({ ...row })) as T[];
}

function openDatabase(sqlite: Sqlite3, image?: Uint8Array): Db {
  const db = new sqlite.oo1.DB(':memory:', 'c');
  if (image && image.byteLength > 0) {
    const pointer = sqlite.capi.sqlite3_malloc(image.byteLength);
    if (!pointer) {
      db.close();
      throw new AppError('DB_MEMORY', '手机可用内存不足，无法打开本地物料库');
    }
    sqlite.wasm.heap8u().set(image, pointer);
    try {
      const rc = sqlite.capi.sqlite3_deserialize(
        db.pointer!,
        'main',
        pointer,
        image.byteLength,
        image.byteLength,
        sqlite.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite.capi.SQLITE_DESERIALIZE_RESIZEABLE,
      );
      db.checkRc(rc);
    } catch (error) {
      console.error('[material-library] deserialize failed', error);
      try {
        db.close();
      } catch {
        // The database handle may already be unusable.
      }
      throw new AppError(
        'DB_CORRUPT',
        '本机数据库无法打开。若反复出现，请在浏览器站点设置中清除本站数据后重新开始；此操作会删除本机物料。',
      );
    }
  }
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

function materialParams(input: MaterialInput): SqlParam[] {
  return MATERIAL_COLUMNS.map((column) => {
    if (column === 'minStock') return input.minStock;
    return input[column];
  });
}

function insertMaterial(db: Db, input: MaterialInput, timestamp: string): Material {
  const columns = MATERIAL_COLUMNS.join(', ');
  const placeholders = MATERIAL_COLUMNS.map(() => '?').join(', ');
  const rows = query<Material>(
    db,
    `INSERT INTO materials (${columns}, createdAt, updatedAt) VALUES (${placeholders}, ?, ?) RETURNING *`,
    [...materialParams(input), timestamp, timestamp],
  );
  if (!rows[0]) throw new AppError('DB_ERROR', '新增物料失败，请重试');
  return rows[0];
}

function updateMaterialRow(db: Db, id: number, input: MaterialInput, timestamp: string): Material | null {
  const assignments = MATERIAL_COLUMNS.map((column) => `${column} = ?`).join(', ');
  const rows = query<Material>(
    db,
    `UPDATE materials SET ${assignments}, updatedAt = ? WHERE id = ? RETURNING *`,
    [...materialParams(input), timestamp, id],
  );
  return rows[0] ?? null;
}

function getMaterialById(db: Db, id: number): Material | null {
  return query<Material>(db, 'SELECT * FROM materials WHERE id = ?', [id])[0] ?? null;
}

function listAllMaterials(db: Db): Material[] {
  return query<Material>(db, 'SELECT * FROM materials ORDER BY id ASC');
}

interface CategoryDbRow {
  key: string;
  label: string;
  builtin: number;
  sortOrder: number;
}

function listCategoriesFromDb(db: Db): CategoryDef[] {
  return query<CategoryDbRow>(
    db,
    'SELECT key, label, builtin, sortOrder FROM categories ORDER BY sortOrder ASC, builtin DESC, label COLLATE NOCASE ASC',
  ).map((row) => ({
    key: row.key,
    label: row.label,
    builtin: Number(row.builtin) === 1,
    sortOrder: Number(row.sortOrder),
  }));
}

function insertCategoryDef(db: Db, category: CategoryDef, timestamp: string): void {
  query(
    db,
    'INSERT INTO categories (key, label, builtin, sortOrder, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?)',
    [category.key, category.label, category.builtin ? 1 : 0, category.sortOrder, timestamp, timestamp],
  );
}

function validateForWrite(db: Db, input: unknown): MaterialInput {
  if (!isRecord(input)) throw new AppError('VALIDATION', '物料数据格式不正确');
  const result = validateMaterialInput(input as Partial<Record<MaterialFieldKey, unknown>>, {
    categories: listCategoriesFromDb(db),
  });
  if (!result.value) {
    const messages = Object.values(result.errors).filter((item): item is string => Boolean(item));
    throw new AppError('VALIDATION', messages[0] ?? '物料数据未通过校验');
  }
  return result.value;
}

function initializeNewDatabase(db: Db, timestamp: string): void {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(SCHEMA_SQL);
    for (const category of SAMPLE_CATEGORIES) insertCategoryDef(db, category, timestamp);
    for (const material of SAMPLE_MATERIALS) insertMaterial(db, material, timestamp);
    db.exec("INSERT INTO app_meta (key, value) VALUES ('seeded', '1')");
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    db.exec('COMMIT');
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback failures; the original error is more useful.
    }
    throw error;
  }
}

/**
 * Version 1 restricted material.category to four built-in keys with a CHECK constraint.
 * Version 2 introduces the editable categories table, so the materials table has to be
 * rebuilt once to replace that CHECK with a foreign key to categories(key).
 */
function migrateV1ToV2(db: Db, timestamp: string): void {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(CATEGORIES_TABLE_SQL);
    for (const category of SAMPLE_CATEGORIES) insertCategoryDef(db, category, timestamp);

    db.exec('ALTER TABLE materials RENAME TO materials_v1');
    db.exec(
      'DROP INDEX IF EXISTS idx_materials_category; DROP INDEX IF EXISTS idx_materials_package; DROP INDEX IF EXISTS idx_materials_location;',
    );
    db.exec(MATERIALS_TABLE_SQL);
    const copyColumns = ['id', ...MATERIAL_COLUMNS, 'createdAt', 'updatedAt'].join(', ');
    db.exec(`INSERT INTO materials (${copyColumns}) SELECT ${copyColumns} FROM materials_v1`);
    db.exec('DROP TABLE materials_v1');
    db.exec(INDEXES_SQL);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    db.exec('COMMIT');
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback failures; the original error is more useful.
    }
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}

function ensureExistingDatabase(db: Db): void {
  const versionRows = query<{ user_version: number }>(db, 'PRAGMA user_version');
  const version = Number(versionRows[0]?.user_version ?? 0);
  if (version > SCHEMA_VERSION) {
    throw new AppError('DB_VERSION', '本机数据来自更新版本的应用，请更新应用后再打开');
  }
  if (version === 0) {
    throw new AppError('DB_VERSION', '本机数据库版本无法识别。若没有重要数据，可在浏览器站点设置中清除本站数据后重开应用');
  }
  if (version === 1) {
    migrateV1ToV2(db, nowIso());
  }
  // Throws a clear error if the stored image is not a usable material-library database.
  query<{ count: number }>(db, 'SELECT COUNT(*) AS count FROM materials');
}

async function withExclusiveLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = (navigator as unknown as { locks?: LockManager }).locks;
  if (locks?.request) {
    return locks.request(DB_LOCK_NAME, { mode: 'exclusive' }, task) as Promise<T>;
  }
  const run = localQueue.then(task, task);
  localQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function withDatabase<T>(
  task: (db: Db, sqlite: Sqlite3) => Promise<T> | T,
  options: { createIfMissing?: boolean } = {},
): Promise<T> {
  if (!sqlite3) throw new AppError('DB_NOT_READY', '本地数据库尚未准备好，请稍后重试');
  const sqlite = sqlite3;
  return withExclusiveLock(async () => {
    const image = await readImage();
    let db: Db | null = null;
    try {
      db = openDatabase(sqlite, image);
      if (!image) {
        if (!options.createIfMissing) throw new AppError('DB_NOT_READY', '本地数据库尚未初始化，请刷新后重试');
        initializeNewDatabase(db, nowIso());
        await persistDb(db, sqlite);
      } else {
        ensureExistingDatabase(db);
      }
      return await task(db, sqlite);
    } finally {
      try {
        db?.close();
      } catch {
        // Ignore close errors on a failed handle.
      }
    }
  });
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

function listMaterials(db: Db, rawQuery: unknown): ListResult {
  const input = isRecord(rawQuery) ? rawQuery : {};
  const search = cleanText(input.search);
  const category = typeof input.category === 'string' ? input.category : 'all';
  const packageName = cleanText(input.package);
  const location = cleanText(input.location);
  const alertsOnly = input.alertsOnly === true;
  const sort = typeof input.sort === 'string' ? input.sort : 'urgent';

  const where: string[] = [];
  const params: SqlParam[] = [];
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    where.push("(name LIKE ? ESCAPE '\\' OR code LIKE ? ESCAPE '\\')");
    params.push(pattern, pattern);
  }
  if (category && category !== 'all') {
    where.push('category = ?');
    params.push(category);
  }
  if (packageName) {
    where.push('package = ?');
    params.push(packageName);
  }
  if (location) {
    where.push('location = ?');
    params.push(location);
  }
  if (alertsOnly) where.push('minStock IS NOT NULL AND quantity <= minStock');

  const orderBy: Record<string, string> = {
    urgent:
      'CASE WHEN minStock IS NOT NULL AND quantity <= minStock THEN 0 ELSE 1 END ASC, updatedAt DESC, id DESC',
    recent: 'updatedAt DESC, id DESC',
    code: 'code COLLATE NOCASE ASC, id ASC',
    name: 'name COLLATE NOCASE ASC, id ASC',
  };
  const order = orderBy[sort] ?? orderBy.urgent;
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const items = query<Material>(db, `SELECT * FROM materials ${whereSql} ORDER BY ${order}`, params);

  const total = Number(query<{ count: number }>(db, 'SELECT COUNT(*) AS count FROM materials')[0]?.count ?? 0);
  const warning = Number(
    query<{ count: number }>(
      db,
      'SELECT COUNT(*) AS count FROM materials WHERE minStock IS NOT NULL AND quantity <= minStock',
    )[0]?.count ?? 0,
  );
  const locations = Number(
    query<{ count: number }>(db, "SELECT COUNT(DISTINCT location) AS count FROM materials WHERE location <> ''")[0]
      ?.count ?? 0,
  );
  const categoryList = listCategoriesFromDb(db);
  const categories: Record<string, number> = Object.fromEntries(categoryList.map((category) => [category.key, 0]));
  for (const row of query<{ category: Category; count: number }>(
    db,
    'SELECT category, COUNT(*) AS count FROM materials GROUP BY category',
  )) {
    categories[row.category] = Number(row.count);
  }

  const packages = query<{ package: string }>(
    db,
    "SELECT DISTINCT package FROM materials WHERE package <> '' ORDER BY package COLLATE NOCASE ASC",
  )
    .map((row) => row.package)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const locationOptions = query<{ location: string }>(
    db,
    "SELECT DISTINCT location FROM materials WHERE location <> '' ORDER BY location COLLATE NOCASE ASC",
  )
    .map((row) => row.location)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));

  const stats: InventoryStats = { total, warning, locations, categories };
  const filterOptions: FilterOptions = { packages, locations: locationOptions };
  return { items, totalMatched: items.length, stats, filterOptions, categories: categoryList };
}

function createMaterial(db: Db, rawInput: unknown): Material {
  const input = validateForWrite(db, rawInput);
  return insertMaterial(db, input, nowIso());
}

function updateMaterial(db: Db, rawParams: unknown): Material {
  if (!isRecord(rawParams)) throw new AppError('VALIDATION', '更新参数不正确');
  const id = Number(rawParams.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('VALIDATION', '物料编号无效');
  const input = validateForWrite(db, rawParams.input);
  const updated = updateMaterialRow(db, id, input, nowIso());
  if (!updated) throw new AppError('NOT_FOUND', '这条物料已经不存在，可能已在其他页面删除');
  return updated;
}

function deleteMaterial(db: Db, rawParams: unknown): { id: number } {
  if (!isRecord(rawParams)) throw new AppError('VALIDATION', '删除参数不正确');
  const id = Number(rawParams.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('VALIDATION', '物料编号无效');
  const rows = query<{ id: number }>(db, 'DELETE FROM materials WHERE id = ? RETURNING id', [id]);
  if (!rows[0]) throw new AppError('NOT_FOUND', '这条物料已经不存在，可能已在其他页面删除');
  return { id: rows[0].id };
}

function adjustQuantity(db: Db, rawParams: unknown): Material {
  if (!isRecord(rawParams)) throw new AppError('VALIDATION', '库存调整参数不正确');
  const id = Number(rawParams.id);
  const delta = Number(rawParams.delta);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('VALIDATION', '物料编号无效');
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > MAX_QUANTITY) {
    throw new AppError('VALIDATION', '库存调整数量无效');
  }
  const rows = query<Material>(
    db,
    `UPDATE materials
       SET quantity = quantity + ?, updatedAt = ?
     WHERE id = ? AND quantity + ? BETWEEN 0 AND ?
     RETURNING *`,
    [delta, nowIso(), id, delta, MAX_QUANTITY],
  );
  if (rows[0]) return rows[0];
  const existing = getMaterialById(db, id);
  if (!existing) throw new AppError('NOT_FOUND', '这条物料已经不存在，可能已在其他页面删除');
  if (delta > 0) throw new AppError('QUANTITY_LIMIT', '数量已达系统上限，无法继续增加');
  throw new AppError('QUANTITY_LIMIT', '库存已为 0，不能再减少');
}

const MAX_CATEGORY_LABEL_LENGTH = 24;

function cleanCategoryLabel(value: unknown): string {
  const label = cleanText(value).replace(/\s+/g, ' ');
  if (!label) throw new AppError('VALIDATION', '请输入分类名称');
  if (label.length > MAX_CATEGORY_LABEL_LENGTH) {
    throw new AppError('VALIDATION', `分类名称不能超过 ${MAX_CATEGORY_LABEL_LENGTH} 个字符`);
  }
  return label;
}

function categoryLabelTaken(db: Db, label: string, exceptKey = ''): boolean {
  const normalized = label.normalize('NFKC').toLowerCase();
  return listCategoriesFromDb(db).some(
    (category) => category.key !== exceptKey && category.label.normalize('NFKC').toLowerCase() === normalized,
  );
}

function newCategoryKey(db: Db): string {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const random =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.slice(-10);
    const key = `c_${random}`;
    if (!query<{ key: string }>(db, 'SELECT key FROM categories WHERE key = ?', [key])[0]) return key;
  }
  throw new AppError('CATEGORY_KEY', '无法生成新的分类标识，请重试');
}

function createCategory(db: Db, rawParams: unknown): CategoryDef[] {
  if (!isRecord(rawParams)) throw new AppError('VALIDATION', '分类参数不正确');
  const label = cleanCategoryLabel(rawParams.label);
  if (categoryLabelTaken(db, label)) {
    throw new AppError('DUPLICATE_CATEGORY', '分类名称已存在，请换一个名称');
  }
  const nextSortOrder = Number(
    query<{ nextSortOrder: number }>(db, 'SELECT COALESCE(MAX(sortOrder), 0) + 10 AS nextSortOrder FROM categories')[0]
      ?.nextSortOrder ?? 50,
  );
  const timestamp = nowIso();
  insertCategoryDef(
    db,
    { key: newCategoryKey(db), label, builtin: false, sortOrder: nextSortOrder },
    timestamp,
  );
  return listCategoriesFromDb(db);
}

function renameCategory(db: Db, rawParams: unknown): CategoryDef[] {
  if (!isRecord(rawParams)) throw new AppError('VALIDATION', '分类参数不正确');
  const key = cleanText(rawParams.key);
  const label = cleanCategoryLabel(rawParams.label);
  const category = listCategoriesFromDb(db).find((item) => item.key === key);
  if (!category) throw new AppError('NOT_FOUND', '这个分类已经不存在，可能已被删除');
  if (categoryLabelTaken(db, label, key)) {
    throw new AppError('DUPLICATE_CATEGORY', '分类名称已存在，请换一个名称');
  }
  query(db, 'UPDATE categories SET label = ?, updatedAt = ? WHERE key = ?', [label, nowIso(), key]);
  return listCategoriesFromDb(db);
}

function deleteCategory(db: Db, rawParams: unknown): CategoryDef[] {
  if (!isRecord(rawParams)) throw new AppError('VALIDATION', '分类参数不正确');
  const key = cleanText(rawParams.key);
  const category = listCategoriesFromDb(db).find((item) => item.key === key);
  if (!category) throw new AppError('NOT_FOUND', '这个分类已经不存在，可能已被删除');
  if (category.builtin) {
    throw new AppError('BUILTIN_CATEGORY', '内置类别不可删除，可以重命名它；自定义分类在没有物料使用时可删除');
  }
  const count = Number(
    query<{ count: number }>(db, 'SELECT COUNT(*) AS count FROM materials WHERE category = ?', [key])[0]?.count ?? 0,
  );
  if (count > 0) {
    throw new AppError(
      'CATEGORY_IN_USE',
      `还有 ${count} 条物料使用“${category.label}”分类，请先把这些物料改到其他分类，再删除`,
    );
  }
  query(db, 'DELETE FROM categories WHERE key = ?', [key]);
  return listCategoriesFromDb(db);
}

function previewImportHandler(db: Db, rawParams: unknown): unknown {
  if (!isRecord(rawParams) || !Array.isArray(rawParams.rows)) {
    throw new AppError('VALIDATION', '导入预览参数不正确');
  }
  return previewImport(rawParams.rows as ImportRawRow[], listAllMaterials(db), listCategoriesFromDb(db));
}

function commitImport(db: Db, rawParams: unknown): ImportResult {
  if (!isRecord(rawParams) || !Array.isArray(rawParams.rows)) {
    throw new AppError('VALIDATION', '导入参数不正确');
  }
  const rows = rawParams.rows as ImportRawRow[];
  const decisions = (isRecord(rawParams.decisions) ? rawParams.decisions : {}) as ImportDecisionMap;
  const messages: Record<number, { status: ImportRowResult['status']; message: string }> = {};
  let result: ImportResult;
  const timestamp = nowIso();

  db.exec('BEGIN IMMEDIATE');
  try {
    const previews = previewImport(rows, listAllMaterials(db), listCategoriesFromDb(db));
    const plans = resolveImportPlan(previews, decisions);
    const updatedTargetIds = new Set(
      plans
        .filter((plan) => !plan.error && plan.action === 'update' && plan.targetId !== undefined)
        .map((plan) => plan.targetId as number),
    );
    for (const plan of plans) {
      const rowNumber = plan.preview.rowNumber;
      if (plan.error) {
        messages[rowNumber] = { status: 'failed', message: plan.error };
        continue;
      }
      if (plan.action === 'skip' || !plan.input) {
        messages[rowNumber] = { status: 'skipped', message: '已按选择跳过' };
        continue;
      }
      if (plan.action === 'create') {
        const created = insertMaterial(db, plan.input, timestamp);
        messages[rowNumber] = {
          status: 'created',
          message: `已新增 ${created.quantity} ${created.unit}`,
        };
        continue;
      }
      if (plan.action === 'update') {
        if (!plan.targetId) {
          messages[rowNumber] = { status: 'failed', message: '未找到可更新的已有物料' };
          continue;
        }
        const updated = updateMaterialRow(db, plan.targetId, plan.input, timestamp);
        if (!updated) {
          messages[rowNumber] = { status: 'failed', message: '要更新的物料已不存在' };
          continue;
        }
        messages[rowNumber] = {
          status: 'updated',
          message: `已用 CSV 数据更新，数量为 ${updated.quantity} ${updated.unit}`,
        };
        continue;
      }
      if (plan.action === 'merge') {
        const target = plan.targetId ? getMaterialById(db, plan.targetId) : null;
        if (!target) {
          messages[rowNumber] = { status: 'failed', message: '要合并的已有物料已不存在' };
          continue;
        }
        if (updatedTargetIds.has(target.id)) {
          messages[rowNumber] = {
            status: 'failed',
            message: `目标物料 ${target.code} 在本文件中另有更新行，为避免数量被更新覆盖，本行未合并；请把合并行和更新行分开导入`,
          };
          continue;
        }
        const add = plan.addQuantity ?? plan.input.quantity;
        const nextQuantity = target.quantity + add;
        if (nextQuantity > MAX_QUANTITY) {
          messages[rowNumber] = {
            status: 'failed',
            message: '相加后数量超过系统上限，本行未合并，请改用更新或新建',
          };
          continue;
        }
        query<Material>(
          db,
          'UPDATE materials SET quantity = ?, updatedAt = ? WHERE id = ? RETURNING *',
          [nextQuantity, timestamp, target.id],
        );
        messages[rowNumber] = {
          status: 'merged',
          message: `已相加合并到 ${target.code}：${target.quantity} + ${add} = ${nextQuantity} ${target.unit}`,
        };
      }
    }
    result = summarizeImportResults(plans, messages);
    db.exec('COMMIT');
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback failures; keep the original error.
    }
    throw error;
  }
  return result;
}

function exportBackup(db: Db): BackupFile {
  return {
    app: 'material-library',
    version: 1,
    exportedAt: nowIso(),
    categories: listCategoriesFromDb(db),
    materials: listAllMaterials(db),
  };
}

/**
 * Backups from v1.0/v1.1 without a categories array use the four built-ins.
 * Newer backups carry their own category labels and sort order, but must still
 * contain every built-in key so built-in extension fields remain well-defined.
 */
function categoriesForBackup(rawCategories: unknown): CategoryDef[] {
  if (rawCategories === undefined) return BUILTIN_CATEGORIES.map((category) => ({ ...category }));
  if (!Array.isArray(rawCategories)) {
    throw new AppError('INVALID_BACKUP', '备份中的分类列表格式不正确');
  }
  if (rawCategories.length === 0 || rawCategories.length > 500) {
    throw new AppError('INVALID_BACKUP', '备份中的分类数量异常，无法恢复');
  }
  const categories: CategoryDef[] = [];
  rawCategories.forEach((item, index) => {
    if (!isRecord(item)) {
      throw new AppError('INVALID_BACKUP', `备份中第 ${index + 1} 个分类格式不正确`);
    }
    const key = cleanText(item.key);
    const label = cleanText(item.label).replace(/\s+/g, ' ');
    if (!/^[a-z0-9_]{1,40}$/.test(key)) {
      throw new AppError('INVALID_BACKUP', `备份中第 ${index + 1} 个分类标识无效`);
    }
    if (!label || label.length > MAX_CATEGORY_LABEL_LENGTH) {
      throw new AppError('INVALID_BACKUP', `备份中第 ${index + 1} 个分类名称无效`);
    }
    if (categories.some((category) => category.key === key)) {
      throw new AppError('INVALID_BACKUP', `备份中的分类标识重复：${key}`);
    }
    const normalizedLabel = label.normalize('NFKC').toLowerCase();
    if (categories.some((category) => category.label.normalize('NFKC').toLowerCase() === normalizedLabel)) {
      throw new AppError('INVALID_BACKUP', `备份中的分类名称重复：${label}`);
    }
    const builtin = (BUILTIN_CATEGORY_KEYS as readonly string[]).includes(key);
    const builtinDefault = builtin ? BUILTIN_CATEGORIES.find((category) => category.key === key) : undefined;
    const sortNumber = Number(item.sortOrder);
    const sortOrder = Number.isFinite(sortNumber)
      ? Math.trunc(sortNumber)
      : (builtinDefault?.sortOrder ?? 100 + index);
    categories.push({ key, label, builtin, sortOrder });
  });
  for (const builtinKey of BUILTIN_CATEGORY_KEYS) {
    if (!categories.some((category) => category.key === builtinKey)) {
      throw new AppError('INVALID_BACKUP', '备份的分类列表缺少内置类别，无法恢复');
    }
  }
  return categories.sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      Number(b.builtin) - Number(a.builtin) ||
      a.label.localeCompare(b.label, 'zh-CN'),
  );
}

function restoreBackup(db: Db, rawParams: unknown): { restored: number } {
  if (!isRecord(rawParams) || !isRecord(rawParams.backup)) {
    throw new AppError('INVALID_BACKUP', '备份文件格式不正确');
  }
  const backup = rawParams.backup;
  if (backup.app !== 'material-library' || backup.version !== 1 || !Array.isArray(backup.materials)) {
    throw new AppError('INVALID_BACKUP', '这不是受支持的物料库备份文件');
  }
  if (backup.materials.length > 100_000) {
    throw new AppError('INVALID_BACKUP', '备份中的物料数量异常，无法恢复');
  }

  const restoredCategories = categoriesForBackup(backup.categories);
  const inputs: MaterialInput[] = [];
  const seenCodes = new Set<string>();
  const problems: string[] = [];
  backup.materials.forEach((item, index) => {
    if (!isRecord(item)) {
      problems.push(`第 ${index + 1} 条不是有效的物料记录`);
      return;
    }
    const raw: Partial<Record<MaterialFieldKey, unknown>> = {};
    for (const field of MATERIAL_FIELD_KEYS) raw[field] = item[field];
    const validation = validateMaterialInput(raw, { categories: restoredCategories });
    if (!validation.value) {
      const firstMessage = Object.values(validation.errors).find(Boolean);
      problems.push(`第 ${index + 1} 条：${firstMessage ?? '数据无效'}`);
      return;
    }
    const key = codeKey(validation.value.code);
    if (seenCodes.has(key)) {
      problems.push(`第 ${index + 1} 条：物料编码 ${validation.value.code} 在备份内重复`);
      return;
    }
    seenCodes.add(key);
    inputs.push(validation.value);
  });
  if (problems.length > 0) {
    const shown = problems.slice(0, 5).join('；');
    const more = problems.length > 5 ? `；另有 ${problems.length - 5} 个问题` : '';
    throw new AppError('INVALID_BACKUP', `备份未通过校验，当前物料未改动：${shown}${more}`);
  }

  const timestamp = nowIso();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('DELETE FROM materials');
    db.exec('DELETE FROM categories');
    for (const category of restoredCategories) insertCategoryDef(db, category, timestamp);
    for (const input of inputs) insertMaterial(db, input, timestamp);
    db.exec('COMMIT');
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback failures; keep the original error.
    }
    throw error;
  }
  return { restored: inputs.length };
}

function toErrorShape(error: unknown): { code: string; message: string } {
  if (error instanceof AppError) return { code: error.code, message: error.message };
  const raw = error instanceof Error ? error.message : String(error);
  if (/UNIQUE constraint failed: materials\.code/i.test(raw)) {
    return { code: 'DUPLICATE_CODE', message: '物料编码已存在，请更换后重试（不区分英文大小写）' };
  }
  if (/UNIQUE constraint failed: categories\.label/i.test(raw)) {
    return { code: 'DUPLICATE_CATEGORY', message: '分类名称已存在，请换一个名称' };
  }
  if (/FOREIGN KEY constraint failed/i.test(raw)) {
    return { code: 'CATEGORY_IN_USE', message: '分类仍被物料使用或已不存在，请刷新后重试' };
  }
  if (/CHECK constraint failed/i.test(raw)) {
    return { code: 'VALIDATION', message: '数据不符合约束，请检查类别、数量、单位和预警值' };
  }
  if (/database disk image is malformed|file is not a database/i.test(raw)) {
    return {
      code: 'DB_CORRUPT',
      message: '本机数据库无法读取。若反复出现，请清除本站数据后重开应用；此操作会删除本机物料。',
    };
  }
  console.error('[material-library] unexpected database error', error);
  return { code: 'DB_ERROR', message: '本机数据库操作失败，请重试' };
}

type Handler = (params: unknown) => Promise<unknown> | unknown;

let handlers: Record<string, Handler> = {};

function readOnly(handler: (db: Db, params: unknown) => unknown): Handler {
  return (params) => withDatabase((db) => handler(db, params));
}

function mutating(handler: (db: Db, params: unknown) => unknown): Handler {
  return async (params) => {
    const result = await withDatabase(async (db, sqlite) => {
      const value = await handler(db, params);
      await persistDb(db, sqlite);
      return value;
    });
    return result;
  };
}

function registerHandlers(): void {
  const database = sqlite3;
  if (!database) return;

  handlers = {
    init: () =>
      withDatabase(
        () => ({
          storage: hasIndexedDb ? 'indexeddb' : 'memory',
          sqliteVersion: database.version.libVersion,
          driver: 'sqlite-wasm',
        }) satisfies StorageStatus,
        { createIfMissing: true },
      ),
    listMaterials: readOnly((db, params) => listMaterials(db, params)),
    getAllMaterials: readOnly((db) => listAllMaterials(db)),
    listCategories: readOnly((db) => listCategoriesFromDb(db)),
    createCategory: mutating((db, params) => createCategory(db, params)),
    renameCategory: mutating((db, params) => renameCategory(db, params)),
    deleteCategory: mutating((db, params) => deleteCategory(db, params)),
    createMaterial: mutating((db, params) => createMaterial(db, params)),
    updateMaterial: mutating((db, params) => updateMaterial(db, params)),
    deleteMaterial: mutating((db, params) => deleteMaterial(db, params)),
    adjustQuantity: mutating((db, params) => adjustQuantity(db, params)),
    previewImport: readOnly(previewImportHandler),
    commitImport: mutating((db, params) => commitImport(db, params)),
    exportBackup: readOnly((db) => exportBackup(db)),
    restoreBackup: mutating((db, params) => restoreBackup(db, params)),
    exportSqlite: readOnly((db) => exportDbImage(db, database).slice()),
  };
}

async function ensureSqlite(): Promise<void> {
  if (!sqlite3) {
    sqlite3 = await sqlite3InitModule();
    registerHandlers();
  }
}

async function handleRequest(request: WorkerRequest): Promise<void> {
  try {
    await ensureSqlite();
    const handler = handlers[request.method];
    if (!handler) throw new AppError('UNKNOWN_METHOD', `未知的数据操作：${request.method}`);
    const result = await handler(request.params);
    workerScope.postMessage({ id: request.id, ok: true, result });
  } catch (error) {
    workerScope.postMessage({ id: request.id, ok: false, error: toErrorShape(error) });
  }
}

workerScope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  void handleRequest(event.data);
};
