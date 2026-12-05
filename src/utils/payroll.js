import { calculateDurationMinutes } from './storage';

export function formatRupiah(amount) {
  const num = Number(amount || 0);
  return 'Rp ' + Math.round(num).toLocaleString('id-ID');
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

export function computeMonthlyPayroll(
  user,
  records,
  monthKey,
  adjustment = {},
  kasbonRequests = []
) {
  const monthRecords = records.filter(
    (r) => r.userId === user.id && r.dateKey.startsWith(monthKey)
  );

  const presentDays = monthRecords.length;
  const lateCount = monthRecords.filter((r) => r.lateMinutes > 0).length;
  const totalWorkedMinutes = monthRecords.reduce((acc, r) => {
    const dur = calculateDurationMinutes(r.clockInAt, r.clockOutAt);
    return acc + (dur || 0);
  }, 0);

  const autoOvertimeHours = monthRecords.reduce(
    (acc, r) => acc + calculateOvertimeFullHours(r, user),
    0
  );

  const extraManualOvertimeHours = Math.max(0, Number(adjustment.extraOvertimeHours || 0));
  const overtimeHours = autoOvertimeHours + extraManualOvertimeHours;

  const baseSalary = Number(user.baseSalary ?? 2000000);
  const transportPerDay = Number(user.transportPerDay ?? 10000);
  const overtimePerHour = Number(user.overtimePerHour ?? 8000);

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

  const grossSalary = baseSalary + transportTotal + overtimeTotal + bonus;
  const netSalary = Math.max(0, grossSalary - kasbonTotal - deduction);

  return {
    userId: user.id,
    employeeName: user.name,
    employeePosition: user.position || 'Karyawan',
    monthKey,
    presentDays,
    lateCount,
    totalWorkedMinutes,
    autoOvertimeHours,
    extraManualOvertimeHours,
    overtimeHours,
    baseSalary,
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
  const lines = [
    `*SLIP GAJI ${shopName.toUpperCase()}*`,
    `Periode: ${formatMonthID(slip.monthKey)}`,
    `Nama: ${slip.employeeName} (${slip.employeePosition || 'Karyawan'})`,
    `--------------------------------`,
    `Gaji Pokok: ${formatRupiah(slip.baseSalary)}`,
    `Uang Transportasi (${slip.presentDays} hari x ${formatRupiah(slip.transportPerDay)}): ${formatRupiah(slip.transportTotal)}`,
    `Uang Lembur (${slip.overtimeHours} jam x ${formatRupiah(slip.overtimePerHour)}): ${formatRupiah(slip.overtimeTotal)}`,
  ];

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
