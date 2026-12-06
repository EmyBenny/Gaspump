import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  OrderStatus,
  PaymentMethod,
  PlantSettings,
  ReportsSummary,
  SaleOrder,
  StockLedgerEntry,
  StockMovementType,
  StorageTank,
  User,
  UserRole,
} from '../src/types.js';
import { hashPassword } from './auth.js';

const IS_SERVERLESS = Boolean(
  process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.NOW_REGION
);

const DATA_DIR = IS_SERVERLESS
  ? path.join('/tmp', 'calorgrid-data')
  : path.resolve(process.cwd(), 'data');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'calorgrid.db');
const db = new DatabaseSync(DB_PATH);

try {
  db.exec('PRAGMA journal_mode = WAL;');
} catch {
  // Fallback cleanly if filesystem does not support WAL
}

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS plant_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    plant_name TEXT NOT NULL,
    plant_address TEXT NOT NULL,
    plant_phone TEXT NOT NULL,
    currency_symbol TEXT NOT NULL,
    default_price_per_kg REAL NOT NULL,
    low_stock_threshold_kg REAL NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('ADMIN', 'CASHIER', 'ATTENDANT')),
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tanks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    capacity_kg REAL NOT NULL,
    current_stock_kg REAL NOT NULL,
    low_stock_threshold_kg REAL NOT NULL DEFAULT 1000,
    is_active_dispensing INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sale_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_number TEXT NOT NULL UNIQUE,
    quantity_kg REAL NOT NULL,
    unit_price REAL NOT NULL,
    total_amount REAL NOT NULL,
    payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'BANK_TRANSFER', 'POS')),
    payment_reference TEXT,
    customer_name TEXT,
    customer_phone TEXT,
    cylinder_note TEXT,
    status TEXT NOT NULL CHECK (status IN ('PENDING_FILL', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
    tank_id INTEGER NOT NULL REFERENCES tanks(id),
    cashier_id INTEGER NOT NULL REFERENCES users(id),
    attendant_id INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL,
    accepted_at TEXT,
    completed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS stock_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tank_id INTEGER NOT NULL REFERENCES tanks(id),
    movement_type TEXT NOT NULL CHECK (movement_type IN ('SALE_DEDUCTION', 'RESTOCK', 'ADJUSTMENT')),
    quantity_delta_kg REAL NOT NULL,
    balance_before_kg REAL NOT NULL,
    balance_after_kg REAL NOT NULL,
    reference_code TEXT,
    notes TEXT,
    operator_id INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_orders_status ON sale_orders(status);
  CREATE INDEX IF NOT EXISTS idx_orders_created ON sale_orders(created_at);
  CREATE INDEX IF NOT EXISTS idx_ledger_created ON stock_ledger(created_at);
`);

// Ensure customer_phone column exists on pre-existing SQLite databases
const orderCols = db.prepare('PRAGMA table_info(sale_orders)').all() as Array<{ name: string }>;
if (!orderCols.some((c) => c.name === 'customer_phone')) {
  db.exec('ALTER TABLE sale_orders ADD COLUMN customer_phone TEXT');
}

function nowIso(): string {
  return new Date().toISOString();
}

// Seed default plant settings and initial bulk storage vessels if empty
const settingsCount = db.prepare('SELECT COUNT(*) as c FROM plant_settings').get() as { c: number };
if (settingsCount.c === 0) {
  db.prepare(
    `INSERT INTO plant_settings (
      id, plant_name, plant_address, plant_phone, currency_symbol, default_price_per_kg, low_stock_threshold_kg, updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    'CalorGrid LPG Plant — Ikeja Depot',
    'Plot 14 Industrial Gas Corridor, Lagos',
    '+234 800 225 6740',
    '₦',
    1250,
    1500,
    nowIso()
  );
} else {
  // Ensure currency switches from initial $ placeholder to Nigerian Naira (₦)
  const currentSettings = db
    .prepare('SELECT currency_symbol, default_price_per_kg FROM plant_settings WHERE id = 1')
    .get() as { currency_symbol: string; default_price_per_kg: number } | undefined;
  if (currentSettings && currentSettings.currency_symbol === '$') {
    const nextPrice =
      Math.abs(currentSettings.default_price_per_kg - 1.85) < 0.01
        ? 1250
        : currentSettings.default_price_per_kg;
    db.prepare(
      `UPDATE plant_settings
       SET currency_symbol = '₦', default_price_per_kg = ?, updated_at = ?
       WHERE id = 1`
    ).run(nextPrice, nowIso());
  }
}

const tanksCount = db.prepare('SELECT COUNT(*) as c FROM tanks').get() as { c: number };
if (tanksCount.c === 0) {
  const ts = nowIso();
  db.prepare(
    `INSERT INTO tanks (name, capacity_kg, current_stock_kg, low_stock_threshold_kg, is_active_dispensing, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run('Primary Vessel A (15T)', 15000, 11420, 1500, 1, ts);
  db.prepare(
    `INSERT INTO tanks (name, capacity_kg, current_stock_kg, low_stock_threshold_kg, is_active_dispensing, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run('Reserve Vessel B (10T)', 10000, 8600, 1000, 0, ts);

  db.prepare(
    `INSERT INTO stock_ledger (tank_id, movement_type, quantity_delta_kg, balance_before_kg, balance_after_kg, reference_code, notes, operator_id, created_at)
     VALUES (?, 'RESTOCK', ?, 0, ?, 'INIT-VESSEL-A', 'Initial commissioned bulk LPG stock', NULL, ?)`
  ).run(1, 11420, 11420, ts);
  db.prepare(
    `INSERT INTO stock_ledger (tank_id, movement_type, quantity_delta_kg, balance_before_kg, balance_after_kg, reference_code, notes, operator_id, created_at)
     VALUES (?, 'RESTOCK', ?, 0, ?, 'INIT-VESSEL-B', 'Initial reserve bulk LPG stock', NULL, ?)`
  ).run(2, 8600, 8600, ts);
}

function mapUser(row: Record<string, unknown>): User {
  return {
    id: Number(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    role: row.role as UserRole,
    isActive: Number(row.is_active) === 1,
    createdAt: String(row.created_at),
  };
}

function mapTank(row: Record<string, unknown>): StorageTank {
  return {
    id: Number(row.id),
    name: String(row.name),
    capacityKg: Number(row.capacity_kg),
    currentStockKg: Number(row.current_stock_kg),
    lowStockThresholdKg: Number(row.low_stock_threshold_kg),
    isActiveDispensing: Number(row.is_active_dispensing) === 1,
    updatedAt: String(row.updated_at),
  };
}

function mapOrder(row: Record<string, unknown>): SaleOrder {
  return {
    id: Number(row.id),
    receiptNumber: String(row.receipt_number),
    quantityKg: Number(row.quantity_kg),
    unitPrice: Number(row.unit_price),
    totalAmount: Number(row.total_amount),
    paymentMethod: row.payment_method as PaymentMethod,
    paymentReference: row.payment_reference ? String(row.payment_reference) : null,
    customerName: row.customer_name ? String(row.customer_name) : null,
    customerPhone: row.customer_phone ? String(row.customer_phone) : null,
    cylinderNote: row.cylinder_note ? String(row.cylinder_note) : null,
    status: row.status as OrderStatus,
    tankId: Number(row.tank_id),
    tankName: String(row.tank_name),
    cashierId: Number(row.cashier_id),
    cashierName: String(row.cashier_name),
    attendantId: row.attendant_id !== null ? Number(row.attendant_id) : null,
    attendantName: row.attendant_name ? String(row.attendant_name) : null,
    createdAt: String(row.created_at),
    acceptedAt: row.accepted_at ? String(row.accepted_at) : null,
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

export function needsInitialSetup(): boolean {
  const row = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'ADMIN'").get() as { c: number };
  return row.c === 0;
}

export function getPlantSettings(): PlantSettings {
  const row = db.prepare('SELECT * FROM plant_settings WHERE id = 1').get() as Record<string, unknown>;
  return {
    plantName: String(row.plant_name),
    plantAddress: String(row.plant_address),
    plantPhone: String(row.plant_phone),
    currencySymbol: String(row.currency_symbol),
    defaultPricePerKg: Number(row.default_price_per_kg),
    lowStockThresholdKg: Number(row.low_stock_threshold_kg),
    updatedAt: String(row.updated_at),
  };
}

export function updatePlantSettings(input: {
  plantName: string;
  plantAddress: string;
  plantPhone: string;
  currencySymbol: string;
  defaultPricePerKg: number;
  lowStockThresholdKg: number;
}): PlantSettings {
  const ts = nowIso();
  db.prepare(
    `UPDATE plant_settings
     SET plant_name = ?, plant_address = ?, plant_phone = ?, currency_symbol = ?,
         default_price_per_kg = ?, low_stock_threshold_kg = ?, updated_at = ?
     WHERE id = 1`
  ).run(
    input.plantName.trim(),
    input.plantAddress.trim(),
    input.plantPhone.trim(),
    input.currencySymbol.trim(),
    input.defaultPricePerKg,
    input.lowStockThresholdKg,
    ts
  );
  return getPlantSettings();
}

export function getUserWithPasswordByEmail(
  email: string
): { user: User; passwordHash: string } | null {
  const row = db
    .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)')
    .get(email.trim()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    user: mapUser(row),
    passwordHash: String(row.password_hash),
  };
}

export function getUserById(id: number): User | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapUser(row) : null;
}

export function listUsers(): User[] {
  const rows = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all() as Record<
    string,
    unknown
  >[];
  return rows.map(mapUser);
}

export function createUser(input: {
  fullName: string;
  email: string;
  role: UserRole;
  password: string;
}): User {
  const ts = nowIso();
  const pwHash = hashPassword(input.password);
  const res = db
    .prepare(
      `INSERT INTO users (full_name, email, role, password_hash, is_active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    )
    .run(input.fullName.trim(), input.email.trim().toLowerCase(), input.role, pwHash, ts);
  return getUserById(Number(res.lastInsertRowid))!;
}

export function updateUser(
  id: number,
  input: { fullName?: string; role?: UserRole; isActive?: boolean; password?: string }
): User | null {
  const existing = getUserById(id);
  if (!existing) return null;

  const fullName = input.fullName ? input.fullName.trim() : existing.fullName;
  const role = input.role ?? existing.role;
  const isActive = input.isActive !== undefined ? (input.isActive ? 1 : 0) : existing.isActive ? 1 : 0;

  if (input.password && input.password.length >= 6) {
    const pwHash = hashPassword(input.password);
    db.prepare(
      'UPDATE users SET full_name = ?, role = ?, is_active = ?, password_hash = ? WHERE id = ?'
    ).run(fullName, role, isActive, pwHash, id);
  } else {
    db.prepare('UPDATE users SET full_name = ?, role = ?, is_active = ? WHERE id = ?').run(
      fullName,
      role,
      isActive,
      id
    );
  }

  return getUserById(id);
}

export function bootstrapInitialAdmin(input: {
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  plantName: string;
  currencySymbol: string;
  defaultPricePerKg: number;
  cashierAccount?: { fullName: string; email: string; password: string } | null;
  attendantAccount?: { fullName: string; email: string; password: string } | null;
}): User {
  db.exec('BEGIN IMMEDIATE');
  try {
    const existingAdmin = db
      .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'ADMIN'")
      .get() as { c: number };
    if (existingAdmin.c > 0) {
      throw new Error('SETUP_ALREADY_COMPLETED');
    }

    const ts = nowIso();
    db.prepare(
      `UPDATE plant_settings
       SET plant_name = ?, currency_symbol = ?, default_price_per_kg = ?, updated_at = ?
       WHERE id = 1`
    ).run(input.plantName.trim(), input.currencySymbol.trim(), input.defaultPricePerKg, ts);

    const adminHash = hashPassword(input.adminPassword);
    const adminRes = db
      .prepare(
        `INSERT INTO users (full_name, email, role, password_hash, is_active, created_at)
         VALUES (?, ?, 'ADMIN', ?, 1, ?)`
      )
      .run(input.adminName.trim(), input.adminEmail.trim().toLowerCase(), adminHash, ts);

    if (input.cashierAccount) {
      const cHash = hashPassword(input.cashierAccount.password);
      db.prepare(
        `INSERT INTO users (full_name, email, role, password_hash, is_active, created_at)
         VALUES (?, ?, 'CASHIER', ?, 1, ?)`
      ).run(
        input.cashierAccount.fullName.trim(),
        input.cashierAccount.email.trim().toLowerCase(),
        cHash,
        ts
      );
    }

    if (input.attendantAccount) {
      const aHash = hashPassword(input.attendantAccount.password);
      db.prepare(
        `INSERT INTO users (full_name, email, role, password_hash, is_active, created_at)
         VALUES (?, ?, 'ATTENDANT', ?, 1, ?)`
      ).run(
        input.attendantAccount.fullName.trim(),
        input.attendantAccount.email.trim().toLowerCase(),
        aHash,
        ts
      );
    }

    db.exec('COMMIT');
    return getUserById(Number(adminRes.lastInsertRowid))!;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function listTanks(): StorageTank[] {
  const rows = db
    .prepare('SELECT * FROM tanks ORDER BY is_active_dispensing DESC, id ASC')
    .all() as Record<string, unknown>[];
  return rows.map(mapTank);
}

export function createTank(input: {
  name: string;
  capacityKg: number;
  currentStockKg: number;
  lowStockThresholdKg: number;
  operatorId: number;
}): StorageTank {
  db.exec('BEGIN IMMEDIATE');
  try {
    const ts = nowIso();
    const res = db
      .prepare(
        `INSERT INTO tanks (name, capacity_kg, current_stock_kg, low_stock_threshold_kg, is_active_dispensing, updated_at)
         VALUES (?, ?, ?, ?, 0, ?)`
      )
      .run(
        input.name.trim(),
        input.capacityKg,
        input.currentStockKg,
        input.lowStockThresholdKg,
        ts
      );
    const tankId = Number(res.lastInsertRowid);
    if (input.currentStockKg > 0) {
      db.prepare(
        `INSERT INTO stock_ledger (tank_id, movement_type, quantity_delta_kg, balance_before_kg, balance_after_kg, reference_code, notes, operator_id, created_at)
         VALUES (?, 'RESTOCK', ?, 0, ?, ?, 'New tank commissioned', ?, ?)`
      ).run(
        tankId,
        input.currentStockKg,
        input.currentStockKg,
        `TANK-${tankId}-INIT`,
        input.operatorId,
        ts
      );
    }
    db.exec('COMMIT');
    const row = db.prepare('SELECT * FROM tanks WHERE id = ?').get(tankId) as Record<string, unknown>;
    return mapTank(row);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function activateTank(tankId: number): StorageTank {
  db.exec('BEGIN IMMEDIATE');
  try {
    const target = db.prepare('SELECT * FROM tanks WHERE id = ?').get(tankId) as
      | Record<string, unknown>
      | undefined;
    if (!target) {
      throw new Error('TANK_NOT_FOUND');
    }
    const ts = nowIso();
    db.prepare('UPDATE tanks SET is_active_dispensing = 0, updated_at = ?').run(ts);
    db.prepare('UPDATE tanks SET is_active_dispensing = 1, updated_at = ? WHERE id = ?').run(
      ts,
      tankId
    );
    db.exec('COMMIT');
    const updated = db.prepare('SELECT * FROM tanks WHERE id = ?').get(tankId) as Record<
      string,
      unknown
    >;
    return mapTank(updated);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function adjustTankStock(input: {
  tankId: number;
  movementType: 'RESTOCK' | 'ADJUSTMENT';
  quantityDeltaKg: number;
  referenceCode?: string;
  notes?: string;
  operatorId: number;
}): StorageTank {
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT * FROM tanks WHERE id = ?').get(input.tankId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      throw new Error('TANK_NOT_FOUND');
    }
    const before = Number(row.current_stock_kg);
    const capacity = Number(row.capacity_kg);
    const after = Math.round((before + input.quantityDeltaKg) * 100) / 100;
    if (after < 0) {
      throw new Error('NEGATIVE_STOCK_NOT_ALLOWED');
    }
    if (after > capacity) {
      throw new Error('EXCEEDS_TANK_CAPACITY');
    }
    const ts = nowIso();
    db.prepare('UPDATE tanks SET current_stock_kg = ?, updated_at = ? WHERE id = ?').run(
      after,
      ts,
      input.tankId
    );
    db.prepare(
      `INSERT INTO stock_ledger (tank_id, movement_type, quantity_delta_kg, balance_before_kg, balance_after_kg, reference_code, notes, operator_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      input.tankId,
      input.movementType,
      input.quantityDeltaKg,
      before,
      after,
      input.referenceCode?.trim() || null,
      input.notes?.trim() || null,
      input.operatorId,
      ts
    );
    db.exec('COMMIT');
    const updated = db.prepare('SELECT * FROM tanks WHERE id = ?').get(input.tankId) as Record<
      string,
      unknown
    >;
    return mapTank(updated);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function listStockLedger(limit = 100): StockLedgerEntry[] {
  const rows = db
    .prepare(
      `SELECT l.*, t.name as tank_name, u.full_name as operator_name
       FROM stock_ledger l
       JOIN tanks t ON t.id = l.tank_id
       LEFT JOIN users u ON u.id = l.operator_id
       ORDER BY l.id DESC
       LIMIT ?`
    )
    .all(limit) as Record<string, unknown>[];

  return rows.map((row) => ({
    id: Number(row.id),
    tankId: Number(row.tank_id),
    tankName: String(row.tank_name),
    movementType: row.movement_type as StockMovementType,
    quantityDeltaKg: Number(row.quantity_delta_kg),
    balanceBeforeKg: Number(row.balance_before_kg),
    balanceAfterKg: Number(row.balance_after_kg),
    referenceCode: row.reference_code ? String(row.reference_code) : null,
    notes: row.notes ? String(row.notes) : null,
    operatorId: row.operator_id !== null ? Number(row.operator_id) : null,
    operatorName: row.operator_name ? String(row.operator_name) : null,
    createdAt: String(row.created_at),
  }));
}

function getOrderByIdInternal(id: number): SaleOrder | null {
  const row = db
    .prepare(
      `SELECT o.*, t.name as tank_name, c.full_name as cashier_name, a.full_name as attendant_name
       FROM sale_orders o
       JOIN tanks t ON t.id = o.tank_id
       JOIN users c ON c.id = o.cashier_id
       LEFT JOIN users a ON a.id = o.attendant_id
       WHERE o.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapOrder(row) : null;
}

export function createSaleOrder(input: {
  quantityKg: number;
  unitPrice: number;
  paymentMethod: PaymentMethod;
  paymentReference?: string;
  customerName?: string;
  customerPhone?: string;
  cylinderNote?: string;
  cashierId: number;
}): { order: SaleOrder; tanks: StorageTank[] } {
  db.exec('BEGIN IMMEDIATE');
  try {
    const activeTank = db
      .prepare('SELECT * FROM tanks WHERE is_active_dispensing = 1 LIMIT 1')
      .get() as Record<string, unknown> | undefined;

    if (!activeTank) {
      throw new Error('NO_ACTIVE_TANK');
    }

    const tankId = Number(activeTank.id);
    const beforeStock = Number(activeTank.current_stock_kg);
    const qty = Math.round(input.quantityKg * 100) / 100;
    const unitPrice = Math.round(input.unitPrice * 100) / 100;

    if (beforeStock < qty) {
      throw new Error('INSUFFICIENT_STOCK');
    }

    const afterStock = Math.round((beforeStock - qty) * 100) / 100;
    const totalAmount = Math.round(qty * unitPrice * 100) / 100;
    const ts = nowIso();
    const year = new Date().getUTCFullYear();

    // Generate next sequential receipt number for the year
    const seqRow = db
      .prepare("SELECT COUNT(*) as c FROM sale_orders WHERE receipt_number LIKE ?")
      .get(`LPG-${year}-%`) as { c: number };
    const nextNum = String(seqRow.c + 1).padStart(4, '0');
    const receiptNumber = `LPG-${year}-${nextNum}`;

    db.prepare('UPDATE tanks SET current_stock_kg = ?, updated_at = ? WHERE id = ?').run(
      afterStock,
      ts,
      tankId
    );

    const orderRes = db
      .prepare(
        `INSERT INTO sale_orders (
          receipt_number, quantity_kg, unit_price, total_amount, payment_method,
          payment_reference, customer_name, customer_phone, cylinder_note, status, tank_id, cashier_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_FILL', ?, ?, ?)`
      )
      .run(
        receiptNumber,
        qty,
        unitPrice,
        totalAmount,
        input.paymentMethod,
        input.paymentReference?.trim() || null,
        input.customerName?.trim() || null,
        input.customerPhone?.trim() || null,
        input.cylinderNote?.trim() || null,
        tankId,
        input.cashierId,
        ts
      );

    const orderId = Number(orderRes.lastInsertRowid);

    db.prepare(
      `INSERT INTO stock_ledger (tank_id, movement_type, quantity_delta_kg, balance_before_kg, balance_after_kg, reference_code, notes, operator_id, created_at)
       VALUES (?, 'SALE_DEDUCTION', ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      tankId,
      -qty,
      beforeStock,
      afterStock,
      receiptNumber,
      `POS sale (${input.paymentMethod})`,
      input.cashierId,
      ts
    );

    db.exec('COMMIT');
    return {
      order: getOrderByIdInternal(orderId)!,
      tanks: listTanks(),
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function acceptOrderForFilling(orderId: number, attendantId: number): SaleOrder {
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db.prepare('SELECT * FROM sale_orders WHERE id = ?').get(orderId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      throw new Error('ORDER_NOT_FOUND');
    }
    if (existing.status !== 'PENDING_FILL') {
      throw new Error('ORDER_ALREADY_CLAIMED');
    }
    const ts = nowIso();
    db.prepare(
      `UPDATE sale_orders SET status = 'IN_PROGRESS', attendant_id = ?, accepted_at = ? WHERE id = ?`
    ).run(attendantId, ts, orderId);
    db.exec('COMMIT');
    return getOrderByIdInternal(orderId)!;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function completeOrderFilling(orderId: number, attendantId: number): SaleOrder {
  db.exec('BEGIN IMMEDIATE');
  try {
    const existing = db.prepare('SELECT * FROM sale_orders WHERE id = ?').get(orderId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      throw new Error('ORDER_NOT_FOUND');
    }
    if (existing.status === 'COMPLETED') {
      throw new Error('ORDER_ALREADY_COMPLETED');
    }
    if (existing.status === 'CANCELLED') {
      throw new Error('ORDER_CANCELLED');
    }
    const ts = nowIso();
    const resolvedAttendant = existing.attendant_id !== null ? Number(existing.attendant_id) : attendantId;
    const acceptedAt = existing.accepted_at ? String(existing.accepted_at) : ts;

    db.prepare(
      `UPDATE sale_orders
       SET status = 'COMPLETED', attendant_id = ?, accepted_at = ?, completed_at = ?
       WHERE id = ?`
    ).run(resolvedAttendant, acceptedAt, ts, orderId);
    db.exec('COMMIT');
    return getOrderByIdInternal(orderId)!;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function listOrders(filters?: {
  status?: string;
  paymentMethod?: string;
  search?: string;
  limit?: number;
}): SaleOrder[] {
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (filters?.status && filters.status !== 'ALL') {
    conditions.push('o.status = ?');
    params.push(filters.status);
  }
  if (filters?.paymentMethod && filters.paymentMethod !== 'ALL') {
    conditions.push('o.payment_method = ?');
    params.push(filters.paymentMethod);
  }
  if (filters?.search && filters.search.trim().length > 0) {
    const q = `%${filters.search.trim()}%`;
    conditions.push(
      '(o.receipt_number LIKE ? OR COALESCE(o.customer_name, \'\') LIKE ? OR COALESCE(o.payment_reference, \'\') LIKE ? OR c.full_name LIKE ?)'
    );
    params.push(q, q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = filters?.limit && filters.limit > 0 ? Math.min(filters.limit, 500) : 200;
  params.push(limit);

  const rows = db
    .prepare(
      `SELECT o.*, t.name as tank_name, c.full_name as cashier_name, a.full_name as attendant_name
       FROM sale_orders o
       JOIN tanks t ON t.id = o.tank_id
       JOIN users c ON c.id = o.cashier_id
       LEFT JOIN users a ON a.id = o.attendant_id
       ${whereClause}
       ORDER BY o.id DESC
       LIMIT ?`
    )
    .all(...params) as Record<string, unknown>[];

  return rows.map(mapOrder);
}

export function getReportsSummary(options?: {
  days?: number;
  from?: string;
  to?: string;
}): ReportsSummary {
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

  let startIso: string;
  let endIso: string;

  if (options?.from && dateRegex.test(options.from) && options?.to && dateRegex.test(options.to)) {
    startIso = options.from <= options.to ? options.from : options.to;
    endIso = options.from <= options.to ? options.to : options.from;
  } else {
    const safeDays = Math.min(Math.max(options?.days ?? 7, 1), 90);
    const startDate = new Date();
    startDate.setUTCDate(startDate.getUTCDate() - (safeDays - 1));
    startIso = startDate.toISOString().slice(0, 10);
    endIso = todayPrefix;
  }

  const todayStats = db
    .prepare(
      `SELECT
         COALESCE(SUM(total_amount), 0) as rev,
         COALESCE(SUM(quantity_kg), 0) as vol,
         COUNT(*) as cnt,
         COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END), 0) as completed_cnt
       FROM sale_orders
       WHERE substr(created_at, 1, 10) = ? AND status != 'CANCELLED'`
    )
    .get(todayPrefix) as { rev: number; vol: number; cnt: number; completed_cnt: number };

  const periodStats = db
    .prepare(
      `SELECT
         COALESCE(SUM(total_amount), 0) as rev,
         COALESCE(SUM(quantity_kg), 0) as vol,
         COUNT(*) as cnt,
         COALESCE(SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END), 0) as completed_cnt
       FROM sale_orders
       WHERE substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) <= ? AND status != 'CANCELLED'`
    )
    .get(startIso, endIso) as { rev: number; vol: number; cnt: number; completed_cnt: number };

  const queueStats = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status = 'PENDING_FILL' THEN 1 ELSE 0 END), 0) as pending_cnt,
         COALESCE(SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END), 0) as progress_cnt
       FROM sale_orders`
    )
    .get() as { pending_cnt: number; progress_cnt: number };

  const tankStats = db
    .prepare(
      `SELECT COALESCE(SUM(current_stock_kg), 0) as stock, COALESCE(SUM(capacity_kg), 0) as cap FROM tanks`
    )
    .get() as { stock: number; cap: number };

  const dailyRows = db
    .prepare(
      `SELECT
         substr(created_at, 1, 10) as d,
         COALESCE(SUM(total_amount), 0) as revenue,
         COALESCE(SUM(quantity_kg), 0) as volume_kg,
         COUNT(*) as orders_count
       FROM sale_orders
       WHERE substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) <= ? AND status != 'CANCELLED'
       GROUP BY substr(created_at, 1, 10)
       ORDER BY d ASC`
    )
    .all(startIso, endIso) as Array<{
    d: string;
    revenue: number;
    volume_kg: number;
    orders_count: number;
  }>;

  const dailyMap = new Map(dailyRows.map((r) => [r.d, r]));
  const dailySeries: ReportsSummary['dailySeries'] = [];

  const cursor = new Date(`${startIso}T00:00:00Z`);
  const endCursor = new Date(`${endIso}T00:00:00Z`);
  let guard = 0;
  while (cursor <= endCursor && guard < 90) {
    const key = cursor.toISOString().slice(0, 10);
    const found = dailyMap.get(key);
    dailySeries.push({
      date: key,
      revenue: found ? Number(found.revenue) : 0,
      volumeKg: found ? Number(found.volume_kg) : 0,
      ordersCount: found ? Number(found.orders_count) : 0,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard++;
  }

  const paymentRows = db
    .prepare(
      `SELECT
         payment_method,
         COALESCE(SUM(total_amount), 0) as total_amount,
         COUNT(*) as cnt
       FROM sale_orders
       WHERE substr(created_at, 1, 10) >= ? AND substr(created_at, 1, 10) <= ? AND status != 'CANCELLED'
       GROUP BY payment_method`
    )
    .all(startIso, endIso) as Array<{
    payment_method: PaymentMethod;
    total_amount: number;
    cnt: number;
  }>;

  const totalPeriodRev = paymentRows.reduce((acc, r) => acc + Number(r.total_amount), 0);
  const methods: PaymentMethod[] = ['CASH', 'BANK_TRANSFER', 'POS'];
  const paymentBreakdown = methods.map((m) => {
    const found = paymentRows.find((r) => r.payment_method === m);
    const amount = found ? Number(found.total_amount) : 0;
    const count = found ? Number(found.cnt) : 0;
    return {
      method: m,
      totalAmount: amount,
      count,
      percentage: totalPeriodRev > 0 ? Math.round((amount / totalPeriodRev) * 1000) / 10 : 0,
    };
  });

  return {
    todayRevenue: Number(todayStats.rev),
    todayVolumeKg: Number(todayStats.vol),
    todayOrdersCount: Number(todayStats.cnt),
    periodRevenue: Number(periodStats.rev),
    periodVolumeKg: Number(periodStats.vol),
    periodOrdersCount: Number(periodStats.cnt),
    periodCompletedCount: Number(periodStats.completed_cnt),
    pendingFillsCount: Number(queueStats.pending_cnt),
    inProgressFillsCount: Number(queueStats.progress_cnt),
    completedTodayCount: Number(todayStats.completed_cnt),
    totalInventoryKg: Number(tankStats.stock),
    totalCapacityKg: Number(tankStats.cap),
    dailySeries,
    paymentBreakdown,
  };
}
