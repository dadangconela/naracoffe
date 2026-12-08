const STORAGE_KEY = 'nara_coffe_attendance_v1';

export const DEFAULT_USERS = [
  {
    id: 'emp-1',
    name: 'Karyawan 1',
    position: 'Barista',
    role: 'employee',
    username: 'karyawan1',
    password: '123456',
    shiftStart: '08:00',
    shiftEnd: '16:00',
    offDayOfWeek: 1,
    isActive: true,
    baseSalary: 2000000,
    transportPerDay: 10000,
    overtimePerHour: 8000,
  },
  {
    id: 'emp-2',
    name: 'Karyawan 2',
    position: 'Barista',
    role: 'employee',
    username: 'karyawan2',
    password: '123456',
    shiftStart: '10:00',
    shiftEnd: '18:00',
    offDayOfWeek: 2,
    isActive: true,
    baseSalary: 2000000,
    transportPerDay: 10000,
    overtimePerHour: 8000,
  },
  {
    id: 'emp-3',
    name: 'Karyawan 3',
    position: 'Kasir / Barista',
    role: 'employee',
    username: 'karyawan3',
    password: '123456',
    shiftStart: '14:00',
    shiftEnd: '22:00',
    offDayOfWeek: 3,
    isActive: true,
    baseSalary: 2000000,
    transportPerDay: 10000,
    overtimePerHour: 8000,
  },
  {
    id: 'manager-1',
    name: 'Manager Operasional',
    position: 'Manager Operasional',
    role: 'manager',
    username: 'manager',
    password: 'manager123',
    shiftStart: '09:00',
    shiftEnd: '17:00',
    offDayOfWeek: 0,
    isActive: true,
    baseSalary: 3000000,
    transportPerDay: 15000,
    overtimePerHour: 10000,
  },
  {
    id: 'owner-1',
    name: 'Owner',
    position: 'Pemilik Kedai',
    role: 'owner',
    username: 'owner',
    password: 'owner123',
    shiftStart: '08:00',
    shiftEnd: '22:00',
    isActive: true,
  },
];

export const DEFAULT_SHOP_CONFIG = {
  shopName: 'Nara Coffe',
  lat: null,
  lng: null,
  radiusMeters: 50,
  lateToleranceMinutes: 10,
  defaultBaseSalary: 2000000,
  defaultTransportPerDay: 10000,
  defaultOvertimePerHour: 8000,
  enableBrowserNotif: false,
  telegramBotToken: '',
  telegramChatId: '',
  notifyWebhookUrl: '',
};

function normalizeUser(u, config) {
  if (u.role === 'owner') {
    return {
      isActive: true,
      position: 'Pemilik Kedai',
      username: 'owner',
      password: 'owner123',
      ...u,
    };
  }
  return {
    position: 'Barista',
    username: (u.name || 'karyawan').toLowerCase().replace(/\s+/g, ''),
    password: '123456',
    shiftStart: '08:00',
    shiftEnd: '16:00',
    offDayOfWeek: 1,
    isActive: true,
    baseSalary: config.defaultBaseSalary ?? 2000000,
    transportPerDay: config.defaultTransportPerDay ?? 10000,
    overtimePerHour: config.defaultOvertimePerHour ?? 8000,
    photoUrl: '',
    birthPlace: '',
    birthDate: '',
    address: '',
    phone: '',
    joinDate: '',
    ...u,
  };
}

export function loadAppState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        users: DEFAULT_USERS,
        shopConfig: DEFAULT_SHOP_CONFIG,
        records: [],
        leaveRequests: [],
        kasbonRequests: [],
        overtimeRequests: [],
        offDayOverrides: [],
        managerReports: [],
        payrollAdjustments: {},
        payslips: [],
        activeUserId: 'emp-1',
      };
    }
    const parsed = JSON.parse(raw);
    const shopConfig = { ...DEFAULT_SHOP_CONFIG, ...(parsed.shopConfig || {}) };
    const rawUsers =
      Array.isArray(parsed.users) && parsed.users.length > 0
        ? parsed.users
        : DEFAULT_USERS;
    const users = rawUsers.map((u) => normalizeUser(u, shopConfig));
    const activeExists = users.some((u) => u.id === parsed.activeUserId);

    return {
      users,
      shopConfig,
      records: Array.isArray(parsed.records) ? parsed.records : [],
      leaveRequests: Array.isArray(parsed.leaveRequests) ? parsed.leaveRequests : [],
      kasbonRequests: Array.isArray(parsed.kasbonRequests) ? parsed.kasbonRequests : [],
      overtimeRequests: Array.isArray(parsed.overtimeRequests) ? parsed.overtimeRequests : [],
      offDayOverrides: Array.isArray(parsed.offDayOverrides) ? parsed.offDayOverrides : [],
      managerReports: Array.isArray(parsed.managerReports) ? parsed.managerReports : [],
      payrollAdjustments:
        parsed.payrollAdjustments && typeof parsed.payrollAdjustments === 'object'
          ? parsed.payrollAdjustments
          : {},
      payslips: Array.isArray(parsed.payslips) ? parsed.payslips : [],
      activeUserId: activeExists ? parsed.activeUserId : users[0].id,
    };
  } catch {
    return {
      users: DEFAULT_USERS,
      shopConfig: DEFAULT_SHOP_CONFIG,
      records: [],
      leaveRequests: [],
      kasbonRequests: [],
      payrollAdjustments: {},
      payslips: [],
      activeUserId: 'emp-1',
    };
  }
}

export function saveAppState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Abaikan jika kuota penyimpanan penuh
  }
}

export function getTodayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTimeID(isoString) {
  if (!isoString) return '-';
  const d = new Date(isoString);
  return d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatDateID(dateKey) {
  if (!dateKey) return '-';
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatLongDateID(date = new Date()) {
  return date.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function calculateLateMinutes(clockInIso, shiftStart, toleranceMinutes = 10) {
  if (!clockInIso || !shiftStart) return 0;
  const clockIn = new Date(clockInIso);
  const [sh, sm] = shiftStart.split(':').map(Number);
  const scheduled = new Date(clockIn);
  scheduled.setHours(sh, sm, 0, 0);
  const diffMin = Math.floor((clockIn.getTime() - scheduled.getTime()) / 60000);
  return diffMin > toleranceMinutes ? diffMin : 0;
}

export function calculateDurationMinutes(startIso, endIso) {
  if (!startIso || !endIso) return null;
  const diff = Math.max(0, new Date(endIso).getTime() - new Date(startIso).getTime());
  return Math.round(diff / 60000);
}

export function formatDuration(minutes) {
  if (minutes === null || minutes === undefined) return '-';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} mnt`;
  if (m === 0) return `${h} jam`;
  return `${h} jam ${m} mnt`;
}

function downloadCSV(filename, header, rows) {
  const csvContent = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportRecapCSV(users, records) {
  const header = ['Tanggal', 'Nama', 'Jam Masuk', 'Jarak Masuk (m)', 'Jam Pulang', 'Jarak Pulang (m)', 'Durasi (menit)', 'Status'];
  const userMap = Object.fromEntries(users.map((u) => [u.id, u.name]));
  const rows = records.map((r) => {
    const dur = calculateDurationMinutes(r.clockInAt, r.clockOutAt);
    const status = r.lateMinutes > 0 ? `Terlambat ${r.lateMinutes} mnt` : 'Tepat Waktu';
    return [
      r.dateKey,
      userMap[r.userId] || r.userId,
      formatTimeID(r.clockInAt),
      r.clockInDistance ?? '-',
      formatTimeID(r.clockOutAt),
      r.clockOutDistance ?? '-',
      dur ?? '-',
      status,
    ];
  });

  downloadCSV(`rekap-absensi-nara-coffe-${getTodayKey()}.csv`, header, rows);
}

export function exportPayrollCSV(payrollList, monthKey) {
  const header = [
    'Nama',
    'Jabatan',
    'Role',
    'Status',
    'Hari Kerja Wajib',
    'Hadir (hr)',
    'Sakit SKD Sah (hr)',
    'Lembur (jam)',
    'Gaji Pokok Penuh',
    'Gaji Pokok Prorata',
    'Transport',
    'Lembur (Rp)',
    'Bonus',
    'Kasbon Disetujui',
    'Potongan Manual',
    'Total Diterima',
    'Status Slip',
  ];
  const rows = payrollList.map(({ emp, calc, published }) => [
    emp.name,
    emp.position || 'Barista',
    emp.role === 'manager' ? 'Manager Operasional' : 'Karyawan',
    emp.isActive === false ? 'Nonaktif' : 'Aktif',
    calc.requiredWorkDays ?? '-',
    calc.presentDays,
    calc.paidSickDays ?? 0,
    calc.overtimeHours,
    calc.monthlyBaseSalary ?? calc.baseSalary,
    calc.baseSalary,
    calc.transportTotal,
    calc.overtimeTotal,
    calc.bonus,
    calc.kasbonTotal,
    calc.deduction,
    calc.netSalary,
    published ? 'Terbit' : 'Draft',
  ]);

  downloadCSV(`rekap-gaji-nara-coffe-${monthKey || getTodayKey()}.csv`, header, rows);
}

export function exportKasbonCSV(users, kasbonList, monthKey) {
  const userMap = Object.fromEntries(users.map((u) => [u.id, u.name]));
  const header = [
    'Tanggal Ajuan',
    'Nama',
    'Bulan Potong',
    'Diajukan (Rp)',
    'Disetujui (Rp)',
    'Alasan',
    'Catatan Owner',
    'Status',
  ];
  const rows = kasbonList.map((k) => [
    k.createdAt ? k.createdAt.slice(0, 10) : '-',
    userMap[k.userId] || k.userId,
    k.monthKey,
    k.amount,
    k.status === 'Disetujui' ? (k.approvedAmount ?? k.amount) : 0,
    k.reason,
    k.ownerNote || '-',
    k.status,
  ]);

  downloadCSV(`rekap-kasbon-nara-coffe-${monthKey || getTodayKey()}.csv`, header, rows);
}

export function exportLeaveCSV(users, leaveList, monthKey) {
  const userMap = Object.fromEntries(users.map((u) => [u.id, u.name]));
  const header = ['Tanggal', 'Nama', 'Jenis', 'Alasan', 'Status'];
  const rows = leaveList.map((l) => [
    l.dateKey,
    userMap[l.userId] || l.userId,
    l.type,
    l.reason,
    l.status,
  ]);

  downloadCSV(`rekap-izin-nara-coffe-${monthKey || getTodayKey()}.csv`, header, rows);
}

export function exportAuditLogCSV(logs, labelMap = {}) {
  const header = ['Waktu', 'Pelaku', 'Role', 'Aksi', 'Kode Aksi', 'Detail'];
  const rows = logs.map((log) => [
    log.createdAt || '-',
    log.actorName || '-',
    log.actorRole || '-',
    labelMap[log.action]?.label || log.action,
    log.action,
    log.detail || '-',
  ]);

  downloadCSV(`audit-log-nara-coffe-${getTodayKey()}.csv`, header, rows);
}
