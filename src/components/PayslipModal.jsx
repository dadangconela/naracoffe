import { useState } from 'react';
import {
  buildWhatsAppPayslipText,
  formatMonthID,
  formatRupiah,
} from '../utils/payroll';
import { printPayslipA5Landscape } from '../utils/printPayslip';
import { IconCheck, IconClose, IconCopy, IconPrint } from './Icons';
import { Modal } from './Modal';

function normalizeIndoPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  return digits;
}

export default function PayslipModal({
  slip,
  shopName = 'Nara Coffe',
  employeePhone = '',
  onClose,
}) {
  const [copied, setCopied] = useState(false);

  const waText = buildWhatsAppPayslipText(slip, shopName);
  const waDigits = normalizeIndoPhone(employeePhone);
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(waText)}`
    : `https://wa.me/?text=${encodeURIComponent(waText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(waText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      titleId="payslip-modal-title"
      panelClassName="max-h-[94dvh]"
    >
      {/* Header Modal (tidak ikut tercetak) */}
      <div className="no-print sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-[var(--surface-white)] border-b border-[var(--border-subtle)]">
        <h2 id="payslip-modal-title" className="text-base font-bold text-[var(--ink-primary)]">
          Slip Gaji Karyawan
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup slip gaji"
          className="press-feedback flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-primary)]"
        >
          <IconClose className="w-5 h-5" />
        </button>
      </div>

        {/* Area Dokumen Slip Gaji (tercetak rapi saat Simpan PDF / Print) */}
        <div className="print-payslip-area p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2.5">
              <img
                src="/logo.png"
                alt={`Logo ${shopName}`}
                width="42"
                height="42"
                className="h-11 w-11 rounded-full border border-[var(--border-subtle)] bg-white object-contain p-0.5"
              />
              <div>
                <p className="font-display text-base font-bold text-[var(--ink-primary)]">
                  {shopName}
                </p>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Slip Gaji Bulanan
                </p>
              </div>
            </div>
            <span className="rounded-lg bg-[var(--brand-green-soft)] px-2.5 py-1 text-xs font-bold text-[var(--brand-green)]">
              {formatMonthID(slip.monthKey)}
            </span>
          </div>

          {/* Info Karyawan */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-cream)] p-3.5 text-xs">
            <div>
              <p className="text-[var(--ink-secondary)]">Nama Karyawan</p>
              <p className="font-bold text-[var(--ink-primary)] mt-0.5">
                {slip.employeeName}
              </p>
            </div>
            <div>
              <p className="text-[var(--ink-secondary)]">Posisi</p>
              <p className="font-bold text-[var(--ink-primary)] mt-0.5">
                {slip.employeePosition || 'Barista'}
              </p>
            </div>
            <div>
              <p className="text-[var(--ink-secondary)]">Kehadiran</p>
              <p className="font-bold text-[var(--ink-primary)] tabular-nums mt-0.5">
                {slip.presentDays} hari
                {Number(slip.requiredWorkDays || 0) > 0
                  ? ` / ${slip.requiredWorkDays} wajib`
                  : ''}
              </p>
            </div>
            <div>
              <p className="text-[var(--ink-secondary)]">
                {Number(slip.paidSickDays || 0) > 0 ? 'Sakit SKD Sah | Lembur' : 'Lembur (Jam Penuh)'}
              </p>
              <p className="font-bold text-[var(--ink-primary)] tabular-nums mt-0.5">
                {Number(slip.paidSickDays || 0) > 0
                  ? `${slip.paidSickDays} hr SKD | ${slip.overtimeHours} jam`
                  : `${slip.overtimeHours} jam`}
              </p>
            </div>
          </div>

          {/* Rincian Penerimaan */}
          <div className="space-y-2.5 text-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--ink-secondary)]">
              Rincian Penerimaan
            </p>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[var(--ink-primary)]">
                  {Number(slip.requiredWorkDays || 0) > 0 ? 'Gaji Pokok Prorata' : 'Gaji Pokok'}
                </p>
                {Number(slip.requiredWorkDays || 0) > 0 && (
                  <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                    {(slip.paidDays ?? (slip.presentDays + (slip.paidSickDays || 0)))}/{slip.requiredWorkDays} hr dibayar
                    {Number(slip.paidSickDays || 0) > 0 ? ` (${slip.paidSickDays} hr SKD sah)` : ''}
                  </p>
                )}
              </div>
              <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                {formatRupiah(slip.baseSalary)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[var(--ink-primary)]">Uang Transportasi</p>
                <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                  {slip.presentDays} hari hadir x {formatRupiah(slip.transportPerDay)}
                </p>
              </div>
              <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                {formatRupiah(slip.transportTotal)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[var(--ink-primary)]">Uang Lembur</p>
                <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                  {slip.overtimeHours} jam x {formatRupiah(slip.overtimePerHour)}
                </p>
              </div>
              <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                {formatRupiah(slip.overtimeTotal)}
              </span>
            </div>
            {slip.bonus > 0 && (
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[var(--ink-primary)]">Bonus / Tambahan</p>
                  {slip.bonusNote && (
                    <p className="text-xs text-[var(--ink-secondary)]">{slip.bonusNote}</p>
                  )}
                </div>
                <span className="font-semibold text-[var(--brand-green)] tabular-nums">
                  +{formatRupiah(slip.bonus)}
                </span>
              </div>
            )}
          </div>

          {/* Potongan / Kasbon (jika ada) */}
          {(slip.kasbonTotal > 0 || slip.deduction > 0) && (
            <div className="ticket-divider pt-3 space-y-2 text-sm">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--ink-secondary)]">
                Potongan / Kasbon
              </p>
              {slip.kasbonTotal > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[var(--ink-primary)]">Kasbon Disetujui</p>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      Otomatis dari pengajuan kasbon
                    </p>
                  </div>
                  <span className="font-semibold text-[var(--danger)] tabular-nums">
                    -{formatRupiah(slip.kasbonTotal)}
                  </span>
                </div>
              )}
              {slip.deduction > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[var(--ink-primary)]">Potongan Manual</p>
                    {slip.deductionNote && (
                      <p className="text-xs text-[var(--ink-secondary)]">{slip.deductionNote}</p>
                    )}
                  </div>
                  <span className="font-semibold text-[var(--danger)] tabular-nums">
                    -{formatRupiah(slip.deduction)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Total Diterima */}
          <div className="rounded-xl bg-[var(--brand-green)] px-4 py-3.5 text-white flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-[#D7F5DF]">Total Diterima</p>
              <p className="font-display text-xl font-bold tabular-nums">
                {formatRupiah(slip.netSalary)}
              </p>
            </div>
            {slip.publishedAt && (
              <span className="rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold">
                Terbit
              </span>
            )}
          </div>

          <p className="text-[11px] text-[var(--ink-secondary)] text-center">
            Dokumen slip gaji {shopName} | Tanpa potongan keterlambatan otomatis.
          </p>
        </div>

        {/* Tombol Aksi Cetak PDF & WhatsApp */}
        <div className="no-print px-5 pb-5 pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => printPayslipA5Landscape(slip, shopName)}
              className="press-feedback min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--ink-primary)] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#3A2B21]"
            >
              <IconPrint className="w-4 h-4" />
              Cetak PDF (A5)
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="press-feedback min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--surface-white)] px-3 py-2.5 text-xs font-bold text-[var(--ink-primary)] hover:bg-[var(--surface-tint)]"
            >
              {copied ? <IconCheck className="w-4 h-4 text-[var(--brand-green)]" /> : <IconCopy className="w-4 h-4" />}
              {copied ? 'Tersalin!' : 'Salin Teks'}
            </button>
          </div>
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="press-feedback w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--brand-green)] px-4 py-2.5 text-xs font-bold text-white hover:bg-[var(--brand-green-dark)]"
          >
            Kirim Ringkasan ke WhatsApp
          </a>
        </div>
    </Modal>
  );
}
