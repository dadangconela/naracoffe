import { isLocalDbEnabled, isSupabaseConfigured, supabase } from '../lib/supabase';
import { DEFAULT_SHOP_CONFIG, DEFAULT_USERS } from '../utils/storage';

const PHOTO_BUCKET = 'attendance-photos';
const LOCAL_API_BASE = '/api/local-db';
const SESSION_TOKEN_KEY = 'nara_coffe_session_token';
const REALTIME_CHANNEL_NAME = 'nara-coffe-signals';

let activeSignalChannel = null;

/**
 * Mengirim sinyal broadcast kosong (tanpa data sensitif) agar perangkat lain
 * langsung melakukan fetch terverifikasi token dalam < 1 detik.
 */
export function emitRealtimeSignal(kind) {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    if (activeSignalChannel) {
      activeSignalChannel.send({
        type: 'broadcast',
        event: 'sync',
        payload: { kind, ts: Date.now() },
      });
    }
  } catch {
    // Abaikan kegagalan broadcast non-kritis
  }
}

export function getSessionToken() {
  try {
    return localStorage.getItem(SESSION_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setSessionToken(token) {
  try {
    if (token) {
      localStorage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // Abaikan jika storage tidak tersedia
  }
}

export function clearSessionToken() {
  setSessionToken('');
}

function makeError(message, isAuthError = false) {
  const err = new Error(message);
  if (isAuthError) err.isAuthError = true;
  return err;
}

async function localApi(path, options = {}, { requireAuth = true } = {}) {
  const token = getSessionToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (requireAuth && token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${LOCAL_API_BASE}${path}`, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw makeError(
      data.error || `Gagal mengakses database lokal (${res.status}).`,
      res.status === 401
    );
  }
  return data;
}

async function supabaseRpc(fnName, params = {}) {
  if (!isSupabaseConfigured || !supabase) {
    throw makeError('Supabase belum dikonfigurasi.');
  }
  const { data, error } = await supabase.rpc(fnName, params);
  if (error) {
    const isAuthError =
      error.code === '28000' ||
      String(error.message || '').toLowerCase().includes('sesi');
    throw makeError(error.message || 'Gagal menjalankan perintah database.', isAuthError);
  }
  return data;
}

function dataUrlToBlob(dataUrl) {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:(.*?);base64/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function uploadCompressedPhoto(dataUrl, path) {
  if (!dataUrl || !dataUrl.startsWith('data:image')) return dataUrl || '';
  if (isLocalDbEnabled) {
    const res = await localApi('/upload', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, path }),
    });
    if (!res?.url || res.url.startsWith('data:image')) {
      throw makeError('Gagal menyimpan foto ke penyimpanan lokal.');
    }
    return res.url;
  }
  if (!isSupabaseConfigured || !supabase) return dataUrl;

  const blob = dataUrlToBlob(dataUrl);
  const { error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, blob, {
      contentType: 'image/jpeg',
      upsert: true,
    });

  if (error) {
    throw makeError(
      'Gagal mengunggah foto selfie ke Storage. Periksa koneksi lalu coba lagi.'
    );
  }

  const { data } = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path);
  if (!data?.publicUrl) {
    throw makeError('Gagal mendapatkan tautan foto dari Storage.');
  }
  return `${data.publicUrl}?t=${Date.now()}`;
}

function mapShopFromDb(row) {
  if (!row) return DEFAULT_SHOP_CONFIG;
  return {
    shopName: row.shop_name || 'Nara Coffe',
    lat: row.lat ?? null,
    lng: row.lng ?? null,
    radiusMeters: row.radius_meters ?? 50,
    lateToleranceMinutes: row.late_tolerance_minutes ?? 10,
    defaultBaseSalary: row.default_base_salary ?? 2000000,
    defaultTransportPerDay: row.default_transport_per_day ?? 10000,
    defaultOvertimePerHour: row.default_overtime_per_hour ?? 8000,
    enableBrowserNotif: Boolean(row.enable_browser_notif),
    telegramBotToken: row.telegram_bot_token || '',
    telegramChatId: row.telegram_chat_id || '',
    notifyWebhookUrl: row.notify_webhook_url || '',
  };
}

function mapUserFromDb(row) {
  return {
    id: row.id,
    name: row.name,
    position: row.position || 'Barista',
    role: row.role || 'employee',
    username:
      row.username ||
      (row.role === 'owner'
        ? 'owner'
        : (row.name || row.id).toLowerCase().replace(/\s+/g, '')),
    password: '',
    shiftStart: row.shift_start || '08:00',
    shiftEnd: row.shift_end || '16:00',
    offDayOfWeek:
      row.off_day_of_week !== null && row.off_day_of_week !== undefined
        ? Number(row.off_day_of_week)
        : 1,
    isActive: row.is_active !== false && row.is_active !== 0,
    baseSalary: row.base_salary ?? 2000000,
    transportPerDay: row.transport_per_day ?? 10000,
    overtimePerHour: row.overtime_per_hour ?? 8000,
    photoUrl: row.photo_url || '',
    birthPlace: row.birth_place || '',
    birthDate: row.birth_date || '',
    address: row.address || '',
    phone: row.phone || '',
    joinDate: row.join_date || '',
  };
}

function mapUserToDb(u) {
  return {
    id: u.id,
    name: u.name,
    position: u.position || 'Barista',
    role: u.role || 'employee',
    username: (u.username || u.name || u.id).trim().toLowerCase().replace(/\s+/g, ''),
    password: u.password || '',
    shift_start: u.shiftStart || '08:00',
    shift_end: u.shiftEnd || '16:00',
    off_day_of_week: Number(u.offDayOfWeek ?? 1),
    is_active: u.isActive !== false,
    base_salary: Number(u.baseSalary ?? 2000000),
    transport_per_day: Number(u.transportPerDay ?? 10000),
    overtime_per_hour: Number(u.overtimePerHour ?? 8000),
    photo_url: u.photoUrl || '',
    birth_place: u.birthPlace || '',
    birth_date: u.birthDate || '',
    address: u.address || '',
    phone: u.phone || '',
    join_date: u.joinDate || '',
  };
}

function mapRecordFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    dateKey: row.date_key,
    clockInAt: row.clock_in_at,
    clockInPhoto: row.clock_in_photo || null,
    clockInDistance: row.clock_in_distance ?? undefined,
    clockOutAt: row.clock_out_at || null,
    clockOutPhoto: row.clock_out_photo || null,
    clockOutDistance: row.clock_out_distance ?? undefined,
    gpsAccuracy: row.gps_accuracy ?? null,
    gpsFlag: row.gps_flag || '',
    lateMinutes: row.late_minutes ?? 0,
  };
}

function mapLeaveFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    dateKey: row.date_key,
    reason: row.reason,
    status: row.status,
    skdPhotoUrl: row.skd_photo_url || '',
    skdUploadedAt: row.skd_uploaded_at || '',
    skdDeadlineAt: row.skd_deadline_at || '',
    skdLate: Boolean(row.skd_late),
    skdStatus: row.skd_status || 'none',
    isPaidSick: Boolean(row.is_paid_sick),
    reviewedByName: row.reviewed_by_name || '',
    createdAt: row.created_at,
  };
}

function mapOffDayOverrideFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    dateKey: row.date_key,
    isOff: Boolean(row.is_off),
    note: row.note || '',
    updatedBy: row.updated_by || '',
    updatedAt: row.updated_at || '',
  };
}

function mapManagerReportFromDb(row) {
  let summary = {};
  try {
    summary =
      typeof row.summary_json === 'string'
        ? JSON.parse(row.summary_json || '{}')
        : row.summary_json || {};
  } catch {
    summary = {};
  }
  return {
    id: row.id,
    monthKey: row.month_key,
    submittedById: row.submitted_by_id,
    submittedByName: row.submitted_by_name,
    summary,
    notes: row.notes || '',
    status: row.status || 'Terkirim',
    ownerReadAt: row.owner_read_at || '',
    createdAt: row.created_at,
  };
}

function mapOvertimeFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    dateKey: row.date_key,
    requestedHours: Number(row.requested_hours ?? 1),
    approvedHours:
      row.approved_hours !== null && row.approved_hours !== undefined
        ? Number(row.approved_hours)
        : null,
    reason: row.reason || '',
    status: row.status || 'Menunggu',
    submittedById: row.submitted_by_id || '',
    submittedByName: row.submitted_by_name || '',
    ownerNote: row.owner_note || '',
    reviewedByName: row.reviewed_by_name || '',
    createdAt: row.created_at,
  };
}

function mapKasbonFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    monthKey: row.month_key,
    amount: row.amount ?? 0,
    approvedAmount:
      row.approved_amount !== null && row.approved_amount !== undefined
        ? Number(row.approved_amount)
        : null,
    ownerNote: row.owner_note || '',
    reason: row.reason || '',
    status: row.status || 'Menunggu',
    createdAt: row.created_at,
  };
}

function mapPayslipFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    employeeName: row.employee_name,
    employeePosition: row.employee_position || 'Barista',
    monthKey: row.month_key,
    requiredWorkDays: row.required_work_days ?? 0,
    offDaysCount: row.off_days_count ?? 0,
    presentDays: row.present_days ?? 0,
    paidSickDays: row.paid_sick_days ?? 0,
    paidDays: (row.present_days ?? 0) + (row.paid_sick_days ?? 0),
    overtimeHours: row.overtime_hours ?? 0,
    monthlyBaseSalary: row.monthly_base_salary ?? row.base_salary ?? 0,
    baseSalary: row.base_salary ?? 0,
    transportPerDay: row.transport_per_day ?? 0,
    transportTotal: row.transport_total ?? 0,
    overtimePerHour: row.overtime_per_hour ?? 0,
    overtimeTotal: row.overtime_total ?? 0,
    bonus: row.bonus ?? 0,
    bonusNote: row.bonus_note || '',
    kasbonTotal: row.kasbon_total ?? 0,
    deduction: row.deduction ?? 0,
    deductionNote: row.deduction_note || '',
    netSalary: row.net_salary ?? 0,
    publishedAt: row.published_at,
  };
}

function normalizeFetchedBundle(raw) {
  const payrollAdjustments = {};
  for (const row of raw?.payrollAdjustments || []) {
    payrollAdjustments[row.adj_key] = {
      bonus: row.bonus ?? 0,
      bonusNote: row.bonus_note || '',
      deduction: row.deduction ?? 0,
      deductionNote: row.deduction_note || '',
      extraOvertimeHours: row.extra_overtime_hours ?? 0,
    };
  }

  const users =
    raw?.employees && raw.employees.length > 0
      ? raw.employees.map(mapUserFromDb)
      : DEFAULT_USERS;

  return {
    currentUserId: raw?.currentUserId || users[0]?.id || null,
    shopConfig: mapShopFromDb(raw?.shopConfig),
    users,
    records: (raw?.attendanceRecords || []).map(mapRecordFromDb),
    leaveRequests: (raw?.leaveRequests || []).map(mapLeaveFromDb),
    kasbonRequests: (raw?.kasbonRequests || []).map(mapKasbonFromDb),
    payrollAdjustments,
    payslips: (raw?.payslips || []).map(mapPayslipFromDb),
    offDayOverrides: (raw?.offDayOverrides || []).map(mapOffDayOverrideFromDb),
    managerReports: (raw?.managerReports || []).map(mapManagerReportFromDb),
    overtimeRequests: (raw?.overtimeRequests || []).map(mapOvertimeFromDb),
  };
}

export async function dbLogin(username, password) {
  if (isLocalDbEnabled) {
    const res = await localApi(
      '/login',
      {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      },
      { requireAuth: false }
    );
    setSessionToken(res.token);
    return { token: res.token, user: mapUserFromDb(res.user) };
  }

  if (isSupabaseConfigured && supabase) {
    const res = await supabaseRpc('nara_login', {
      p_username: username,
      p_password: password,
    });
    setSessionToken(res.token);
    return { token: res.token, user: mapUserFromDb(res.user) };
  }

  throw makeError('Database belum aktif.');
}

export async function dbLogout() {
  const token = getSessionToken();
  clearSessionToken();
  if (!token) return;

  try {
    if (isLocalDbEnabled) {
      await fetch(`${LOCAL_API_BASE}/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } else if (isSupabaseConfigured && supabase) {
      await supabase.rpc('nara_logout', { p_token: token });
    }
  } catch {
    // Abaikan error jaringan saat logout
  }
}

export async function fetchAllFromSupabase({ monthsBack = 3 } = {}) {
  const token = getSessionToken();
  if (!token) return null;

  if (isLocalDbEnabled) {
    const raw = await localApi(`/all?monthsBack=${encodeURIComponent(monthsBack)}`);
    return normalizeFetchedBundle(raw);
  }

  if (!isSupabaseConfigured || !supabase) return null;

  const raw = await supabaseRpc('nara_fetch_all', {
    p_token: token,
    p_months_back: Number(monthsBack ?? 3),
  });
  return normalizeFetchedBundle(raw);
}

export async function dbCleanupOldPhotos(days = 90) {
  if (isLocalDbEnabled) {
    return localApi('/cleanup-photos', {
      method: 'POST',
      body: JSON.stringify({ days }),
    });
  }
  if (!isSupabaseConfigured || !supabase) {
    return { recordsCleaned: 0, filesDeleted: 0 };
  }

  const res = await supabaseRpc('nara_cleanup_old_photos', {
    p_token: getSessionToken(),
    p_days: Number(days || 90),
  });

  const urls = Array.isArray(res?.photoUrls) ? res.photoUrls : [];
  const marker = `/object/public/${PHOTO_BUCKET}/`;
  const storagePaths = urls
    .map((u) => {
      const idx = String(u || '').indexOf(marker);
      if (idx === -1) return null;
      return decodeURIComponent(String(u).slice(idx + marker.length).split('?')[0]);
    })
    .filter(Boolean);

  let filesDeleted = 0;
  if (storagePaths.length > 0) {
    const { data } = await supabase.storage.from(PHOTO_BUCKET).remove(storagePaths);
    filesDeleted = Array.isArray(data) ? data.length : storagePaths.length;
  }

  return {
    cutoffDate: res?.cutoffDate || '',
    recordsCleaned: Number(res?.recordsCleaned || 0),
    filesDeleted,
  };
}

export async function dbSaveShopConfig(cfg) {
  const payload = {
    id: 1,
    shop_name: cfg.shopName || 'Nara Coffe',
    lat: cfg.lat ?? null,
    lng: cfg.lng ?? null,
    radius_meters: Number(cfg.radiusMeters ?? 50),
    late_tolerance_minutes: Number(cfg.lateToleranceMinutes ?? 10),
    default_base_salary: Number(cfg.defaultBaseSalary ?? 2000000),
    default_transport_per_day: Number(cfg.defaultTransportPerDay ?? 10000),
    default_overtime_per_hour: Number(cfg.defaultOvertimePerHour ?? 8000),
    enable_browser_notif: Boolean(cfg.enableBrowserNotif),
    telegram_bot_token: cfg.telegramBotToken || '',
    telegram_chat_id: cfg.telegramChatId || '',
    notify_webhook_url: cfg.notifyWebhookUrl || '',
    updated_at: new Date().toISOString(),
  };
  if (isLocalDbEnabled) {
    await localApi('/shop-config', { method: 'POST', body: JSON.stringify(payload) });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_save_shop_config', {
    p_token: getSessionToken(),
    p_payload: payload,
  });
}

export async function dbUpsertEmployee(emp) {
  const payload = mapUserToDb(emp);
  if (isLocalDbEnabled) {
    await localApi('/employees', { method: 'POST', body: JSON.stringify(payload) });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_upsert_employee', {
    p_token: getSessionToken(),
    p_payload: payload,
  });
}

export async function dbDeleteEmployee(empId) {
  if (isLocalDbEnabled) {
    await localApi(`/employees/${encodeURIComponent(empId)}`, { method: 'DELETE' });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_delete_employee', {
    p_token: getSessionToken(),
    p_emp_id: empId,
  });
}

export async function dbUpsertAttendance(rec) {
  const payload = {
    id: rec.id,
    user_id: rec.userId,
    date_key: rec.dateKey,
    clock_in_at: rec.clockInAt,
    clock_in_photo: rec.clockInPhoto || null,
    clock_in_distance: rec.clockInDistance ?? null,
    clock_out_at: rec.clockOutAt || null,
    clock_out_photo: rec.clockOutPhoto || null,
    clock_out_distance: rec.clockOutDistance ?? null,
    gps_accuracy: rec.gpsAccuracy ?? null,
    gps_flag: rec.gpsFlag || '',
    late_minutes: rec.lateMinutes ?? 0,
  };
  if (isLocalDbEnabled) {
    await localApi('/attendance', { method: 'POST', body: JSON.stringify(payload) });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_upsert_attendance', {
    p_token: getSessionToken(),
    p_payload: payload,
  });
  emitRealtimeSignal('attendance');
}

/**
 * Mencatat absen menggunakan waktu server (anti manipulasi jam HP)
 * dengan identitas user yang diverifikasi dari token sesi di server.
 */
export async function dbRecordAttendanceServer({
  mode,
  photoUrl,
  distanceMeters,
  gpsAccuracy,
  gpsFlag,
}) {
  if (isLocalDbEnabled) {
    try {
      const res = await localApi('/attendance/record-server', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          photoUrl: photoUrl || null,
          distanceMeters: distanceMeters ?? null,
          gpsAccuracy: gpsAccuracy ?? null,
          gpsFlag: gpsFlag || '',
        }),
      });
      return res?.record ? mapRecordFromDb(res.record) : null;
    } catch {
      return null;
    }
  }
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const data = await supabaseRpc('nara_record_attendance', {
      p_token: getSessionToken(),
      p_mode: mode,
      p_photo_url: photoUrl || null,
      p_distance: distanceMeters ?? null,
      p_gps_accuracy: gpsAccuracy ?? null,
      p_gps_flag: gpsFlag || '',
    });
    emitRealtimeSignal('attendance');
    return data ? mapRecordFromDb(data) : null;
  } catch {
    return null;
  }
}

/**
 * Subscribe sinyal realtime 2 arah (Owner & Karyawan) tanpa membuka tabel anonim.
 * - Mode lokal: SSE terautentikasi token
 * - Mode Supabase: Realtime Broadcast (hanya sinyal kosong, data tetap diambil via RPC token)
 */
export function subscribeRealtimeSignals(onSignal) {
  if (isLocalDbEnabled && typeof EventSource !== 'undefined') {
    const token = getSessionToken();
    if (!token) return () => {};
    const es = new EventSource(
      `${LOCAL_API_BASE}/events?token=${encodeURIComponent(token)}`
    );
    es.addEventListener('sync', (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        if (onSignal) onSignal(parsed.kind || 'sync');
      } catch {
        if (onSignal) onSignal('sync');
      }
    });
    return () => es.close();
  }

  if (isSupabaseConfigured && supabase) {
    const channel = supabase
      .channel(REALTIME_CHANNEL_NAME, {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'sync' }, (msg) => {
        if (onSignal) onSignal(msg?.payload?.kind || 'sync');
      })
      .subscribe();

    activeSignalChannel = channel;

    return () => {
      if (activeSignalChannel === channel) {
        activeSignalChannel = null;
      }
      supabase.removeChannel(channel);
    };
  }

  return () => {};
}

export async function dbDeleteAttendance(recId) {
  if (isLocalDbEnabled) {
    await localApi(`/attendance/${encodeURIComponent(recId)}`, { method: 'DELETE' });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_delete_attendance', {
    p_token: getSessionToken(),
    p_rec_id: recId,
  });
  emitRealtimeSignal('attendance');
}

export async function dbInsertLeave(req) {
  const payload = {
    id: req.id,
    type: req.type,
    date_key: req.dateKey,
    reason: req.reason,
    skd_photo_url: req.skdPhotoUrl || '',
    created_at: req.createdAt,
  };
  if (isLocalDbEnabled) {
    const res = await localApi('/leaves', { method: 'POST', body: JSON.stringify(payload) });
    return res?.record ? mapLeaveFromDb(res.record) : null;
  }
  if (!isSupabaseConfigured || !supabase) return null;
  const data = await supabaseRpc('nara_insert_leave', {
    p_token: getSessionToken(),
    p_payload: payload,
  });
  emitRealtimeSignal('leave');
  return data ? mapLeaveFromDb(data) : null;
}

export async function dbUploadLeaveSkd(id, skdPhotoUrl) {
  if (isLocalDbEnabled) {
    const res = await localApi(`/leaves/${encodeURIComponent(id)}/skd`, {
      method: 'PATCH',
      body: JSON.stringify({ skdPhotoUrl }),
    });
    return res?.record ? mapLeaveFromDb(res.record) : null;
  }
  if (!isSupabaseConfigured || !supabase) return null;
  const data = await supabaseRpc('nara_upload_leave_skd', {
    p_token: getSessionToken(),
    p_id: id,
    p_skd_photo_url: skdPhotoUrl,
  });
  emitRealtimeSignal('leave');
  return data ? mapLeaveFromDb(data) : null;
}

export async function dbUpdateLeaveStatus(id, status, { skdStatus = null, isPaidSick = null } = {}) {
  if (isLocalDbEnabled) {
    const res = await localApi(`/leaves/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, skdStatus, isPaidSick }),
    });
    return res?.record ? mapLeaveFromDb(res.record) : null;
  }
  if (!isSupabaseConfigured || !supabase) return null;
  const data = await supabaseRpc('nara_update_leave_status', {
    p_token: getSessionToken(),
    p_id: id,
    p_status: status,
    p_skd_status: skdStatus,
    p_is_paid_sick: isPaidSick,
  });
  emitRealtimeSignal('leave');
  return data ? mapLeaveFromDb(data) : null;
}

export async function dbUpdateEmployeeSchedule(empId, { shiftStart, shiftEnd, offDayOfWeek }) {
  const payload = {
    shift_start: shiftStart || '08:00',
    shift_end: shiftEnd || '16:00',
    off_day_of_week: Number(offDayOfWeek ?? 1),
  };
  if (isLocalDbEnabled) {
    await localApi(`/employees/${encodeURIComponent(empId)}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_update_employee_schedule', {
    p_token: getSessionToken(),
    p_emp_id: empId,
    p_shift_start: payload.shift_start,
    p_shift_end: payload.shift_end,
    p_off_day_of_week: payload.off_day_of_week,
  });
  emitRealtimeSignal('schedule');
}

export async function dbUpsertOffDayOverride(override) {
  const payload = {
    id: override.id || `off-${override.userId}-${override.dateKey}`,
    user_id: override.userId,
    date_key: override.dateKey,
    is_off: Boolean(override.isOff),
    note: override.note || '',
  };
  if (isLocalDbEnabled) {
    const res = await localApi('/off-days', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res?.record ? mapOffDayOverrideFromDb(res.record) : null;
  }
  if (!isSupabaseConfigured || !supabase) return null;
  const data = await supabaseRpc('nara_upsert_off_day_override', {
    p_token: getSessionToken(),
    p_payload: payload,
  });
  emitRealtimeSignal('schedule');
  return data ? mapOffDayOverrideFromDb(data) : null;
}

export async function dbDeleteOffDayOverride(id) {
  if (isLocalDbEnabled) {
    await localApi(`/off-days/${encodeURIComponent(id)}`, { method: 'DELETE' });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_delete_off_day_override', {
    p_token: getSessionToken(),
    p_id: id,
  });
  emitRealtimeSignal('schedule');
}

export async function dbSubmitManagerReport(report) {
  const payload = {
    id: report.id || `rep-${report.monthKey}-${Date.now()}`,
    month_key: report.monthKey,
    summary_json: JSON.stringify(report.summary || {}),
    notes: report.notes || '',
  };
  if (isLocalDbEnabled) {
    const res = await localApi('/manager-reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res?.record ? mapManagerReportFromDb(res.record) : null;
  }
  if (!isSupabaseConfigured || !supabase) return null;
  const data = await supabaseRpc('nara_submit_manager_report', {
    p_token: getSessionToken(),
    p_payload: payload,
  });
  emitRealtimeSignal('report');
  return data ? mapManagerReportFromDb(data) : null;
}

export async function dbMarkManagerReportRead(id) {
  if (isLocalDbEnabled) {
    const res = await localApi(`/manager-reports/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
    return res?.record ? mapManagerReportFromDb(res.record) : null;
  }
  if (!isSupabaseConfigured || !supabase) return null;
  const data = await supabaseRpc('nara_mark_manager_report_read', {
    p_token: getSessionToken(),
    p_id: id,
  });
  emitRealtimeSignal('report');
  return data ? mapManagerReportFromDb(data) : null;
}

export async function dbInsertOvertimeBatch(items) {
  const payloadItems = (Array.isArray(items) ? items : [items]).map((it) => ({
    id: it.id,
    user_id: it.userId,
    date_key: it.dateKey,
    requested_hours: Math.max(1, Math.round(Number(it.requestedHours || 1))),
    reason: it.reason || '',
    created_at: it.createdAt || new Date().toISOString(),
  }));
  if (isLocalDbEnabled) {
    const res = await localApi('/overtime', {
      method: 'POST',
      body: JSON.stringify({ items: payloadItems }),
    });
    return Array.isArray(res?.records) ? res.records.map(mapOvertimeFromDb) : [];
  }
  if (!isSupabaseConfigured || !supabase) return [];
  const data = await supabaseRpc('nara_insert_overtime_batch', {
    p_token: getSessionToken(),
    p_items: payloadItems,
  });
  emitRealtimeSignal('overtime');
  return Array.isArray(data) ? data.map(mapOvertimeFromDb) : [];
}

export async function dbUpdateOvertimeStatus(
  id,
  status,
  { approvedHours = null, ownerNote = '' } = {}
) {
  if (isLocalDbEnabled) {
    const res = await localApi(`/overtime/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, approvedHours, ownerNote }),
    });
    return res?.record ? mapOvertimeFromDb(res.record) : null;
  }
  if (!isSupabaseConfigured || !supabase) return null;
  const data = await supabaseRpc('nara_update_overtime_status', {
    p_token: getSessionToken(),
    p_id: id,
    p_status: status,
    p_approved_hours:
      approvedHours !== null && approvedHours !== undefined
        ? Math.max(0, Math.round(Number(approvedHours)))
        : null,
    p_owner_note: ownerNote || '',
  });
  emitRealtimeSignal('overtime');
  return data ? mapOvertimeFromDb(data) : null;
}

export async function dbInsertKasbon(req) {
  const payload = {
    id: req.id,
    month_key: req.monthKey,
    amount: Number(req.amount || 0),
    reason: req.reason,
    created_at: req.createdAt,
  };
  if (isLocalDbEnabled) {
    await localApi('/kasbon', { method: 'POST', body: JSON.stringify(payload) });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_insert_kasbon', {
    p_token: getSessionToken(),
    p_payload: payload,
  });
  emitRealtimeSignal('kasbon');
}

export async function dbUpdateKasbonStatus(id, status, { approvedAmount = null, ownerNote = '' } = {}) {
  if (isLocalDbEnabled) {
    await localApi(`/kasbon/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, approvedAmount, ownerNote }),
    });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_update_kasbon_status', {
    p_token: getSessionToken(),
    p_id: id,
    p_status: status,
    p_approved_amount:
      approvedAmount !== null && approvedAmount !== undefined ? Number(approvedAmount) : null,
    p_owner_note: ownerNote || '',
  });
  emitRealtimeSignal('kasbon');
}

export async function dbUpsertAdjustment(adjKey, userId, monthKey, adj) {
  const payload = {
    adj_key: adjKey,
    user_id: userId,
    month_key: monthKey,
    bonus: Number(adj.bonus || 0),
    bonus_note: adj.bonusNote || '',
    deduction: Number(adj.deduction || 0),
    deduction_note: adj.deductionNote || '',
    extra_overtime_hours: Number(adj.extraOvertimeHours || 0),
    updated_at: new Date().toISOString(),
  };
  if (isLocalDbEnabled) {
    await localApi('/adjustments', { method: 'POST', body: JSON.stringify(payload) });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_upsert_adjustment', {
    p_token: getSessionToken(),
    p_payload: payload,
  });
}

export async function dbUpsertPayslip(slip) {
  const payload = {
    id: slip.id,
    user_id: slip.userId,
    employee_name: slip.employeeName,
    employee_position: slip.employeePosition || 'Barista',
    month_key: slip.monthKey,
    required_work_days: Number(slip.requiredWorkDays || 0),
    off_days_count: Number(slip.offDaysCount || 0),
    present_days: slip.presentDays,
    paid_sick_days: Number(slip.paidSickDays || 0),
    overtime_hours: slip.overtimeHours,
    monthly_base_salary: Number(slip.monthlyBaseSalary ?? slip.baseSalary ?? 0),
    base_salary: slip.baseSalary,
    transport_per_day: slip.transportPerDay,
    transport_total: slip.transportTotal,
    overtime_per_hour: slip.overtimePerHour,
    overtime_total: slip.overtimeTotal,
    bonus: slip.bonus,
    bonus_note: slip.bonusNote || '',
    kasbon_total: slip.kasbonTotal || 0,
    deduction: slip.deduction,
    deduction_note: slip.deductionNote || '',
    net_salary: slip.netSalary,
    published_at: slip.publishedAt,
  };
  if (isLocalDbEnabled) {
    await localApi('/payslips', { method: 'POST', body: JSON.stringify(payload) });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_upsert_payslip', {
    p_token: getSessionToken(),
    p_payload: payload,
  });
  emitRealtimeSignal('payslip');
}

export async function dbSavePushSubscription({ endpoint, p256dh, auth, userAgent }) {
  if (isLocalDbEnabled) {
    await localApi('/push-subscriptions', {
      method: 'POST',
      body: JSON.stringify({ endpoint, p256dh, auth, userAgent }),
    });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_save_push_subscription', {
    p_token: getSessionToken(),
    p_endpoint: endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_user_agent: userAgent || '',
  });
}

export async function dbDeletePushSubscription(endpoint) {
  if (!endpoint) return;
  if (isLocalDbEnabled) {
    await localApi('/push-subscriptions', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
    });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_delete_push_subscription', {
    p_token: getSessionToken(),
    p_endpoint: endpoint,
  });
}

export async function dbSendWebPush({ target, targetUserId, title, body, tag, url }) {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, sent: 0, error: 'Supabase belum aktif.' };
  }
  const token = getSessionToken();
  if (!token) {
    return { ok: false, sent: 0, error: 'Sesi login tidak ditemukan.' };
  }
  try {
    const { data, error } = await supabase.functions.invoke('send-push', {
      body: {
        token,
        target,
        targetUserId: targetUserId || '',
        title,
        body,
        tag: tag || 'nara-coffe-push',
        url: url || '/',
      },
    });
    if (error) {
      let detail = error.message || 'Edge Function send-push menolak permintaan.';
      try {
        if (error.context && typeof error.context.json === 'function') {
          const errBody = await error.context.json();
          if (errBody?.error) detail = errBody.error;
        }
      } catch {
        // abaikan jika body bukan JSON
      }
      return {
        ok: false,
        sent: 0,
        error: detail,
      };
    }
    return data || { ok: true, sent: 0 };
  } catch (err) {
    return {
      ok: false,
      sent: 0,
      error: err?.message || 'Gagal menghubungi Edge Function send-push.',
    };
  }
}

export async function dbFetchSuperadminMeta() {
  if (isLocalDbEnabled) {
    return localApi('/superadmin/meta');
  }
  if (!isSupabaseConfigured || !supabase) return null;
  return supabaseRpc('nara_fetch_superadmin_meta', {
    p_token: getSessionToken(),
  });
}

export async function dbRevokeSession(tokenHash) {
  if (isLocalDbEnabled) {
    await localApi('/superadmin/revoke-session', {
      method: 'POST',
      body: JSON.stringify({ tokenHash }),
    });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_revoke_session', {
    p_token: getSessionToken(),
    p_target_hash: tokenHash,
  });
}

export async function dbAdminDeletePushSubscription(endpoint) {
  if (isLocalDbEnabled) {
    await localApi('/superadmin/delete-push', {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
    });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_admin_delete_push_subscription', {
    p_token: getSessionToken(),
    p_endpoint: endpoint,
  });
}

export async function dbResetOperationalData() {
  if (isLocalDbEnabled) {
    await localApi('/superadmin/reset-data', { method: 'POST', body: '{}' });
    return;
  }
  if (!isSupabaseConfigured || !supabase) return;
  await supabaseRpc('nara_reset_operational_data', {
    p_token: getSessionToken(),
  });
  emitRealtimeSignal('reset');
}
