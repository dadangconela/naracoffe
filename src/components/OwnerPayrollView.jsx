import { useState } from 'react';
import { exportPayrollCSV } from '../utils/storage';
import {
  computeMonthlyPayroll,
  formatMonthID,
  formatRupiah,
  getMonthKey,
  isOperationalStaff,
} from '../utils/payroll';
import { IconCheck, IconClose, IconDownload, IconWallet } from './Icons';
import CurrencyInput from './CurrencyInput';
import { Modal } from './Modal';
import PayslipModal from './PayslipModal';

export default function OwnerPayrollView({
  users,
  records,
  shopConfig,
  payrollAdjustments,
  kasbonRequests = [],
  leaveRequests = [],
  overtimeRequests = [],
  offDayOverrides = [],
  payslips,
  onSaveAdjustment,
  onPublishPayslip,
  layout = 'mobile',
  embedded = false,
}) {
  const [monthKey, setMonthKey] = useState(() => getMonthKey());
  const [editingAdjFor, setEditingAdjFor] = useState(null);
  const [previewSlip, setPreviewSlip] = useState(null);
  const [publishingId, setPublishingId] = useState(null);
  const [bulkPublishing, setBulkPublishing] = useState(false);

  const [bonus, setBonus] = useState('0');
  const [bonusNote, setBonusNote] = useState('');
  const [deduction, setDeduction] = useState('0');
  const [deductionNote, setDeductionNote] = useState('');
  const [extraOvertimeHours, setExtraOvertimeHours] = useState('0');

  const employees = users.filter((u) => isOperationalStaff(u));

  const payrollList = employees.map((emp) => {
    const adjKey = `${emp.id}-${monthKey}`;
    const adj = payrollAdjustments[adjKey] || {};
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
    const published = payslips.find(
      (p) => p.userId === emp.id && p.monthKey === monthKey
    );
    return { emp, calc, adj, published };
  });

  const totalPayrollThisMonth = payrollList.reduce(
    (sum, item) => sum + item.calc.netSalary,
    0
  );
  const draftItems = payrollList.filter((item) => !item.published);
  const isDesktop = layout === 'desktop';

  const handlePublishSingle = async (calc) => {
    setPublishingId(calc.userId);
    try {
      await onPublishPayslip(calc);
    } finally {
      setPublishingId(null);
    }
  };

  const handlePublishAllDrafts = async () => {
    if (draftItems.length === 0 || bulkPublishing) return;
    setBulkPublishing(true);
    try {
      for (const item of draftItems) {
        await onPublishPayslip(item.calc);
      }
    } finally {
      setBulkPublishing(false);
    }
  };

  const openAdjustmentSheet = (emp, adj) => {
    setBonus(String(adj.bonus || 0));
    setBonusNote(adj.bonusNote || '');
    setDeduction(String(adj.deduction || 0));
    setDeductionNote(adj.deductionNote || '');
    setExtraOvertimeHours(String(adj.extraOvertimeHours || 0));
    setEditingAdjFor(emp);
  };

  const handleSaveAdjustmentForm = (e) => {
    e.preventDefault();
    if (!editingAdjFor) return;
    const adjKey = `${editingAdjFor.id}-${monthKey}`;
    onSaveAdjustment(adjKey, {
      bonus: Math.max(0, Number(bonus) || 0),
      bonusNote: bonusNote.trim(),
      deduction: Math.max(0, Number(deduction) || 0),
      deductionNote: deductionNote.trim(),
      extraOvertimeHours: Math.max(0, Number(extraOvertimeHours) || 0),
    });
    setEditingAdjFor(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {embedded ? (
            <h2 className="text-base font-bold text-[var(--ink-primary)]">
              Gaji & Slip Gaji
            </h2>
          ) : (
            <h1 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
              Gaji & Slip Gaji
            </h1>
          )}
          <p className="text-xs text-[var(--ink-secondary)]">
            Gaji pokok prorata (Hadir + Sakit SKD Sah / Hari Kerja Wajib). Transport hanya untuk hari hadir.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isDesktop && draftItems.length > 0 && (
            <button
              type="button"
              disabled={bulkPublishing}
              onClick={handlePublishAllDrafts}
              className="press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-green)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)] disabled:opacity-50 whitespace-nowrap"
            >
              <IconCheck className="w-4 h-4" />
              {bulkPublishing ? 'Menerbitkan...' : `Terbitkan Semua Draft (${draftItems.length})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => exportPayrollCSV(payrollList, monthKey)}
            disabled={employees.length === 0}
            className="press-feedback min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3.5 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)] disabled:opacity-45 shrink-0 whitespace-nowrap"
          >
            <IconDownload className="w-4 h-4" />
            {isDesktop ? 'Export Payroll CSV' : 'CSV'}
          </button>
        </div>
      </div>

      {/* Pemilih Bulan & Total Estimasi Gaji */}
      <section
        className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 ${
          isDesktop ? 'flex flex-wrap items-center justify-between gap-4' : 'space-y-3'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <label
            htmlFor="payroll-month"
            className="text-xs font-semibold text-[var(--ink-primary)] whitespace-nowrap"
          >
            Periode Bulan
          </label>
          <input
            id="payroll-month"
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 text-sm font-semibold tabular-nums text-[var(--ink-primary)]"
          />
        </div>

        <div
          className={
            isDesktop
              ? 'flex items-center gap-4 border-l border-[var(--border-subtle)] pl-4'
              : 'ticket-divider pt-3 flex items-center justify-between'
          }
        >
          <span className="text-xs text-[var(--ink-secondary)]">
            Total Gaji ({employees.length} karyawan)
          </span>
          <span className="text-xl font-bold text-[var(--brand-green)] tabular-nums">
            {formatRupiah(totalPayrollThisMonth)}
          </span>
        </div>
      </section>

      {/* Kartu Perhitungan Gaji Per Karyawan */}
      {employees.length === 0 ? (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-6 text-center">
          <p className="text-sm font-bold text-[var(--ink-primary)]">
            Belum ada karyawan untuk dihitung gajinya
          </p>
        </section>
      ) : (
        <ul className={isDesktop ? 'grid grid-cols-1 xl:grid-cols-2 gap-4' : 'space-y-3'}>
          {payrollList.map(({ emp, calc, adj, published }) => {
            const isPublishing = publishingId === emp.id || bulkPublishing;
            return (
              <li
                key={emp.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-white)] p-4 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[var(--ink-primary)]">
                        {emp.name}
                        {emp.role === 'manager' && (
                          <span className="ml-1.5 rounded bg-[var(--accent-coffee-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-coffee)]">
                            Manager Ops
                          </span>
                        )}
                        {emp.isActive === false && (
                          <span className="ml-1.5 rounded bg-[var(--surface-tint)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                            Nonaktif
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                        Hadir {calc.presentDays} hr
                        {calc.paidSickDays > 0 ? ` + SKD ${calc.paidSickDays} hr` : ''} / {calc.requiredWorkDays} hr wajib | Lembur {calc.overtimeHours} jam
                      </p>
                    </div>
                    {published ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-green-soft)] px-2.5 py-1 text-xs font-bold text-[var(--brand-green)]">
                        <IconCheck className="w-3.5 h-3.5" />
                        Slip Terbit
                      </span>
                    ) : (
                      <span className="rounded-lg bg-[var(--surface-tint)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-secondary)]">
                        Draft
                      </span>
                    )}
                  </div>

                  {/* Rincian Angka */}
                  <div className="rounded-xl bg-[var(--bg-cream)] p-3 space-y-1.5 text-xs tabular-nums">
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--ink-secondary)]">
                        Gaji Pokok Prorata ({calc.paidDays}/{calc.requiredWorkDays} hr)
                      </span>
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {formatRupiah(calc.baseSalary)}
                      </span>
                    </div>
                    {calc.paidSickDays > 0 && (
                      <p className="text-[11px] text-[var(--brand-green)]">
                        Termasuk {calc.paidSickDays} hari Sakit SKD Sah (dibayar pokok, tanpa transport).
                      </p>
                    )}
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-secondary)]">
                        Transport ({calc.presentDays} hr hadir x {formatRupiah(calc.transportPerDay)})
                      </span>
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {formatRupiah(calc.transportTotal)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-secondary)]">
                        Lembur ({calc.overtimeHours} jam x {formatRupiah(calc.overtimePerHour)})
                      </span>
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {formatRupiah(calc.overtimeTotal)}
                      </span>
                    </div>
                    {calc.bonus > 0 && (
                      <div className="flex justify-between text-[var(--brand-green)]">
                        <span>Bonus{calc.bonusNote ? ` (${calc.bonusNote})` : ''}</span>
                        <span className="font-semibold">+{formatRupiah(calc.bonus)}</span>
                      </div>
                    )}
                    {calc.kasbonTotal > 0 && (
                      <div className="flex justify-between text-[var(--danger)]">
                        <span>Kasbon Disetujui ({calc.kasbonCount}x)</span>
                        <span className="font-semibold">-{formatRupiah(calc.kasbonTotal)}</span>
                      </div>
                    )}
                    {calc.deduction > 0 && (
                      <div className="flex justify-between text-[var(--danger)]">
                        <span>
                          Potongan Manual{calc.deductionNote ? ` (${calc.deductionNote})` : ''}
                        </span>
                        <span className="font-semibold">-{formatRupiah(calc.deduction)}</span>
                      </div>
                    )}
                    <div className="ticket-divider pt-2 flex justify-between text-sm font-bold text-[var(--ink-primary)]">
                      <span>Total Diterima</span>
                      <span className="text-[var(--brand-green)]">
                        {formatRupiah(calc.netSalary)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Tombol Aksi */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => openAdjustmentSheet(emp, adj)}
                    className="press-feedback min-h-11 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-2.5 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
                  >
                    Penyesuaian
                  </button>
                  <button
                    type="button"
                    disabled={isPublishing}
                    onClick={() => handlePublishSingle(calc)}
                    className={`press-feedback min-h-11 rounded-xl px-2.5 py-2 text-xs font-bold disabled:opacity-50 ${
                      published
                        ? 'border border-[var(--accent-coffee)]/45 bg-[var(--accent-coffee-soft)] text-[var(--accent-coffee)] hover:bg-[#EDE0D3]'
                        : 'bg-[var(--brand-green)] text-white hover:bg-[var(--brand-green-dark)]'
                    }`}
                  >
                    {isPublishing ? 'Memproses...' : published ? 'Perbarui Slip' : 'Terbitkan Slip'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewSlip(published || calc)}
                    className="press-feedback min-h-11 inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border-control)] bg-[var(--bg-cream)] px-2.5 py-2 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
                  >
                    <IconWallet className="w-3.5 h-3.5" />
                    Lihat Slip
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Modal Input Penyesuaian Gaji */}
      {editingAdjFor && (
        <Modal
          open={Boolean(editingAdjFor)}
          onClose={() => setEditingAdjFor(null)}
          titleId="adj-modal-title"
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)]">
            <div>
              <h2 id="adj-modal-title" className="text-base font-bold text-[var(--ink-primary)]">
                Penyesuaian Gaji ({editingAdjFor.name})
              </h2>
              <p className="text-xs text-[var(--ink-secondary)]">
                Periode {formatMonthID(monthKey)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingAdjFor(null)}
              aria-label="Tutup penyesuaian gaji"
              className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)]"
            >
              <IconClose className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSaveAdjustmentForm} className="p-5 space-y-4">
            <p className="rounded-xl bg-[var(--bg-cream)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)] leading-relaxed">
              Kasbon yang disetujui otomatis dipotong dari gaji; isi Potongan Manual hanya untuk potongan lain.
            </p>
            <div className="space-y-1">
              <label htmlFor="adj-ot" className="block text-xs font-semibold text-[var(--ink-primary)]">
                Tambahan Lembur Manual (jam penuh)
              </label>
              <input
                id="adj-ot"
                type="number"
                min="0"
                value={extraOvertimeHours}
                onChange={(e) => setExtraOvertimeHours(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm tabular-nums text-[var(--ink-primary)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="adj-bonus" className="block text-xs font-semibold text-[var(--ink-primary)]">
                  Bonus
                </label>
                <CurrencyInput
                  id="adj-bonus"
                  value={bonus}
                  onChange={(val) => setBonus(val)}
                  placeholder="0"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="adj-bonus-note" className="block text-xs font-semibold text-[var(--ink-primary)]">
                  Catatan Bonus
                </label>
                <input
                  id="adj-bonus-note"
                  type="text"
                  value={bonusNote}
                  onChange={(e) => setBonusNote(e.target.value)}
                  placeholder="Contoh: Bonus target"
                  className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm text-[var(--ink-primary)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="adj-ded" className="block text-xs font-semibold text-[var(--ink-primary)]">
                  Potongan Manual
                </label>
                <CurrencyInput
                  id="adj-ded"
                  value={deduction}
                  onChange={(val) => setDeduction(val)}
                  placeholder="0"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="adj-ded-note" className="block text-xs font-semibold text-[var(--ink-primary)]">
                  Catatan Potongan
                </label>
                <input
                  id="adj-ded-note"
                  type="text"
                  value={deductionNote}
                  onChange={(e) => setDeductionNote(e.target.value)}
                  placeholder="Contoh: Kerusakan alat"
                  className="w-full min-h-11 rounded-xl border border-[var(--border-control)] px-3 text-sm text-[var(--ink-primary)]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="press-feedback w-full min-h-12 rounded-xl bg-[var(--brand-green)] px-4 py-3 text-sm font-bold text-white hover:bg-[var(--brand-green-dark)]"
            >
              Simpan Penyesuaian
            </button>
          </form>
        </Modal>
      )}

      {/* Modal Slip Gaji Cetak PDF + WhatsApp */}
      {previewSlip && (
        <PayslipModal
          slip={previewSlip}
          shopName={shopConfig.shopName}
          employeePhone={
            users.find((u) => u.id === previewSlip.userId)?.phone || ''
          }
          onClose={() => setPreviewSlip(null)}
        />
      )}
    </div>
  );
}
