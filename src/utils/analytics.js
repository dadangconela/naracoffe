import {
  calculateDurationMinutes,
  getTodayKey,
} from './storage';
import {
  calculateApprovedSplHours,
  computeMonthlyPayroll,
  getMonthKey,
  isDateOffForEmployee,
  isOperationalStaff,
} from './payroll';

export function shiftDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return getTodayKey(dt);
}

export function getLast7DaysMeta(now = new Date()) {
  const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const list = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(now.getDate() - i);
    list.push({
      dateKey: getTodayKey(d),
      shortDay: dayNames[d.getDay()],
      dayNum: d.getDate(),
    });
  }
  return list;
}

/**
 * Hitung peringatan cepat nyata yang butuh tindakan Owner hari ini:
 * 1. Karyawan aktif yang jam masuk shift-nya (+ toleransi) sudah lewat tapi belum absen.
 * 2. Karyawan yang lupa absen pulang pada tanggal sebelumnya.
 */
export function computeOwnerAlerts(
  users,
  records,
  shopConfig,
  now = new Date(),
  offDayOverrides = []
) {
  const todayKey = getTodayKey(now);
  const tolerance = Number(shopConfig.lateToleranceMinutes ?? 10);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const activeEmployees = users.filter(
    (u) => isOperationalStaff(u) && u.isActive !== false
  );

  const missedClockIn = [];
  for (const emp of activeEmployees) {
    if (isDateOffForEmployee(emp, todayKey, offDayOverrides)) continue;
    const hasToday = records.some(
      (r) => r.userId === emp.id && r.dateKey === todayKey
    );
    if (hasToday) continue;

    const [sh, sm] = (emp.shiftStart || '08:00').split(':').map(Number);
    const shiftStartMin = sh * 60 + sm;
    if (nowMinutes > shiftStartMin + tolerance) {
      missedClockIn.push({
        type: 'missed_in',
        emp,
        dateKey: todayKey,
        message: `${emp.name} (shift ${emp.shiftStart}) belum absen masuk.`,
      });
    }
  }

  const forgotClockOut = [];
  for (const rec of records) {
    if (rec.dateKey < todayKey && rec.clockInAt && !rec.clockOutAt) {
      const emp = users.find((u) => u.id === rec.userId);
      if (!emp) continue;
      forgotClockOut.push({
        type: 'forgot_out',
        emp,
        rec,
        dateKey: rec.dateKey,
        message: `${emp.name} belum absen pulang pada ${rec.dateKey}.`,
      });
    }
  }

  return { missedClockIn, forgotClockOut };
}

/**
 * Hitung tren kehadiran 7 hari terakhir (tepat waktu vs terlambat).
 */
export function computeLast7DaysTrend(users, records, now = new Date()) {
  const activeCount = Math.max(
    1,
    users.filter((u) => isOperationalStaff(u) && u.isActive !== false).length
  );
  const days = getLast7DaysMeta(now);

  return days.map((day) => {
    const dayRecords = records.filter((r) => r.dateKey === day.dateKey);
    const onTime = dayRecords.filter((r) => !(r.lateMinutes > 0)).length;
    const late = dayRecords.filter((r) => r.lateMinutes > 0).length;
    const total = dayRecords.length;
    return {
      ...day,
      onTime,
      late,
      total,
      activeCount,
    };
  });
}

/**
 * Hitung rapor kedisiplinan bulan berjalan per karyawan aktif.
 */
export function computeDisciplineReport(
  users,
  records,
  monthKey = getMonthKey(),
  overtimeRequests = []
) {
  const activeEmployees = users.filter(
    (u) => isOperationalStaff(u) && u.isActive !== false
  );

  return activeEmployees.map((emp) => {
    const monthRecs = records.filter(
      (r) => r.userId === emp.id && r.dateKey.startsWith(monthKey)
    );
    const totalDays = monthRecs.length;
    const lateDays = monthRecs.filter((r) => r.lateMinutes > 0).length;
    const onTimeDays = totalDays - lateDays;
    const onTimeRate =
      totalDays > 0 ? Math.round((onTimeDays / totalDays) * 100) : null;
    const totalLateMinutes = monthRecs.reduce(
      (sum, r) => sum + (r.lateMinutes || 0),
      0
    );
    const totalWorkedMinutes = monthRecs.reduce((sum, r) => {
      const dur = calculateDurationMinutes(r.clockInAt, r.clockOutAt);
      return sum + (dur || 0);
    }, 0);
    const overtimeHours = calculateApprovedSplHours(
      emp.id,
      monthKey,
      overtimeRequests
    );

    return {
      emp,
      totalDays,
      onTimeDays,
      lateDays,
      onTimeRate,
      totalLateMinutes,
      totalWorkedMinutes,
      overtimeHours,
    };
  });
}

/**
 * Hitung estimasi biaya gaji berjalan bulan ini across semua karyawan.
 */
export function computeMonthlyPayrollBurn(
  users,
  records,
  payrollAdjustments = {},
  kasbonRequests = [],
  monthKey = getMonthKey(),
  leaveRequests = [],
  offDayOverrides = [],
  overtimeRequests = []
) {
  const employees = users.filter((u) => isOperationalStaff(u));
  let totalBase = 0;
  let totalTransport = 0;
  let totalOvertime = 0;
  let totalBonus = 0;
  let totalKasbon = 0;
  let totalDeduction = 0;
  let totalNet = 0;

  for (const emp of employees) {
    const adj = payrollAdjustments[`${emp.id}-${monthKey}`] || {};
    const calc = computeMonthlyPayroll(
      emp,
      records,
      monthKey,
      adj,
      kasbonRequests,
      leaveRequests,
      offDayOverrides,
      overtimeRequests
    );
    totalBase += calc.baseSalary;
    totalTransport += calc.transportTotal;
    totalOvertime += calc.overtimeTotal;
    totalBonus += calc.bonus;
    totalKasbon += calc.kasbonTotal;
    totalDeduction += calc.deduction;
    totalNet += calc.netSalary;
  }

  const overtimeSharePct =
    totalNet > 0 ? Math.round((totalOvertime / totalNet) * 100) : 0;

  return {
    monthKey,
    employeeCount: employees.length,
    totalBase,
    totalTransport,
    totalOvertime,
    totalBonus,
    totalKasbon,
    totalDeduction,
    totalNet,
    overtimeSharePct,
  };
}
