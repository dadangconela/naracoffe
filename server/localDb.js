import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const LOCAL_DB_DIR = path.resolve(process.cwd(), 'local-db');
const UPLOADS_DIR = path.join(LOCAL_DB_DIR, 'uploads');
const DB_PATH = path.join(LOCAL_DB_DIR, 'naracoffe.db');
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 hari

let dbInstance = null;

function ensureDirectories() {
  fs.mkdirSync(LOCAL_DB_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(plain, storedHash) {
  if (!storedHash || !String(storedHash).startsWith('scrypt$')) return false;
  const [, salt, hex] = String(storedHash).split('$');
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(String(plain), salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function sanitizeEmployee(row) {
  if (!row) return null;
  const { password_hash, password, ...safe } = row;
  return safe;
}

function createAuthError(message, statusCode = 401) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function initSchema(db) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS shop_config (
      id INTEGER PRIMARY KEY DEFAULT 1,
      shop_name TEXT NOT NULL DEFAULT 'Nara Coffe',
      lat REAL,
      lng REAL,
      radius_meters INTEGER NOT NULL DEFAULT 50,
      late_tolerance_minutes INTEGER NOT NULL DEFAULT 10,
      default_base_salary INTEGER NOT NULL DEFAULT 2000000,
      default_transport_per_day INTEGER NOT NULL DEFAULT 10000,
      default_overtime_per_hour INTEGER NOT NULL DEFAULT 8000,
      enable_browser_notif INTEGER NOT NULL DEFAULT 0,
      telegram_bot_token TEXT DEFAULT '',
      telegram_chat_id TEXT DEFAULT '',
      notify_webhook_url TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      position TEXT NOT NULL DEFAULT 'Barista',
      role TEXT NOT NULL CHECK (role IN ('employee', 'manager', 'owner', 'superadmin')) DEFAULT 'employee',
      username TEXT UNIQUE,
      password_hash TEXT,
      shift_start TEXT NOT NULL DEFAULT '08:00',
      shift_end TEXT NOT NULL DEFAULT '16:00',
      off_day_of_week INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      base_salary INTEGER NOT NULL DEFAULT 2000000,
      transport_per_day INTEGER NOT NULL DEFAULT 10000,
      overtime_per_hour INTEGER NOT NULL DEFAULT 8000,
      photo_url TEXT DEFAULT '',
      birth_place TEXT DEFAULT '',
      birth_date TEXT DEFAULT '',
      address TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      join_date TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_auth_sessions_user
      ON auth_sessions(user_id);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_name TEXT NOT NULL DEFAULT '',
      actor_role TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      detail TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      date_key TEXT NOT NULL,
      clock_in_at TEXT NOT NULL,
      clock_in_photo TEXT,
      clock_in_distance INTEGER,
      clock_out_at TEXT,
      clock_out_photo TEXT,
      clock_out_distance INTEGER,
      gps_accuracy INTEGER,
      gps_flag TEXT DEFAULT '',
      late_minutes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_attendance_user_date
      ON attendance_records(user_id, date_key DESC);

    CREATE TABLE IF NOT EXISTS leave_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      date_key TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Menunggu',
      skd_photo_url TEXT DEFAULT '',
      skd_uploaded_at TEXT DEFAULT '',
      skd_deadline_at TEXT DEFAULT '',
      skd_late INTEGER NOT NULL DEFAULT 0,
      skd_status TEXT NOT NULL DEFAULT 'none',
      is_paid_sick INTEGER NOT NULL DEFAULT 0,
      reviewed_by_name TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS off_day_overrides (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      date_key TEXT NOT NULL,
      is_off INTEGER NOT NULL DEFAULT 1,
      note TEXT DEFAULT '',
      updated_by TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_off_day_user_date
      ON off_day_overrides(user_id, date_key);

    CREATE TABLE IF NOT EXISTS manager_reports (
      id TEXT PRIMARY KEY,
      month_key TEXT NOT NULL,
      submitted_by_id TEXT NOT NULL,
      submitted_by_name TEXT NOT NULL,
      summary_json TEXT NOT NULL DEFAULT '{}',
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Terkirim',
      owner_read_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS overtime_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      date_key TEXT NOT NULL,
      requested_hours INTEGER NOT NULL DEFAULT 1,
      approved_hours INTEGER,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Menunggu',
      submitted_by_id TEXT NOT NULL DEFAULT '',
      submitted_by_name TEXT NOT NULL DEFAULT '',
      owner_note TEXT DEFAULT '',
      reviewed_by_name TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_overtime_user_date
      ON overtime_requests(user_id, date_key DESC);

    CREATE TABLE IF NOT EXISTS kasbon_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      month_key TEXT NOT NULL,
      amount INTEGER NOT NULL,
      approved_amount INTEGER,
      owner_note TEXT DEFAULT '',
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Menunggu',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payroll_adjustments (
      adj_key TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      month_key TEXT NOT NULL,
      bonus INTEGER NOT NULL DEFAULT 0,
      bonus_note TEXT DEFAULT '',
      deduction INTEGER NOT NULL DEFAULT 0,
      deduction_note TEXT DEFAULT '',
      extra_overtime_hours INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payslips (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      employee_name TEXT NOT NULL,
      employee_position TEXT DEFAULT 'Barista',
      month_key TEXT NOT NULL,
      required_work_days INTEGER NOT NULL DEFAULT 0,
      off_days_count INTEGER NOT NULL DEFAULT 0,
      present_days INTEGER NOT NULL DEFAULT 0,
      paid_sick_days INTEGER NOT NULL DEFAULT 0,
      overtime_hours INTEGER NOT NULL DEFAULT 0,
      monthly_base_salary INTEGER NOT NULL DEFAULT 0,
      base_salary INTEGER NOT NULL DEFAULT 0,
      transport_per_day INTEGER NOT NULL DEFAULT 0,
      transport_total INTEGER NOT NULL DEFAULT 0,
      overtime_per_hour INTEGER NOT NULL DEFAULT 0,
      overtime_total INTEGER NOT NULL DEFAULT 0,
      bonus INTEGER NOT NULL DEFAULT 0,
      bonus_note TEXT DEFAULT '',
      kasbon_total INTEGER NOT NULL DEFAULT 0,
      deduction INTEGER NOT NULL DEFAULT 0,
      deduction_note TEXT DEFAULT '',
      net_salary INTEGER NOT NULL DEFAULT 0,
      published_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Migrasi otomatis bila tabel employees lama belum mendukung role 'manager'
  const empTableSql =
    db
      .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='employees'")
      .get()?.sql || '';
  if (empTableSql && !empTableSql.includes("'manager'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    const oldCols = db.prepare('PRAGMA table_info(employees)').all().map((c) => c.name);
    db.exec(`
      CREATE TABLE employees_new (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        position TEXT NOT NULL DEFAULT 'Barista',
        role TEXT NOT NULL CHECK (role IN ('employee', 'manager', 'owner', 'superadmin')) DEFAULT 'employee',
        username TEXT UNIQUE,
        password_hash TEXT,
        shift_start TEXT NOT NULL DEFAULT '08:00',
        shift_end TEXT NOT NULL DEFAULT '16:00',
        off_day_of_week INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        base_salary INTEGER NOT NULL DEFAULT 2000000,
        transport_per_day INTEGER NOT NULL DEFAULT 10000,
        overtime_per_hour INTEGER NOT NULL DEFAULT 8000,
        photo_url TEXT DEFAULT '',
        birth_place TEXT DEFAULT '',
        birth_date TEXT DEFAULT '',
        address TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        join_date TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    const commonCols = [
      'id', 'name', 'position', 'role', 'username', 'password_hash',
      'shift_start', 'shift_end', 'is_active', 'base_salary',
      'transport_per_day', 'overtime_per_hour', 'photo_url',
      'birth_place', 'birth_date', 'address', 'phone', 'join_date', 'created_at',
    ].filter((c) => oldCols.includes(c));
    const colList = commonCols.join(', ');
    db.exec(`INSERT INTO employees_new (${colList}) SELECT ${colList} FROM employees;`);
    db.exec('DROP TABLE employees; ALTER TABLE employees_new RENAME TO employees;');
    db.exec('PRAGMA foreign_keys = ON;');
  }

  // Migrasi otomatis bila tabel employees lama masih memakai kolom `password` atau belum punya `off_day_of_week`
  const cols = db.prepare('PRAGMA table_info(employees)').all().map((c) => c.name);
  if (!cols.includes('password_hash')) {
    db.exec('ALTER TABLE employees ADD COLUMN password_hash TEXT');
  }
  if (!cols.includes('off_day_of_week')) {
    db.exec('ALTER TABLE employees ADD COLUMN off_day_of_week INTEGER NOT NULL DEFAULT 1');
  }
  if (cols.includes('password')) {
    const legacyRows = db
      .prepare('SELECT id, password FROM employees WHERE password_hash IS NULL')
      .all();
    const upd = db.prepare('UPDATE employees SET password_hash = ? WHERE id = ?');
    for (const r of legacyRows) {
      upd.run(hashPassword(r.password || '123456'), r.id);
    }
  }

  // Migrasi kolom baru kasbon_requests bila belum ada
  const kasbonCols = db.prepare('PRAGMA table_info(kasbon_requests)').all().map((c) => c.name);
  if (!kasbonCols.includes('approved_amount')) {
    db.exec('ALTER TABLE kasbon_requests ADD COLUMN approved_amount INTEGER');
  }
  if (!kasbonCols.includes('owner_note')) {
    db.exec("ALTER TABLE kasbon_requests ADD COLUMN owner_note TEXT DEFAULT ''");
  }

  // Migrasi kolom SKD pada leave_requests bila belum ada
  const leaveCols = db.prepare('PRAGMA table_info(leave_requests)').all().map((c) => c.name);
  if (!leaveCols.includes('skd_photo_url')) {
    db.exec("ALTER TABLE leave_requests ADD COLUMN skd_photo_url TEXT DEFAULT ''");
  }
  if (!leaveCols.includes('skd_uploaded_at')) {
    db.exec("ALTER TABLE leave_requests ADD COLUMN skd_uploaded_at TEXT DEFAULT ''");
  }
  if (!leaveCols.includes('skd_deadline_at')) {
    db.exec("ALTER TABLE leave_requests ADD COLUMN skd_deadline_at TEXT DEFAULT ''");
  }
  if (!leaveCols.includes('skd_late')) {
    db.exec('ALTER TABLE leave_requests ADD COLUMN skd_late INTEGER NOT NULL DEFAULT 0');
  }
  if (!leaveCols.includes('skd_status')) {
    db.exec("ALTER TABLE leave_requests ADD COLUMN skd_status TEXT NOT NULL DEFAULT 'none'");
  }
  if (!leaveCols.includes('is_paid_sick')) {
    db.exec('ALTER TABLE leave_requests ADD COLUMN is_paid_sick INTEGER NOT NULL DEFAULT 0');
  }
  if (!leaveCols.includes('reviewed_by_name')) {
    db.exec("ALTER TABLE leave_requests ADD COLUMN reviewed_by_name TEXT DEFAULT ''");
  }

  // Migrasi kolom prorata pada payslips bila belum ada
  const slipCols = db.prepare('PRAGMA table_info(payslips)').all().map((c) => c.name);
  if (!slipCols.includes('required_work_days')) {
    db.exec('ALTER TABLE payslips ADD COLUMN required_work_days INTEGER NOT NULL DEFAULT 0');
  }
  if (!slipCols.includes('off_days_count')) {
    db.exec('ALTER TABLE payslips ADD COLUMN off_days_count INTEGER NOT NULL DEFAULT 0');
  }
  if (!slipCols.includes('paid_sick_days')) {
    db.exec('ALTER TABLE payslips ADD COLUMN paid_sick_days INTEGER NOT NULL DEFAULT 0');
  }
  if (!slipCols.includes('monthly_base_salary')) {
    db.exec('ALTER TABLE payslips ADD COLUMN monthly_base_salary INTEGER NOT NULL DEFAULT 0');
  }

  seedInitialData(db);
}

function seedInitialData(db) {
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO shop_config (id, shop_name, updated_at) VALUES (1, 'Nara Coffe', ?)`
  ).run(nowIso);

  const insertEmp = db.prepare(`
    INSERT OR IGNORE INTO employees (
      id, name, position, role, username, password_hash, shift_start, shift_end,
      off_day_of_week, base_salary, transport_per_day, overtime_per_hour, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const defaults = [
    ['superadmin-1', 'Superadmin', 'Administrator Sistem', 'superadmin', 'superadmin', 'superadmin123', '08:00', '22:00', 0, 0, 0, 0],
    ['owner-1', 'Owner', 'Pemilik Kedai', 'owner', 'owner', 'owner123', '08:00', '22:00', 0, 0, 0, 0],
    ['manager-1', 'Manager Operasional', 'Manager Operasional', 'manager', 'manager', 'manager123', '09:00', '17:00', 0, 3000000, 15000, 10000],
    ['emp-1', 'Karyawan 1', 'Barista', 'employee', 'karyawan1', '123456', '08:00', '16:00', 1, 2000000, 10000, 8000],
    ['emp-2', 'Karyawan 2', 'Barista', 'employee', 'karyawan2', '123456', '10:00', '18:00', 2, 2000000, 10000, 8000],
    ['emp-3', 'Karyawan 3', 'Kasir / Barista', 'employee', 'karyawan3', '123456', '14:00', '22:00', 3, 2000000, 10000, 8000],
  ];

  for (const [id, name, position, role, username, rawPw, shiftStart, shiftEnd, offDay, baseSal, trans, ot] of defaults) {
    insertEmp.run(
      id,
      name,
      position,
      role,
      username,
      hashPassword(rawPw),
      shiftStart,
      shiftEnd,
      offDay,
      baseSal,
      trans,
      ot,
      nowIso
    );
  }
}

export function getLocalDb() {
  if (!dbInstance) {
    ensureDirectories();
    dbInstance = new DatabaseSync(DB_PATH);
    initSchema(dbInstance);
  }
  return dbInstance;
}

export function resetLocalDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  if (fs.existsSync(LOCAL_DB_DIR)) {
    fs.rmSync(LOCAL_DB_DIR, { recursive: true, force: true });
  }
  return getLocalDb();
}

export function getLocalDbPaths() {
  return { LOCAL_DB_DIR, UPLOADS_DIR, DB_PATH };
}

export function requireSessionLocal(token) {
  const clean = String(token || '').trim();
  if (!clean) {
    throw createAuthError('Sesi tidak ditemukan. Silakan masuk kembali.', 401);
  }
  const db = getLocalDb();
  const row = db
    .prepare(
      `SELECT e.*
       FROM auth_sessions s
       JOIN employees e ON e.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(hashToken(clean), new Date().toISOString());

  if (!row) {
    throw createAuthError('Sesi berakhir atau tidak valid. Silakan masuk kembali.', 401);
  }
  return row;
}

function writeAuditLocal(actor, action, detail = '') {
  try {
    const db = getLocalDb();
    db.prepare(
      `INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      actor?.id || '',
      actor?.name || '',
      actor?.role || '',
      action,
      String(detail || ''),
      new Date().toISOString()
    );
  } catch {
    // Abaikan kegagalan audit non-kritis
  }
}

function requireOwnerLocal(token) {
  const me = requireSessionLocal(token);
  if (me.role !== 'owner' && me.role !== 'superadmin') {
    throw createAuthError('Akses ditolak. Fitur ini khusus untuk Owner atau Superadmin.', 403);
  }
  return me;
}

function requireManagerOrOwnerLocal(token) {
  const me = requireSessionLocal(token);
  if (me.role !== 'manager' && me.role !== 'owner' && me.role !== 'superadmin') {
    throw createAuthError(
      'Akses ditolak. Fitur ini khusus untuk Manager Operasional, Owner, atau Superadmin.',
      403
    );
  }
  return me;
}

function requireSuperadminLocal(token) {
  const me = requireSessionLocal(token);
  if (me.role !== 'superadmin') {
    throw createAuthError('Akses ditolak. Fitur ini khusus untuk Superadmin.', 403);
  }
  return me;
}

export function loginLocal(username, password) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const rawPw = String(password || '');
  if (!cleanUser || !rawPw) {
    throw createAuthError('Masukkan username dan password Anda.', 400);
  }

  const db = getLocalDb();
  const emp = db
    .prepare('SELECT * FROM employees WHERE lower(username) = ?')
    .get(cleanUser);

  if (!emp || !verifyPassword(rawPw, emp.password_hash)) {
    throw createAuthError(
      'Username atau password salah. Periksa kembali data login Anda.',
      401
    );
  }

  if (emp.is_active === 0 && emp.role !== 'owner' && emp.role !== 'superadmin') {
    throw createAuthError(
      'Akun Anda sedang nonaktif. Hubungi Owner untuk mengaktifkan kembali.',
      403
    );
  }

  const nowIso = new Date().toISOString();
  db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').run(nowIso);

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare(
    'INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(hashToken(token), emp.id, expiresAt, nowIso);

  writeAuditLocal(emp, 'LOGIN', `Masuk sebagai ${emp.role} (${emp.username})`);

  return { token, user: sanitizeEmployee(emp) };
}

export function logoutLocal(token) {
  const clean = String(token || '').trim();
  if (!clean) return;
  const db = getLocalDb();
  db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(hashToken(clean));
}

function dispatchOwnerNotificationServer(title, message) {
  try {
    const db = getLocalDb();
    const shop = db.prepare('SELECT * FROM shop_config WHERE id = 1').get();
    if (!shop) return;

    const botToken = String(shop.telegram_bot_token || '').trim();
    const chatId = String(shop.telegram_chat_id || '').trim();
    if (botToken && chatId) {
      fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: `*${title}*\n${message}`,
          parse_mode: 'Markdown',
        }),
      }).catch(() => {});
    }

    const webhookUrl = String(shop.notify_webhook_url || '').trim();
    if (webhookUrl) {
      fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop: shop.shop_name || 'Nara Coffe',
          title,
          message,
          sentAt: new Date().toISOString(),
        }),
      }).catch(() => {});
    }
  } catch {
    // Abaikan kegagalan notifikasi agar tidak menghambat absen
  }
}

function getWibParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((p) => [p.type, p.value])
  );
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour === '24' ? 0 : parts.hour),
    minute: Number(parts.minute),
  };
}

export function fetchAllLocalData(token, monthsBack = 3) {
  const me = requireSessionLocal(token);
  const db = getLocalDb();
  const shop = db.prepare('SELECT * FROM shop_config WHERE id = 1').get() || null;

  let cutoffDate = null;
  let cutoffMonth = null;
  const mb = Number(monthsBack ?? 3);
  if (mb > 0) {
    const d = new Date();
    d.setMonth(d.getMonth() - mb);
    const wib = getWibParts(d);
    cutoffDate = wib.dateKey;
    cutoffMonth = cutoffDate.slice(0, 7);
  }

  if (me.role === 'owner' || me.role === 'superadmin') {
    const shopView =
      me.role === 'superadmin' || !shop
        ? shop
        : {
            ...shop,
            telegram_bot_token: '',
            telegram_chat_id: '',
            notify_webhook_url: '',
          };
    const empRows =
      me.role === 'superadmin'
        ? db.prepare('SELECT * FROM employees ORDER BY created_at ASC, id ASC').all()
        : db
            .prepare("SELECT * FROM employees WHERE role <> 'superadmin' ORDER BY created_at ASC, id ASC")
            .all();
    return {
      currentUserId: me.id,
      shopConfig: shopView,
      employees: empRows.map(sanitizeEmployee),
      attendanceRecords: cutoffDate
        ? db
            .prepare('SELECT * FROM attendance_records WHERE date_key >= ? ORDER BY clock_in_at DESC')
            .all(cutoffDate)
        : db.prepare('SELECT * FROM attendance_records ORDER BY clock_in_at DESC').all(),
      leaveRequests: cutoffDate
        ? db
            .prepare("SELECT * FROM leave_requests WHERE date_key >= ? OR status = 'Menunggu' ORDER BY created_at DESC")
            .all(cutoffDate)
        : db.prepare('SELECT * FROM leave_requests ORDER BY created_at DESC').all(),
      kasbonRequests: cutoffMonth
        ? db
            .prepare("SELECT * FROM kasbon_requests WHERE month_key >= ? OR status = 'Menunggu' ORDER BY created_at DESC")
            .all(cutoffMonth)
        : db.prepare('SELECT * FROM kasbon_requests ORDER BY created_at DESC').all(),
      payrollAdjustments: cutoffMonth
        ? db.prepare('SELECT * FROM payroll_adjustments WHERE month_key >= ?').all(cutoffMonth)
        : db.prepare('SELECT * FROM payroll_adjustments').all(),
      payslips: cutoffMonth
        ? db
            .prepare('SELECT * FROM payslips WHERE month_key >= ? ORDER BY published_at DESC')
            .all(cutoffMonth)
        : db.prepare('SELECT * FROM payslips ORDER BY published_at DESC').all(),
      offDayOverrides: cutoffDate
        ? db
            .prepare('SELECT * FROM off_day_overrides WHERE date_key >= ? ORDER BY date_key ASC')
            .all(cutoffDate)
        : db.prepare('SELECT * FROM off_day_overrides ORDER BY date_key ASC').all(),
      managerReports: db
        .prepare('SELECT * FROM manager_reports ORDER BY created_at DESC LIMIT 36')
        .all(),
      overtimeRequests: cutoffDate
        ? db
            .prepare("SELECT * FROM overtime_requests WHERE date_key >= ? OR status = 'Menunggu' ORDER BY created_at DESC")
            .all(cutoffDate)
        : db.prepare('SELECT * FROM overtime_requests ORDER BY created_at DESC').all(),
    };
  }

  if (me.role === 'manager') {
    const safeShop = shop
      ? {
          ...shop,
          enable_browser_notif: 0,
          telegram_bot_token: '',
          telegram_chat_id: '',
          notify_webhook_url: '',
        }
      : null;

    const teamRows = db
      .prepare("SELECT * FROM employees WHERE role = 'employee' OR id = ? ORDER BY created_at ASC, id ASC")
      .all(me.id);
    const teamIds = teamRows.map((r) => r.id);
    const placeholders = teamIds.map(() => '?').join(',');

    return {
      currentUserId: me.id,
      shopConfig: safeShop,
      employees: teamRows.map(sanitizeEmployee),
      attendanceRecords: cutoffDate
        ? db
            .prepare(
              `SELECT * FROM attendance_records WHERE user_id IN (${placeholders}) AND date_key >= ? ORDER BY clock_in_at DESC`
            )
            .all(...teamIds, cutoffDate)
        : db
            .prepare(
              `SELECT * FROM attendance_records WHERE user_id IN (${placeholders}) ORDER BY clock_in_at DESC`
            )
            .all(...teamIds),
      leaveRequests: cutoffDate
        ? db
            .prepare(
              `SELECT * FROM leave_requests WHERE user_id IN (${placeholders}) AND (date_key >= ? OR status = 'Menunggu') ORDER BY created_at DESC`
            )
            .all(...teamIds, cutoffDate)
        : db
            .prepare(
              `SELECT * FROM leave_requests WHERE user_id IN (${placeholders}) ORDER BY created_at DESC`
            )
            .all(...teamIds),
      kasbonRequests: cutoffMonth
        ? db
            .prepare("SELECT * FROM kasbon_requests WHERE user_id = ? AND (month_key >= ? OR status = 'Menunggu') ORDER BY created_at DESC")
            .all(me.id, cutoffMonth)
        : db
            .prepare('SELECT * FROM kasbon_requests WHERE user_id = ? ORDER BY created_at DESC')
            .all(me.id),
      payrollAdjustments: [],
      payslips: cutoffMonth
        ? db
            .prepare('SELECT * FROM payslips WHERE user_id = ? AND month_key >= ? ORDER BY published_at DESC')
            .all(me.id, cutoffMonth)
        : db
            .prepare('SELECT * FROM payslips WHERE user_id = ? ORDER BY published_at DESC')
            .all(me.id),
      offDayOverrides: cutoffDate
        ? db
            .prepare(
              `SELECT * FROM off_day_overrides WHERE user_id IN (${placeholders}) AND date_key >= ? ORDER BY date_key ASC`
            )
            .all(...teamIds, cutoffDate)
        : db
            .prepare(
              `SELECT * FROM off_day_overrides WHERE user_id IN (${placeholders}) ORDER BY date_key ASC`
            )
            .all(...teamIds),
      managerReports: db
        .prepare('SELECT * FROM manager_reports ORDER BY created_at DESC LIMIT 36')
        .all(),
      overtimeRequests: cutoffDate
        ? db
            .prepare(
              `SELECT * FROM overtime_requests WHERE user_id IN (${placeholders}) AND (date_key >= ? OR status = 'Menunggu') ORDER BY created_at DESC`
            )
            .all(...teamIds, cutoffDate)
        : db
            .prepare(
              `SELECT * FROM overtime_requests WHERE user_id IN (${placeholders}) ORDER BY created_at DESC`
            )
            .all(...teamIds),
    };
  }

  const safeShop = shop
    ? {
        ...shop,
        enable_browser_notif: 0,
        telegram_bot_token: '',
        telegram_chat_id: '',
        notify_webhook_url: '',
      }
    : null;

  return {
    currentUserId: me.id,
    shopConfig: safeShop,
    employees: [sanitizeEmployee(me)],
    attendanceRecords: cutoffDate
      ? db
          .prepare('SELECT * FROM attendance_records WHERE user_id = ? AND date_key >= ? ORDER BY clock_in_at DESC')
          .all(me.id, cutoffDate)
      : db
          .prepare('SELECT * FROM attendance_records WHERE user_id = ? ORDER BY clock_in_at DESC')
          .all(me.id),
    leaveRequests: cutoffDate
      ? db
          .prepare("SELECT * FROM leave_requests WHERE user_id = ? AND (date_key >= ? OR status = 'Menunggu') ORDER BY created_at DESC")
          .all(me.id, cutoffDate)
      : db
          .prepare('SELECT * FROM leave_requests WHERE user_id = ? ORDER BY created_at DESC')
          .all(me.id),
    kasbonRequests: cutoffMonth
      ? db
          .prepare("SELECT * FROM kasbon_requests WHERE user_id = ? AND (month_key >= ? OR status = 'Menunggu') ORDER BY created_at DESC")
          .all(me.id, cutoffMonth)
      : db
          .prepare('SELECT * FROM kasbon_requests WHERE user_id = ? ORDER BY created_at DESC')
          .all(me.id),
    payrollAdjustments: [],
    payslips: cutoffMonth
      ? db
          .prepare('SELECT * FROM payslips WHERE user_id = ? AND month_key >= ? ORDER BY published_at DESC')
          .all(me.id, cutoffMonth)
      : db
          .prepare('SELECT * FROM payslips WHERE user_id = ? ORDER BY published_at DESC')
          .all(me.id),
    offDayOverrides: cutoffDate
      ? db
          .prepare('SELECT * FROM off_day_overrides WHERE user_id = ? AND date_key >= ? ORDER BY date_key ASC')
          .all(me.id, cutoffDate)
      : db
          .prepare('SELECT * FROM off_day_overrides WHERE user_id = ? ORDER BY date_key ASC')
          .all(me.id),
    managerReports: [],
    overtimeRequests: cutoffDate
      ? db
          .prepare("SELECT * FROM overtime_requests WHERE user_id = ? AND (date_key >= ? OR status = 'Menunggu') ORDER BY created_at DESC")
          .all(me.id, cutoffDate)
      : db
          .prepare('SELECT * FROM overtime_requests WHERE user_id = ? ORDER BY created_at DESC')
          .all(me.id),
  };
}

export function saveShopConfigLocal(token, cfg) {
  const me = requireOwnerLocal(token);
  const db = getLocalDb();
  const prev = db.prepare('SELECT telegram_bot_token, telegram_chat_id, notify_webhook_url FROM shop_config WHERE id = 1').get();
  const tgToken = me.role === 'superadmin' ? cfg.telegram_bot_token || '' : prev?.telegram_bot_token || '';
  const tgChat = me.role === 'superadmin' ? cfg.telegram_chat_id || '' : prev?.telegram_chat_id || '';
  const whUrl = me.role === 'superadmin' ? cfg.notify_webhook_url || '' : prev?.notify_webhook_url || '';

  db.prepare(`
    INSERT INTO shop_config (
      id, shop_name, lat, lng, radius_meters, late_tolerance_minutes,
      default_base_salary, default_transport_per_day, default_overtime_per_hour,
      enable_browser_notif, telegram_bot_token, telegram_chat_id, notify_webhook_url, updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      shop_name = excluded.shop_name,
      lat = excluded.lat,
      lng = excluded.lng,
      radius_meters = excluded.radius_meters,
      late_tolerance_minutes = excluded.late_tolerance_minutes,
      default_base_salary = excluded.default_base_salary,
      default_transport_per_day = excluded.default_transport_per_day,
      default_overtime_per_hour = excluded.default_overtime_per_hour,
      enable_browser_notif = excluded.enable_browser_notif,
      telegram_bot_token = excluded.telegram_bot_token,
      telegram_chat_id = excluded.telegram_chat_id,
      notify_webhook_url = excluded.notify_webhook_url,
      updated_at = excluded.updated_at
  `).run(
    cfg.shop_name || 'Nara Coffe',
    cfg.lat ?? null,
    cfg.lng ?? null,
    Number(cfg.radius_meters ?? 50),
    Number(cfg.late_tolerance_minutes ?? 10),
    Number(cfg.default_base_salary ?? 2000000),
    Number(cfg.default_transport_per_day ?? 10000),
    Number(cfg.default_overtime_per_hour ?? 8000),
    cfg.enable_browser_notif ? 1 : 0,
    tgToken,
    tgChat,
    whUrl,
    cfg.updated_at || new Date().toISOString()
  );
  writeAuditLocal(me, 'UPDATE_SHOP_CONFIG', 'Memperbarui pengaturan kedai');
}

export function upsertEmployeeLocal(token, emp) {
  const me = requireOwnerLocal(token);
  const db = getLocalDb();
  const existing = db.prepare('SELECT password_hash, role FROM employees WHERE id = ?').get(emp.id);
  if (me.role === 'owner' && (existing?.role === 'superadmin' || emp.role === 'superadmin')) {
    throw createAuthError('Owner tidak dapat membuat atau mengubah akun Superadmin.', 403);
  }
  const rawPw = String(emp.password || '').trim();
  const nextHash = rawPw
    ? hashPassword(rawPw)
    : existing?.password_hash || hashPassword('123456');

  db.prepare(`
    INSERT INTO employees (
      id, name, position, role, username, password_hash, shift_start, shift_end,
      off_day_of_week, is_active, base_salary, transport_per_day, overtime_per_hour,
      photo_url, birth_place, birth_date, address, phone, join_date, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      position = excluded.position,
      role = excluded.role,
      username = excluded.username,
      password_hash = excluded.password_hash,
      shift_start = excluded.shift_start,
      shift_end = excluded.shift_end,
      off_day_of_week = excluded.off_day_of_week,
      is_active = excluded.is_active,
      base_salary = excluded.base_salary,
      transport_per_day = excluded.transport_per_day,
      overtime_per_hour = excluded.overtime_per_hour,
      photo_url = excluded.photo_url,
      birth_place = excluded.birth_place,
      birth_date = excluded.birth_date,
      address = excluded.address,
      phone = excluded.phone,
      join_date = excluded.join_date
  `).run(
    emp.id,
    emp.name,
    emp.position || 'Barista',
    emp.role || 'employee',
    String(emp.username || '').trim().toLowerCase(),
    nextHash,
    emp.shift_start || '08:00',
    emp.shift_end || '16:00',
    Number(emp.off_day_of_week ?? 1),
    emp.is_active === false ? 0 : 1,
    Number(emp.base_salary ?? 2000000),
    Number(emp.transport_per_day ?? 10000),
    Number(emp.overtime_per_hour ?? 8000),
    emp.photo_url || '',
    emp.birth_place || '',
    emp.birth_date || '',
    emp.address || '',
    emp.phone || '',
    emp.join_date || '',
    emp.created_at || new Date().toISOString()
  );

  if (emp.is_active === false) {
    db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(emp.id);
  }
  writeAuditLocal(me, 'UPSERT_ACCOUNT', `Simpan akun ${emp.name || emp.id} (${emp.role || 'employee'})`);
}

export function updateEmployeeScheduleLocal(token, payload) {
  const me = requireManagerOrOwnerLocal(token);
  const db = getLocalDb();
  const target = db.prepare('SELECT id, name, role FROM employees WHERE id = ?').get(payload.id);
  if (!target) {
    throw createAuthError('Data karyawan tidak ditemukan.', 404);
  }
  if (me.role === 'manager' && target.role !== 'employee') {
    throw createAuthError('Manager Operasional hanya dapat mengatur jadwal karyawan.', 403);
  }
  db.prepare(
    'UPDATE employees SET shift_start = ?, shift_end = ?, off_day_of_week = ? WHERE id = ?'
  ).run(
    payload.shift_start || '08:00',
    payload.shift_end || '16:00',
    Number(payload.off_day_of_week ?? 1),
    target.id
  );
  writeAuditLocal(
    me,
    'UPDATE_SCHEDULE',
    `Jadwal ${target.name}: ${payload.shift_start}-${payload.shift_end}, libur hari #${payload.off_day_of_week ?? 1}`
  );
}

export function upsertOffDayOverrideLocal(token, payload) {
  const me = requireManagerOrOwnerLocal(token);
  const db = getLocalDb();
  const target = db.prepare('SELECT id, name, role FROM employees WHERE id = ?').get(payload.user_id);
  if (!target) {
    throw createAuthError('Data karyawan tidak ditemukan.', 404);
  }
  if (me.role === 'manager' && target.role !== 'employee') {
    throw createAuthError('Manager Operasional hanya dapat mengubah libur karyawan.', 403);
  }
  const id = payload.id || `off-${payload.user_id}-${payload.date_key}`;
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO off_day_overrides (id, user_id, date_key, is_off, note, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, date_key) DO UPDATE SET
      is_off = excluded.is_off,
      note = excluded.note,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  `).run(
    id,
    payload.user_id,
    payload.date_key,
    payload.is_off ? 1 : 0,
    String(payload.note || ''),
    me.name,
    nowIso
  );
  writeAuditLocal(
    me,
    'UPSERT_OFF_OVERRIDE',
    `${target.name} (${payload.date_key}): ${payload.is_off ? 'Libur/Off' : 'Masuk Kerja'}`
  );
  return db.prepare('SELECT * FROM off_day_overrides WHERE user_id = ? AND date_key = ?').get(payload.user_id, payload.date_key);
}

export function deleteOffDayOverrideLocal(token, id) {
  const me = requireManagerOrOwnerLocal(token);
  const db = getLocalDb();
  db.prepare('DELETE FROM off_day_overrides WHERE id = ?').run(id);
  writeAuditLocal(me, 'DELETE_OFF_OVERRIDE', `Hapus penyesuaian libur ${id}`);
}

export function deleteEmployeeLocal(token, id) {
  const me = requireOwnerLocal(token);
  if (id === me.id) {
    throw createAuthError('Akun yang sedang aktif tidak dapat dihapus.', 400);
  }
  const db = getLocalDb();
  const target = db.prepare('SELECT name, role FROM employees WHERE id = ?').get(id);
  if (target?.role === 'superadmin') {
    throw createAuthError('Akun Superadmin tidak dapat dihapus.', 403);
  }
  db.prepare('DELETE FROM employees WHERE id = ?').run(id);
  writeAuditLocal(me, 'DELETE_ACCOUNT', `Hapus akun ${target?.name || id}`);
}

export function upsertAttendanceLocal(token, rec) {
  const me = requireManagerOrOwnerLocal(token);
  const db = getLocalDb();
  if (me.role === 'manager') {
    const target = db.prepare('SELECT role FROM employees WHERE id = ?').get(rec.user_id);
    if (target && target.role !== 'employee') {
      throw createAuthError('Manager Operasional hanya dapat mengoreksi absen karyawan.', 403);
    }
  }
  db.prepare(`
    INSERT INTO attendance_records (
      id, user_id, date_key, clock_in_at, clock_in_photo, clock_in_distance,
      clock_out_at, clock_out_photo, clock_out_distance, gps_accuracy, gps_flag, late_minutes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      user_id = excluded.user_id,
      date_key = excluded.date_key,
      clock_in_at = excluded.clock_in_at,
      clock_in_photo = excluded.clock_in_photo,
      clock_in_distance = excluded.clock_in_distance,
      clock_out_at = excluded.clock_out_at,
      clock_out_photo = excluded.clock_out_photo,
      clock_out_distance = excluded.clock_out_distance,
      gps_accuracy = excluded.gps_accuracy,
      gps_flag = excluded.gps_flag,
      late_minutes = excluded.late_minutes
  `).run(
    rec.id,
    rec.user_id,
    rec.date_key,
    rec.clock_in_at,
    rec.clock_in_photo ?? null,
    rec.clock_in_distance ?? null,
    rec.clock_out_at ?? null,
    rec.clock_out_photo ?? null,
    rec.clock_out_distance ?? null,
    rec.gps_accuracy ?? null,
    rec.gps_flag || '',
    Number(rec.late_minutes ?? 0),
    new Date().toISOString()
  );
  const saved = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(rec.id);
  writeAuditLocal(me, 'UPSERT_ATTENDANCE', `Koreksi absen ${rec.id}`);
  return saved;
}

export function recordAttendanceServerLocal(
  token,
  { mode, photoUrl, distanceMeters, gpsAccuracy, gpsFlag }
) {
  const me = requireSessionLocal(token);
  if (me.is_active === 0) {
    throw createAuthError('Akun nonaktif tidak dapat melakukan absensi.', 403);
  }

  const db = getLocalDb();
  const now = new Date();
  const nowIso = now.toISOString();
  const wib = getWibParts(now);
  const recordId = `${me.id}-${wib.dateKey}`;

  const shop = db.prepare('SELECT late_tolerance_minutes FROM shop_config WHERE id = 1').get();
  const tolerance = shop?.late_tolerance_minutes ?? 10;

  if (mode === 'in') {
    let lateMinutes = 0;
    if (me.shift_start) {
      const [sh, sm] = me.shift_start.split(':').map(Number);
      const nowTotalMin = wib.hour * 60 + wib.minute;
      const shiftTotalMin = sh * 60 + sm;
      const diffMin = nowTotalMin - shiftTotalMin;
      if (diffMin > tolerance) {
        lateMinutes = diffMin;
      }
    }

    db.prepare(`
      INSERT INTO attendance_records (
        id, user_id, date_key, clock_in_at, clock_in_photo, clock_in_distance,
        gps_accuracy, gps_flag, late_minutes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        clock_in_photo = COALESCE(excluded.clock_in_photo, attendance_records.clock_in_photo),
        clock_in_distance = COALESCE(excluded.clock_in_distance, attendance_records.clock_in_distance),
        gps_accuracy = COALESCE(excluded.gps_accuracy, attendance_records.gps_accuracy),
        gps_flag = CASE
          WHEN excluded.gps_flag IS NOT NULL AND excluded.gps_flag <> '' THEN excluded.gps_flag
          ELSE attendance_records.gps_flag
        END
    `).run(
      recordId,
      me.id,
      wib.dateKey,
      nowIso,
      photoUrl ?? null,
      distanceMeters ?? null,
      gpsAccuracy ?? null,
      gpsFlag || '',
      lateMinutes,
      nowIso
    );
  } else {
    db.prepare(`
      UPDATE attendance_records
      SET
        clock_out_at = ?,
        clock_out_photo = ?,
        clock_out_distance = ?,
        gps_accuracy = COALESCE(?, gps_accuracy),
        gps_flag = CASE
          WHEN ? IS NOT NULL AND ? <> '' THEN ?
          ELSE gps_flag
        END
      WHERE id = ?
    `).run(
      nowIso,
      photoUrl ?? null,
      distanceMeters ?? null,
      gpsAccuracy ?? null,
      gpsFlag || '',
      gpsFlag || '',
      gpsFlag || '',
      recordId
    );
  }

  const saved = db.prepare('SELECT * FROM attendance_records WHERE id = ?').get(recordId) || null;
  if (saved) {
    const shopRow = db.prepare('SELECT shop_name FROM shop_config WHERE id = 1').get();
    const shopName = shopRow?.shop_name || 'Nara Coffe';
    const hh = String(wib.hour).padStart(2, '0');
    const mm = String(wib.minute).padStart(2, '0');
    const distText = distanceMeters !== null && distanceMeters !== undefined ? ` (jarak ${distanceMeters} m).` : '.';
    const flagSuffix = gpsFlag ? `\nCatatan: ${gpsFlag}` : '';
    dispatchOwnerNotificationServer(
      `${shopName} | ${mode === 'in' ? 'Absen Masuk' : 'Absen Pulang'}`,
      `${me.name} ${mode === 'in' ? 'masuk' : 'pulang'} pukul ${hh}:${mm}${distText}${flagSuffix}`
    );
  }
  return saved;
}

export function deleteAttendanceLocal(token, id) {
  const me = requireManagerOrOwnerLocal(token);
  const db = getLocalDb();
  if (me.role === 'manager') {
    const rec = db.prepare('SELECT user_id FROM attendance_records WHERE id = ?').get(id);
    const target = rec ? db.prepare('SELECT role FROM employees WHERE id = ?').get(rec.user_id) : null;
    if (target && target.role !== 'employee') {
      throw createAuthError('Manager Operasional hanya dapat menghapus absen karyawan.', 403);
    }
  }
  db.prepare('DELETE FROM attendance_records WHERE id = ?').run(id);
  writeAuditLocal(me, 'DELETE_ATTENDANCE', `Hapus absen ${id}`);
}

export function insertLeaveLocal(token, req) {
  const me = requireSessionLocal(token);
  const db = getLocalDb();
  const createdAt = req.created_at || new Date().toISOString();
  const isSick = req.type === 'Sakit';
  const skdDeadlineAt = isSick
    ? new Date(new Date(createdAt).getTime() + 2 * 24 * 60 * 60 * 1000).toISOString()
    : '';
  const skdPhotoUrl = isSick ? String(req.skd_photo_url || '') : '';
  const skdUploadedAt = isSick && skdPhotoUrl ? createdAt : '';
  const skdStatus = isSick ? (skdPhotoUrl ? 'pending' : 'none') : 'none';

  db.prepare(`
    INSERT INTO leave_requests (
      id, user_id, type, date_key, reason, status,
      skd_photo_url, skd_uploaded_at, skd_deadline_at, skd_late, skd_status, is_paid_sick,
      created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?)
  `).run(
    req.id,
    me.id,
    req.type,
    req.date_key,
    req.reason,
    'Menunggu',
    skdPhotoUrl,
    skdUploadedAt,
    skdDeadlineAt,
    skdStatus,
    createdAt
  );
  const saved = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(req.id);
  const shopRow = db.prepare('SELECT shop_name FROM shop_config WHERE id = 1').get();
  dispatchOwnerNotificationServer(
    `${shopRow?.shop_name || 'Nara Coffe'} | Pengajuan ${req.type}`,
    `${me.name} mengajukan ${req.type} untuk ${req.date_key}: ${req.reason}`
  );
  return saved;
}

export function uploadLeaveSkdLocal(token, id, skdPhotoUrl) {
  const me = requireSessionLocal(token);
  const db = getLocalDb();
  const existing = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id);
  if (!existing) {
    throw createAuthError('Data pengajuan sakit tidak ditemukan.', 404);
  }
  if (existing.user_id !== me.id && me.role !== 'owner' && me.role !== 'superadmin') {
    throw createAuthError('Anda tidak berhak mengunggah SKD untuk pengajuan ini.', 403);
  }
  const nowIso = new Date().toISOString();
  const deadlineIso =
    existing.skd_deadline_at ||
    new Date(new Date(existing.created_at || nowIso).getTime() + 2 * 24 * 60 * 60 * 1000).toISOString();
  const isLate = new Date(nowIso).getTime() > new Date(deadlineIso).getTime() ? 1 : 0;

  db.prepare(`
    UPDATE leave_requests
    SET skd_photo_url = ?, skd_uploaded_at = ?, skd_deadline_at = ?, skd_late = ?, skd_status = 'pending'
    WHERE id = ?
  `).run(String(skdPhotoUrl || ''), nowIso, deadlineIso, isLate, id);

  writeAuditLocal(
    me,
    'UPLOAD_SKD',
    `Unggah SKD untuk ${id}${isLate ? ' (Terlambat > 2 hari)' : ''}`
  );
  return db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id);
}

export function updateLeaveStatusLocal(token, id, status, { skdStatus = null, isPaidSick = null } = {}) {
  const me = requireManagerOrOwnerLocal(token);
  const db = getLocalDb();
  const existing = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id);
  if (!existing) {
    throw createAuthError('Data pengajuan tidak ditemukan.', 404);
  }
  if (me.role === 'manager') {
    if (existing.user_id === me.id) {
      throw createAuthError('Manager Operasional tidak dapat menyetujui pengajuan pribadi sendiri. Pengajuan Anda diproses Owner.', 403);
    }
    const requester = db.prepare('SELECT role FROM employees WHERE id = ?').get(existing.user_id);
    if (requester && requester.role !== 'employee') {
      throw createAuthError('Manager Operasional hanya dapat memproses pengajuan karyawan.', 403);
    }
  }

  let nextSkdStatus = existing.skd_status || 'none';
  let nextIsPaidSick = existing.is_paid_sick ? 1 : 0;
  if (existing.type === 'Sakit') {
    if (status === 'Disetujui') {
      if (skdStatus === 'verified' || isPaidSick === true) {
        nextSkdStatus = 'verified';
        nextIsPaidSick = 1;
      } else {
        nextSkdStatus = skdStatus || (existing.skd_photo_url ? 'rejected' : 'none');
        nextIsPaidSick = 0;
      }
    } else if (status === 'Ditolak') {
      nextSkdStatus = existing.skd_photo_url ? 'rejected' : 'none';
      nextIsPaidSick = 0;
    }
  }

  db.prepare(
    'UPDATE leave_requests SET status = ?, skd_status = ?, is_paid_sick = ?, reviewed_by_name = ? WHERE id = ?'
  ).run(status, nextSkdStatus, nextIsPaidSick, me.name, id);

  writeAuditLocal(
    me,
    'UPDATE_LEAVE',
    `Izin ${id} -> ${status}${existing.type === 'Sakit' ? ` (SKD: ${nextSkdStatus}, Dibayar: ${nextIsPaidSick ? 'Ya' : 'Tidak'})` : ''}`
  );
  return db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id);
}

export function submitManagerReportLocal(token, payload) {
  const me = requireManagerOrOwnerLocal(token);
  const db = getLocalDb();
  const id = payload.id || `rep-${payload.month_key}-${Date.now()}`;
  const nowIso = new Date().toISOString();
  const summaryJson =
    typeof payload.summary_json === 'string'
      ? payload.summary_json
      : JSON.stringify(payload.summary || {});

  db.prepare(`
    INSERT INTO manager_reports (
      id, month_key, submitted_by_id, submitted_by_name, summary_json, notes, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'Terkirim', ?)
    ON CONFLICT(id) DO UPDATE SET
      summary_json = excluded.summary_json,
      notes = excluded.notes,
      status = 'Terkirim',
      created_at = excluded.created_at
  `).run(
    id,
    payload.month_key,
    me.id,
    me.name,
    summaryJson,
    String(payload.notes || ''),
    nowIso
  );

  writeAuditLocal(me, 'SUBMIT_MANAGER_REPORT', `Kirim laporan operasional bulan ${payload.month_key}`);
  return db.prepare('SELECT * FROM manager_reports WHERE id = ?').get(id);
}

export function markManagerReportReadLocal(token, id) {
  const me = requireOwnerLocal(token);
  const db = getLocalDb();
  const nowIso = new Date().toISOString();
  db.prepare(
    "UPDATE manager_reports SET status = 'Diterima Owner', owner_read_at = ? WHERE id = ?"
  ).run(nowIso, id);
  writeAuditLocal(me, 'READ_MANAGER_REPORT', `Tandai laporan ${id} diterima Owner`);
  return db.prepare('SELECT * FROM manager_reports WHERE id = ?').get(id);
}

export function insertOvertimeBatchLocal(token, payload) {
  const me = requireManagerOrOwnerLocal(token);
  const db = getLocalDb();
  const items = Array.isArray(payload.items) ? payload.items : [payload];
  const nowIso = new Date().toISOString();
  const insertStmt = db.prepare(`
    INSERT INTO overtime_requests (
      id, user_id, date_key, requested_hours, approved_hours, reason,
      status, submitted_by_id, submitted_by_name, owner_note, reviewed_by_name, created_at
    ) VALUES (?, ?, ?, ?, NULL, ?, 'Menunggu', ?, ?, '', '', ?)
  `);

  const savedList = [];
  for (const item of items) {
    const uid = String(item.user_id || '').trim();
    if (!uid) continue;
    if (me.role === 'manager' && uid !== me.id) {
      const target = db.prepare('SELECT role FROM employees WHERE id = ?').get(uid);
      if (target && target.role !== 'employee') {
        throw createAuthError('Manager Operasional hanya dapat mengajukan SPL untuk karyawan atau diri sendiri.', 403);
      }
    }
    const id = item.id || `spl-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const hours = Math.max(1, Math.round(Number(item.requested_hours || 1)));
    insertStmt.run(
      id,
      uid,
      item.date_key,
      hours,
      String(item.reason || ''),
      me.id,
      me.name,
      item.created_at || nowIso
    );
    const saved = db.prepare('SELECT * FROM overtime_requests WHERE id = ?').get(id);
    if (saved) savedList.push(saved);
  }

  writeAuditLocal(
    me,
    'SUBMIT_SPL',
    `Ajukan SPL untuk ${savedList.length} orang (${items[0]?.date_key || ''})`
  );
  return savedList;
}

export function updateOvertimeStatusLocal(
  token,
  id,
  status,
  { approvedHours = null, ownerNote = '' } = {}
) {
  const me = requireOwnerLocal(token);
  const db = getLocalDb();
  const existing = db.prepare('SELECT requested_hours FROM overtime_requests WHERE id = ?').get(id);
  if (!existing) {
    throw createAuthError('Data SPL lembur tidak ditemukan.', 404);
  }
  const finalHours =
    status === 'Disetujui'
      ? Math.max(
          0,
          Math.round(
            Number(
              approvedHours !== null && approvedHours !== undefined
                ? approvedHours
                : existing.requested_hours || 0
            )
          )
        )
      : null;

  db.prepare(
    'UPDATE overtime_requests SET status = ?, approved_hours = ?, owner_note = ?, reviewed_by_name = ? WHERE id = ?'
  ).run(status, finalHours, String(ownerNote || ''), me.name, id);

  writeAuditLocal(
    me,
    'UPDATE_SPL',
    `SPL ${id} -> ${status}${finalHours !== null ? ` (${finalHours} jam)` : ''}`
  );
  return db.prepare('SELECT * FROM overtime_requests WHERE id = ?').get(id);
}

export function insertKasbonLocal(token, req) {
  const me = requireSessionLocal(token);
  const db = getLocalDb();
  db.prepare(`
    INSERT INTO kasbon_requests (id, user_id, month_key, amount, reason, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.id,
    me.id,
    req.month_key,
    Math.max(0, Number(req.amount || 0)),
    req.reason || '',
    'Menunggu',
    req.created_at || new Date().toISOString()
  );
  const saved = db.prepare('SELECT * FROM kasbon_requests WHERE id = ?').get(req.id);
  const shopRow = db.prepare('SELECT shop_name FROM shop_config WHERE id = 1').get();
  dispatchOwnerNotificationServer(
    `${shopRow?.shop_name || 'Nara Coffe'} | Pengajuan Kasbon`,
    `${me.name} mengajukan kasbon Rp ${Number(req.amount || 0)} (${req.month_key}): ${req.reason || ''}`
  );
  return saved;
}

export function updateKasbonStatusLocal(token, id, status, approvedAmount = null, ownerNote = '') {
  const me = requireOwnerLocal(token);
  const db = getLocalDb();
  const existing = db.prepare('SELECT amount FROM kasbon_requests WHERE id = ?').get(id);
  const finalAmount =
    status === 'Disetujui'
      ? Math.max(
          0,
          Number(
            approvedAmount !== null && approvedAmount !== undefined
              ? approvedAmount
              : existing?.amount || 0
          )
        )
      : null;
  db.prepare(
    'UPDATE kasbon_requests SET status = ?, approved_amount = ?, owner_note = ? WHERE id = ?'
  ).run(status, finalAmount, String(ownerNote || ''), id);
  writeAuditLocal(
    me,
    'UPDATE_KASBON',
    `Kasbon ${id} -> ${status}${finalAmount !== null ? ` (Rp ${finalAmount})` : ''}`
  );
}

export function upsertAdjustmentLocal(token, adj) {
  requireOwnerLocal(token);
  const db = getLocalDb();
  db.prepare(`
    INSERT INTO payroll_adjustments (
      adj_key, user_id, month_key, bonus, bonus_note, deduction, deduction_note, extra_overtime_hours, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(adj_key) DO UPDATE SET
      bonus = excluded.bonus,
      bonus_note = excluded.bonus_note,
      deduction = excluded.deduction,
      deduction_note = excluded.deduction_note,
      extra_overtime_hours = excluded.extra_overtime_hours,
      updated_at = excluded.updated_at
  `).run(
    adj.adj_key,
    adj.user_id,
    adj.month_key,
    Number(adj.bonus || 0),
    adj.bonus_note || '',
    Number(adj.deduction || 0),
    adj.deduction_note || '',
    Number(adj.extra_overtime_hours || 0),
    adj.updated_at || new Date().toISOString()
  );
}

export function upsertPayslipLocal(token, slip) {
  requireOwnerLocal(token);
  const db = getLocalDb();
  db.prepare(`
    INSERT INTO payslips (
      id, user_id, employee_name, employee_position, month_key,
      required_work_days, off_days_count, present_days, paid_sick_days,
      overtime_hours, monthly_base_salary, base_salary, transport_per_day, transport_total,
      overtime_per_hour, overtime_total, bonus, bonus_note, kasbon_total,
      deduction, deduction_note, net_salary, published_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      employee_name = excluded.employee_name,
      employee_position = excluded.employee_position,
      required_work_days = excluded.required_work_days,
      off_days_count = excluded.off_days_count,
      present_days = excluded.present_days,
      paid_sick_days = excluded.paid_sick_days,
      overtime_hours = excluded.overtime_hours,
      monthly_base_salary = excluded.monthly_base_salary,
      base_salary = excluded.base_salary,
      transport_per_day = excluded.transport_per_day,
      transport_total = excluded.transport_total,
      overtime_per_hour = excluded.overtime_per_hour,
      overtime_total = excluded.overtime_total,
      bonus = excluded.bonus,
      bonus_note = excluded.bonus_note,
      kasbon_total = excluded.kasbon_total,
      deduction = excluded.deduction,
      deduction_note = excluded.deduction_note,
      net_salary = excluded.net_salary,
      published_at = excluded.published_at
  `).run(
    slip.id,
    slip.user_id,
    slip.employee_name,
    slip.employee_position || 'Barista',
    slip.month_key,
    Number(slip.required_work_days || 0),
    Number(slip.off_days_count || 0),
    Number(slip.present_days || 0),
    Number(slip.paid_sick_days || 0),
    Number(slip.overtime_hours || 0),
    Number(slip.monthly_base_salary || slip.base_salary || 0),
    Number(slip.base_salary || 0),
    Number(slip.transport_per_day || 0),
    Number(slip.transport_total || 0),
    Number(slip.overtime_per_hour || 0),
    Number(slip.overtime_total || 0),
    Number(slip.bonus || 0),
    slip.bonus_note || '',
    Number(slip.kasbon_total || 0),
    Number(slip.deduction || 0),
    slip.deduction_note || '',
    Number(slip.net_salary || 0),
    slip.published_at || new Date().toISOString()
  );
}

export function saveUploadedPhotoLocal(token, dataUrl, relPath) {
  requireSessionLocal(token);
  ensureDirectories();
  const safeRel = String(relPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\.\.+/g, '');
  if (!safeRel) return dataUrl;

  const [, base64] = String(dataUrl).split(',');
  if (!base64) return dataUrl;

  const targetPath = path.resolve(UPLOADS_DIR, safeRel);
  if (!targetPath.startsWith(UPLOADS_DIR)) {
    return dataUrl;
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, Buffer.from(base64, 'base64'));
  return `/api/local-db/uploads/${safeRel}?t=${Date.now()}`;
}

export function cleanupOldPhotosLocal(token, days = 90) {
  const me = requireSuperadminLocal(token);
  const db = getLocalDb();
  const safeDays = Math.max(7, Number(days || 90));
  const cutoff = new Date(Date.now() - safeDays * 86400000);
  const cutoffDate = getWibParts(cutoff).dateKey;

  const rows = db
    .prepare(
      `SELECT clock_in_photo, clock_out_photo FROM attendance_records
       WHERE date_key < ? AND (clock_in_photo IS NOT NULL OR clock_out_photo IS NOT NULL)`
    )
    .all(cutoffDate);

  let filesDeleted = 0;
  for (const row of rows) {
    for (const rawUrl of [row.clock_in_photo, row.clock_out_photo]) {
      if (!rawUrl || !String(rawUrl).startsWith('/api/local-db/uploads/')) continue;
      const rel = String(rawUrl)
        .slice('/api/local-db/uploads/'.length)
        .split('?')[0];
      const filePath = path.resolve(UPLOADS_DIR, rel);
      if (filePath.startsWith(UPLOADS_DIR) && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        filesDeleted += 1;
      }
    }
  }

  const info = db
    .prepare(
      `UPDATE attendance_records
       SET clock_in_photo = NULL, clock_out_photo = NULL
       WHERE date_key < ? AND (clock_in_photo IS NOT NULL OR clock_out_photo IS NOT NULL)`
    )
    .run(cutoffDate);

  writeAuditLocal(me, 'CLEANUP_PHOTOS', `Bersihkan foto > ${safeDays} hari (${Number(info.changes || 0)} catatan)`);

  return {
    cutoffDate,
    recordsCleaned: Number(info.changes || 0),
    filesDeleted,
  };
}

export function savePushSubscriptionLocal(token, sub) {
  const me = requireSessionLocal(token);
  const db = getLocalDb();
  db.prepare(`
    INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, user_agent, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET
      user_id = excluded.user_id,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      user_agent = excluded.user_agent,
      updated_at = excluded.updated_at
  `).run(
    String(sub.endpoint || '').trim(),
    me.id,
    String(sub.p256dh || '').trim(),
    String(sub.auth || '').trim(),
    String(sub.userAgent || ''),
    new Date().toISOString()
  );
}

export function deletePushSubscriptionLocal(token, endpoint) {
  const me = requireSessionLocal(token);
  const db = getLocalDb();
  db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').run(
    String(endpoint || '').trim(),
    me.id
  );
}

export function fetchSuperadminMetaLocal(token) {
  requireSuperadminLocal(token);
  const db = getLocalDb();
  const nowIso = new Date().toISOString();
  const currentHash = hashToken(token);

  const count = (sql, ...args) => Number(db.prepare(sql).get(...args)?.c || 0);
  const photosIn = count("SELECT COUNT(*) AS c FROM attendance_records WHERE clock_in_photo IS NOT NULL AND clock_in_photo <> ''");
  const photosOut = count("SELECT COUNT(*) AS c FROM attendance_records WHERE clock_out_photo IS NOT NULL AND clock_out_photo <> ''");

  const sessions = db
    .prepare(
      `SELECT s.token_hash, s.user_id, s.expires_at, s.created_at, e.name, e.role
       FROM auth_sessions s JOIN employees e ON e.id = s.user_id
       WHERE s.expires_at > ? ORDER BY s.created_at DESC`
    )
    .all(nowIso)
    .map((r) => ({
      tokenHash: r.token_hash,
      userId: r.user_id,
      userName: r.name,
      userRole: r.role,
      expiresAt: r.expires_at,
      createdAt: r.created_at,
      isCurrent: r.token_hash === currentHash,
    }));

  const pushDevices = db
    .prepare(
      `SELECT p.endpoint, p.user_id, p.user_agent, p.updated_at, e.name, e.role
       FROM push_subscriptions p JOIN employees e ON e.id = p.user_id
       ORDER BY p.updated_at DESC`
    )
    .all()
    .map((r) => ({
      endpoint: r.endpoint,
      userId: r.user_id,
      userName: r.name,
      userRole: r.role,
      userAgent: r.user_agent || '',
      updatedAt: r.updated_at,
    }));

  const auditLogs = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150')
    .all()
    .map((r) => ({
      id: r.id,
      actorId: r.actor_id,
      actorName: r.actor_name,
      actorRole: r.actor_role,
      action: r.action,
      detail: r.detail,
      createdAt: r.created_at,
    }));

  return {
    stats: {
      employeesCount: count('SELECT COUNT(*) AS c FROM employees'),
      attendanceCount: count('SELECT COUNT(*) AS c FROM attendance_records'),
      photosCount: photosIn + photosOut,
      leavesCount: count('SELECT COUNT(*) AS c FROM leave_requests'),
      kasbonsCount: count('SELECT COUNT(*) AS c FROM kasbon_requests'),
      payslipsCount: count('SELECT COUNT(*) AS c FROM payslips'),
      activeSessionsCount: sessions.length,
      pushDevicesCount: pushDevices.length,
    },
    sessions,
    pushDevices,
    auditLogs,
  };
}

export function revokeSessionLocal(token, targetHash) {
  const me = requireSuperadminLocal(token);
  const db = getLocalDb();
  db.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(String(targetHash || ''));
  writeAuditLocal(me, 'REVOKE_SESSION', `Paksa logout sesi ${String(targetHash || '').slice(0, 8)}`);
}

export function adminDeletePushSubscriptionLocal(token, endpoint) {
  const me = requireSuperadminLocal(token);
  const db = getLocalDb();
  db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(String(endpoint || '').trim());
  writeAuditLocal(me, 'DELETE_PUSH_DEVICE', 'Hapus perangkat push');
}

export function resetOperationalDataLocal(token) {
  const me = requireSuperadminLocal(token);
  const db = getLocalDb();
  db.exec(`
    DELETE FROM attendance_records;
    DELETE FROM leave_requests;
    DELETE FROM kasbon_requests;
    DELETE FROM payroll_adjustments;
    DELETE FROM payslips;
    DELETE FROM off_day_overrides;
    DELETE FROM manager_reports;
    DELETE FROM overtime_requests;
  `);
  writeAuditLocal(me, 'RESET_DATA', 'Mereset seluruh data operasional (absen, izin, kasbon, slip gaji)');
}
