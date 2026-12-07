import { formatMonthID, formatRupiah } from './payroll';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Mencetak / Simpan PDF Slip Gaji dalam format A5 Landscape (210mm x 148mm)
 * menggunakan iframe tersembunyi agar bebas dari pemblokir popup dan bebas terpotong modal.
 */
export function printPayslipA5Landscape(slip, shopName = 'Nara Coffe') {
  const logoUrl = `${window.location.origin}/logo.png`;
  const monthLabel = formatMonthID(slip.monthKey);
  const printDate = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const bonusRow =
    slip.bonus > 0
      ? `<tr>
          <td>
            <div class="row-title">Bonus / Tambahan</div>
            ${slip.bonusNote ? `<div class="row-sub">${escapeHtml(slip.bonusNote)}</div>` : ''}
          </td>
          <td class="amount plus">+${escapeHtml(formatRupiah(slip.bonus))}</td>
        </tr>`
      : '';

  const kasbonRow =
    slip.kasbonTotal > 0
      ? `<tr>
          <td>
            <div class="row-title">Kasbon Disetujui</div>
            <div class="row-sub">Otomatis dari pengajuan kasbon</div>
          </td>
          <td class="amount minus">-${escapeHtml(formatRupiah(slip.kasbonTotal))}</td>
        </tr>`
      : '';

  const deductionRow =
    slip.deduction > 0
      ? `<tr>
          <td>
            <div class="row-title">Potongan Manual</div>
            ${slip.deductionNote ? `<div class="row-sub">${escapeHtml(slip.deductionNote)}</div>` : ''}
          </td>
          <td class="amount minus">-${escapeHtml(formatRupiah(slip.deduction))}</td>
        </tr>`
      : '';

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Slip Gaji ${escapeHtml(slip.employeeName)} - ${escapeHtml(monthLabel)}</title>
  <style>
    @page {
      size: A5 landscape;
      margin: 8mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
      color: #231A14;
      background: #ffffff;
    }
    .sheet {
      width: 100%;
      border: 1.5px solid #DDD4C7;
      border-radius: 10px;
      padding: 12px 16px;
      background: #ffffff;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1.5px solid #DDD4C7;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .brand img {
      width: 40px;
      height: 40px;
      border-radius: 999px;
      border: 1px solid #DDD4C7;
      object-fit: contain;
      padding: 2px;
      background: #fff;
    }
    .brand-name {
      font-size: 16px;
      font-weight: 700;
      margin: 0;
      color: #231A14;
    }
    .brand-sub {
      font-size: 11px;
      color: #5C4D42;
      margin: 2px 0 0 0;
    }
    .period-badge {
      background: #ECFDF3;
      color: #0E6B21;
      border: 1px solid #0E6B21;
      border-radius: 6px;
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 700;
    }
    .grid {
      display: grid;
      grid-template-columns: 40% 1fr;
      gap: 14px;
      align-items: start;
    }
    .info-box {
      background: #F7F3EC;
      border: 1px solid #DDD4C7;
      border-radius: 8px;
      padding: 10px 12px;
    }
    .info-row {
      margin-bottom: 7px;
    }
    .info-row:last-child {
      margin-bottom: 0;
    }
    .info-label {
      font-size: 10px;
      color: #5C4D42;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .info-value {
      font-size: 12px;
      font-weight: 700;
      color: #231A14;
      margin-top: 1px;
    }
    .section-title {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #5C4D42;
      margin: 0 0 6px 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    td {
      padding: 5px 0;
      border-bottom: 1px dashed #DDD4C7;
      vertical-align: top;
    }
    tr:last-child td {
      border-bottom: none;
    }
    .row-title {
      font-size: 12px;
      font-weight: 600;
      color: #231A14;
    }
    .row-sub {
      font-size: 10px;
      color: #5C4D42;
      margin-top: 1px;
    }
    .amount {
      text-align: right;
      font-size: 12px;
      font-weight: 700;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .plus {
      color: #0E6B21;
    }
    .minus {
      color: #B42318;
    }
    .total-bar {
      margin-top: 10px;
      background: #0E6B21;
      color: #ffffff;
      border-radius: 8px;
      padding: 10px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .total-label {
      font-size: 11px;
      color: #D7F5DF;
    }
    .total-amount {
      font-size: 17px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .signature-area {
      margin-top: 14px;
      padding-top: 8px;
      border-top: 1px dashed #DDD4C7;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #5C4D42;
    }
    .sig-box {
      text-align: center;
      min-width: 110px;
    }
    .sig-line {
      margin-top: 26px;
      border-top: 1px solid #5C4D42;
      padding-top: 3px;
      font-weight: 600;
      color: #231A14;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        <img src="${logoUrl}" alt="Logo ${escapeHtml(shopName)}" />
        <div>
          <p class="brand-name">${escapeHtml(shopName)}</p>
          <p class="brand-sub">Slip Gaji Bulanan Karyawan (A5 Landscape)</p>
        </div>
      </div>
      <div class="period-badge">${escapeHtml(monthLabel)}</div>
    </div>

    <div class="grid">
      <div>
        <div class="info-box">
          <div class="info-row">
            <div class="info-label">Nama Karyawan</div>
            <div class="info-value">${escapeHtml(slip.employeeName)}</div>
          </div>
          <div class="info-row">
            <div class="info-label">Posisi / Jabatan</div>
            <div class="info-value">${escapeHtml(slip.employeePosition || 'Barista')}</div>
          </div>
          <div class="info-row">
            <div class="info-label">Kehadiran${Number(slip.paidSickDays || 0) > 0 ? ' &amp; Sakit SKD' : ''}</div>
            <div class="info-value">${slip.presentDays} hari${Number(slip.requiredWorkDays || 0) > 0 ? ` / ${slip.requiredWorkDays} wajib` : ''}${Number(slip.paidSickDays || 0) > 0 ? ` (+${slip.paidSickDays} SKD)` : ''}</div>
          </div>
          <div class="info-row">
            <div class="info-label">Lembur (Jam Penuh)</div>
            <div class="info-value">${slip.overtimeHours} jam</div>
          </div>
          <div class="info-row">
            <div class="info-label">Tanggal Cetak</div>
            <div class="info-value">${escapeHtml(printDate)}</div>
          </div>
        </div>
      </div>

      <div>
        <p class="section-title">Rincian Gaji</p>
        <table>
          <tbody>
            <tr>
              <td>
                <div class="row-title">${Number(slip.requiredWorkDays || 0) > 0 ? 'Gaji Pokok Prorata' : 'Gaji Pokok'}</div>
                ${Number(slip.requiredWorkDays || 0) > 0 ? `<div class="row-sub">${(slip.paidDays ?? (slip.presentDays + (slip.paidSickDays || 0)))}/${slip.requiredWorkDays} hari dibayar${Number(slip.paidSickDays || 0) > 0 ? ` (${slip.paidSickDays} hr SKD sah)` : ''}</div>` : ''}
              </td>
              <td class="amount">${escapeHtml(formatRupiah(slip.baseSalary))}</td>
            </tr>
            <tr>
              <td>
                <div class="row-title">Uang Transportasi</div>
                <div class="row-sub">${slip.presentDays} hari hadir x ${escapeHtml(formatRupiah(slip.transportPerDay))}</div>
              </td>
              <td class="amount">${escapeHtml(formatRupiah(slip.transportTotal))}</td>
            </tr>
            <tr>
              <td>
                <div class="row-title">Uang Lembur</div>
                <div class="row-sub">${slip.overtimeHours} jam x ${escapeHtml(formatRupiah(slip.overtimePerHour))}</div>
              </td>
              <td class="amount">${escapeHtml(formatRupiah(slip.overtimeTotal))}</td>
            </tr>
            ${bonusRow}
            ${kasbonRow}
            ${deductionRow}
          </tbody>
        </table>

        <div class="total-bar">
          <span class="total-label">Total Diterima (Take Home Pay)</span>
          <span class="total-amount">${escapeHtml(formatRupiah(slip.netSalary))}</span>
        </div>
      </div>
    </div>

    <div class="signature-area">
      <div>
        Dokumen resmi ${escapeHtml(shopName)}.<br />
        Tanpa potongan keterlambatan otomatis.
      </div>
      <div class="sig-box">
        <div>Disetujui oleh,</div>
        <div class="sig-line">Owner ${escapeHtml(shopName)}</div>
      </div>
      <div class="sig-box">
        <div>Diterima oleh,</div>
        <div class="sig-line">${escapeHtml(slip.employeeName)}</div>
      </div>
    </div>
  </div>
</body>
</html>`;

  const existing = document.getElementById('nara-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'nara-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    window.print();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } finally {
      setTimeout(() => {
        iframe.remove();
      }, 1500);
    }
  };

  // Tunggu logo selesai dimuat agar tidak kosong saat cetak PDF
  const img = doc.querySelector('img');
  if (img && !img.complete) {
    let fired = false;
    const runOnce = () => {
      if (fired) return;
      fired = true;
      triggerPrint();
    };
    img.onload = runOnce;
    img.onerror = runOnce;
    setTimeout(runOnce, 800);
  } else {
    setTimeout(triggerPrint, 150);
  }
}
