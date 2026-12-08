import { calculateDurationMinutes } from './storage';

export function formatRupiah(amount) {
  const num = Number(amount || 0);
  return 'Rp ' + Math.round(num).toLocaleString('id-ID');
}

export const DAY_OF_WEEK_OPTIONS = [
  { value: 0, label: 'Minggu', short: 'Min' },
  { value: 1, label: 'Senin', short: 'Sen' },
  { value: 2, label: 'Selasa', short: 'Sel' },
  { value: 3, label: 'Rabu', short: 'Rab' },
  { value: 4, label: 'Kamis', short: 'Kam' },
  { value: 5, label: 'Jumat', short: 'Jum' },
  { value: 6, label: 'Sabtu', short: 'Sab' },
];

export function getDayOfWeekLabel(dayNum) {
  const found = DAY_OF_WEEK_OPTIONS.find((d) => d.value === Number(dayNum ?? 1));
  return found ? found.label : 'Senin';
}

export function isOperationalStaff(user) {
  return user?.role === 'employee' || user?.role === 'manager';
}

export function getRoleLabel(role) {
  if (role === 'superadmin') return 'Superadmin';
  if (role === 'owner') return 'Owner';
  if (role === 'manager') return 'Manager Operasional';
  return 'Karyawan';
}

export function isDateOffForEmployee(user, dateKey, offDayOverrides = []) {
  if (!user || !dateKey) return false;
  const override = (offDayOverrides || []).find(
    (o) => o.userId === user.id && o.dateKey === dateKey
  );
  if (override) return Boolean(override.isOff);
  const [y, m, d] = dateKey.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return dow === Number(user.offDayOfWeek ?? 1);
}

export function computeMonthWorkSchedule(
  user,
  monthKey = getMonthKey(),
  offDayOverrides = []
) {
  const [year, month] = String(monthKey).split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  let offDaysCount = 0;

  for (let d = 1; d <= daysInMonth; d += 1) {
    const dk = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (isDateOffForEmployee(user, dk, offDayOverrides)) {
      offDaysCount += 1;
    }
  }

  const requiredWorkDays = Math.max(1, daysInMonth - offDaysCount);
  return { daysInMonth, offDaysCount, requiredWorkDays };
}

export function computeSkdDeadlineIso(createdAtIso, dateKey) {
  const base = createdAtIso
    ? new Date(createdAtIso)
    : new Date(`${dateKey || '2025-01-01'}T00:00:00`);
  const deadline = new Date(base.getTime() + 2 * 24 * 60 * 60 * 1000);
  return deadline.toISOString();
}

export function isSkdUploadLate(req, uploadedAtIso = new Date().toISOString()) {
  if (!req) return false;
  const deadlineIso =
    req.skdDeadlineAt || computeSkdDeadlineIso(req.createdAt, req.dateKey);
  return new Date(uploadedAtIso).getTime() > new Date(deadlineIso).getTime();
}

export function isPaidSickLeave(req) {
  return (
    req?.type === 'Sakit' &&
    req?.status === 'Disetujui' &&
    (req?.skdStatus === 'verified' || req?.isPaidSick === true)
  );
}

export function getMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthID(monthKey) {
  if (!monthKey) return '-';
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

export function getShiftDurationMinutes(shiftStart = '08:00', shiftEnd = '16:00') {
  const [sh, sm] = shiftStart.split(':').map(Number);
  const [eh, em] = shiftEnd.split(':').map(Number);
  let start = sh * 60 + sm;
  let end = eh * 60 + em;
  if (end <= start) {
    end += 24 * 60;
  }
  return end - start;
}

/**
 * Opsi B: Lembur hanya dihitung per jam penuh (setiap kelipatan 60 menit)
 * melebihi durasi shift harian karyawan.
 */
export function calculateOvertimeFullHours(record, user) {
  const workedMin = calculateDurationMinutes(record.clockInAt, record.clockOutAt);
  if (workedMin === null) return 0;
  const shiftMin = getShiftDurationMinutes(user.shiftStart, user.shiftEnd);
  const extraMin = Math.max(0, workedMin - shiftMin);
  return Math.floor(extraMin / 60);
}

export function calculateApprovedSplHours(
  userId,
  monthKey = getMonthKey(),
  overtimeRequests = []
) {
  return (overtimeRequests || [])
    .filter(
      (o) =>
        o.userId === userId &&
        String(o.dateKey || '').startsWith(monthKey) &&
        o.status === 'Disetujui'
    )
    .reduce(
      (sum, o) =>
        sum +
        Math.max(
          0,
          Number(
            o.approvedHours !== null && o.approvedHours !== undefined
              ? o.approvedHours
              : o.requestedHours || 0
          )
        ),
      0
    );
}

export function computeMonthlyPayroll(
  user,
  records,
  monthKey = getMonthKey(),
  adjustment = {},
  kasbonRequests = [],
  leaveRequests = [],
  offDayOverrides = [],
  overtimeRequests = []
) {
  const monthRecords = records.filter(
    (r) => r.userId === user.id && r.dateKey.startsWith(monthKey)
  );

  const presentDateSet = new Set(monthRecords.map((r) => r.dateKey));
  const presentDays = presentDateSet.size;
  const lateCount = monthRecords.filter((r) => r.lateMinutes > 0).length;
  const totalWorkedMinutes = monthRecords.reduce((acc, r) => {
    const dur = calculateDurationMinutes(r.clockInAt, r.clockOutAt);
    return acc + (dur || 0);
  }, 0);

  const monthLeaves = (leaveRequests || []).filter(
    (l) => l.userId === user.id && String(l.dateKey || '').startsWith(monthKey)
  );
  const paidSickDays = monthLeaves.filter(
    (l) => isPaidSickLeave(l) && !presentDateSet.has(l.dateKey)
  ).length;
  const unpaidLeaveDays = monthLeaves.filter(
    (l) =>
      l.status === 'Disetujui' &&
      !isPaidSickLeave(l) &&
      !presentDateSet.has(l.dateKey)
  ).length;

  const { daysInMonth, offDaysCount, requiredWorkDays } =
    computeMonthWorkSchedule(user, monthKey, offDayOverrides);

  // Lembur 100% dihitung dari SPL yang disetujui Owner (absen pulang lama tanpa SPL = 0 lembur)
  const splOvertimeHours = calculateApprovedSplHours(
    user.id,
    monthKey,
    overtimeRequests
  );
  const autoOvertimeHours = splOvertimeHours;

  const extraManualOvertimeHours = Math.max(0, Number(adjustment.extraOvertimeHours || 0));
  const overtimeHours = splOvertimeHours + extraManualOvertimeHours;

  const monthlyBaseSalary = Number(user.baseSalary ?? 2000000);
  const paidDays = presentDays + paidSickDays;
  const dailyRate = requiredWorkDays > 0 ? monthlyBaseSalary / requiredWorkDays : 0;
  const proratedBaseSalary =
    paidDays === requiredWorkDays
      ? monthlyBaseSalary
      : Math.round(dailyRate * paidDays);

  const transportPerDay = Number(user.transportPerDay ?? 10000);
  const overtimePerHour = Number(user.overtimePerHour ?? 8000);

  // Uang transport HANYA untuk hari hadir; sakit SKD tidak mendapat uang transport.
  const transportTotal = presentDays * transportPerDay;
  const overtimeTotal = overtimeHours * overtimePerHour;
  const bonus = Math.max(0, Number(adjustment.bonus || 0));
  const deduction = Math.max(0, Number(adjustment.deduction || 0));

  const approvedKasbons = (kasbonRequests || []).filter(
    (k) =>
      k.userId === user.id &&
      k.monthKey === monthKey &&
      k.status === 'Disetujui'
  );
  const kasbonTotal = approvedKasbons.reduce(
    (sum, k) =>
      sum +
      Math.max(
        0,
        Number(
          k.approvedAmount !== null && k.approvedAmount !== undefined
            ? k.approvedAmount
            : k.amount || 0
        )
      ),
    0
  );

  const grossSalary = proratedBaseSalary + transportTotal + overtimeTotal + bonus;
  const netSalary = Math.max(0, grossSalary - kasbonTotal - deduction);

  return {
    userId: user.id,
    employeeName: user.name,
    employeePosition: user.position || 'Karyawan',
    employeeRole: user.role || 'employee',
    monthKey,
    daysInMonth,
    offDaysCount,
    requiredWorkDays,
    presentDays,
    paidSickDays,
    unpaidLeaveDays,
    paidDays,
    lateCount,
    totalWorkedMinutes,
    splOvertimeHours,
    autoOvertimeHours,
    extraManualOvertimeHours,
    overtimeHours,
    monthlyBaseSalary,
    dailyRate: Math.round(dailyRate),
    baseSalary: proratedBaseSalary,
    proratedBaseSalary,
    transportPerDay,
    transportTotal,
    overtimePerHour,
    overtimeTotal,
    bonus,
    bonusNote: adjustment.bonusNote || '',
    kasbonTotal,
    kasbonCount: approvedKasbons.length,
    deduction,
    deductionNote: adjustment.deductionNote || '',
    grossSalary,
    netSalary,
  };
}

export function buildWhatsAppPayslipText(slip, shopName = 'Nara Coffe') {
  const hasProrata = Number(slip.requiredWorkDays || 0) > 0;
  const lines = [
    `*SLIP GAJI ${shopName.toUpperCase()}*`,
    `Periode: ${formatMonthID(slip.monthKey)}`,
    `Nama: ${slip.employeeName} (${slip.employeePosition || 'Karyawan'})`,
    `--------------------------------`,
  ];

  if (hasProrata) {
    lines.push(
      `Hari Kerja Wajib: ${slip.requiredWorkDays} hari (Libur/Off: ${slip.offDaysCount ?? 0} hr)`
    );
    lines.push(`Kehadiran: ${slip.presentDays} hari`);
    if (Number(slip.paidSickDays || 0) > 0) {
      lines.push(`Sakit SKD Sah: ${slip.paidSickDays} hari (dibayar, tanpa transport)`);
    }
    lines.push(
      `Gaji Pokok Prorata (${slip.paidDays ?? slip.presentDays}/${slip.requiredWorkDays} hr): ${formatRupiah(slip.baseSalary)}`
    );
  } else {
    lines.push(`Gaji Pokok: ${formatRupiah(slip.baseSalary)}`);
  }

  lines.push(
    `Uang Transportasi (${slip.presentDays} hari x ${formatRupiah(slip.transportPerDay)}): ${formatRupiah(slip.transportTotal)}`,
    `Uang Lembur (${slip.overtimeHours} jam x ${formatRupiah(slip.overtimePerHour)}): ${formatRupiah(slip.overtimeTotal)}`
  );

  if (slip.bonus > 0) {
    lines.push(
      `Bonus${slip.bonusNote ? ` (${slip.bonusNote})` : ''}: ${formatRupiah(slip.bonus)}`
    );
  }
  if (slip.kasbonTotal > 0) {
    lines.push(`Potongan Kasbon Disetujui: -${formatRupiah(slip.kasbonTotal)}`);
  }
  if (slip.deduction > 0) {
    lines.push(
      `Potongan Manual${slip.deductionNote ? ` (${slip.deductionNote})` : ''}: -${formatRupiah(slip.deduction)}`
    );
  }

  lines.push(`--------------------------------`);
  lines.push(`*Total Diterima: ${formatRupiah(slip.netSalary)}*`);
  return lines.join('\n');
}
