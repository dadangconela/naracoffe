import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { DEFAULT_SHOP_CONFIG, DEFAULT_USERS } from '../utils/storage';

const PHOTO_BUCKET = 'attendance-photos';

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
  if (!isSupabaseConfigured || !supabase) return dataUrl;

  try {
    const blob = dataUrlToBlob(dataUrl);
    const { error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(path, blob, {
        contentType: 'image/jpeg',
        upsert: true,
      });

    if (error) {
      return dataUrl;
    }

    const { data } = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path);
    return data?.publicUrl ? `${data.publicUrl}?t=${Date.now()}` : dataUrl;
  } catch {
    return dataUrl;
  }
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
    password: row.password || row.pin_code || '123456',
    shiftStart: row.shift_start || '08:00',
    shiftEnd: row.shift_end || '16:00',
    isActive: row.is_active !== false,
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
    password: u.password || '123456',
    shift_start: u.shiftStart || '08:00',
    shift_end: u.shiftEnd || '16:00',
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
    createdAt: row.created_at,
  };
}

function mapKasbonFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    monthKey: row.month_key,
    amount: row.amount ?? 0,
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
    presentDays: row.present_days ?? 0,
    overtimeHours: row.overtime_hours ?? 0,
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

export async function fetchAllFromSupabase() {
  if (!isSupabaseConfigured || !supabase) return null;

  const [shopRes, empRes, recRes, leaveRes, kasbonRes, adjRes, slipRes] = await Promise.all([
    supabase.from('shop_config').select('*').eq('id', 1).maybeSingle(),
    supabase.from('employees').select('*').order('created_at', { ascending: true }),
    supabase.from('attendance_records').select('*').order('clock_in_at', { ascending: false }),
    supabase.from('leave_requests').select('*').order('created_at', { ascending: false }),
    supabase.from('kasbon_requests').select('*').order('created_at', { ascending: false }),
    supabase.from('payroll_adjustments').select('*'),
    supabase.from('payslips').select('*').order('published_at', { ascending: false }),
  ]);

  const firstError =
    shopRes.error ||
    empRes.error ||
    recRes.error ||
    leaveRes.error ||
    adjRes.error ||
    slipRes.error;

  if (firstError) {
    throw new Error(firstError.message || 'Gagal memuat data dari Supabase.');
  }

  const payrollAdjustments = {};
  for (const row of adjRes.data || []) {
    payrollAdjustments[row.adj_key] = {
      bonus: row.bonus ?? 0,
      bonusNote: row.bonus_note || '',
      deduction: row.deduction ?? 0,
      deductionNote: row.deduction_note || '',
      extraOvertimeHours: row.extra_overtime_hours ?? 0,
    };
  }

  const users =
    empRes.data && empRes.data.length > 0
      ? empRes.data.map(mapUserFromDb)
      : DEFAULT_USERS;

  return {
    shopConfig: mapShopFromDb(shopRes.data),
    users,
    records: (recRes.data || []).map(mapRecordFromDb),
    leaveRequests: (leaveRes.data || []).map(mapLeaveFromDb),
    kasbonRequests: kasbonRes.error ? [] : (kasbonRes.data || []).map(mapKasbonFromDb),
    payrollAdjustments,
    payslips: (slipRes.data || []).map(mapPayslipFromDb),
  };
}

export async function dbSaveShopConfig(cfg) {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.from('shop_config').upsert({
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
  });
  if (error) throw new Error(error.message);
}

export async function dbUpsertEmployee(emp) {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.from('employees').upsert(mapUserToDb(emp));
  if (error) throw new Error(error.message);
}

export async function dbDeleteEmployee(empId) {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.from('employees').delete().eq('id', empId);
  if (error) throw new Error(error.message);
}

export async function dbUpsertAttendance(rec) {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.from('attendance_records').upsert({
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
  });
  if (error) throw new Error(error.message);
}

/**
 * Mencatat absen menggunakan waktu server PostgreSQL (anti manipulasi jam HP).
 * Jika fungsi RPC belum dipasang di Supabase, otomatis fallback ke upsert biasa.
 */
export async function dbRecordAttendanceServer({
  userId,
  mode,
  photoUrl,
  distanceMeters,
  gpsAccuracy,
  gpsFlag,
}) {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase.rpc('record_attendance_server', {
    p_user_id: userId,
    p_mode: mode,
    p_photo_url: photoUrl || null,
    p_distance: distanceMeters ?? null,
    p_gps_accuracy: gpsAccuracy ?? null,
    p_gps_flag: gpsFlag || '',
  });
  if (error) {
    return null;
  }
  return data ? mapRecordFromDb(data) : null;
}

export function subscribeOwnerRealtime({
  onAttendanceEvent,
  onLeaveEvent,
  onKasbonEvent,
}) {
  if (!isSupabaseConfigured || !supabase) return () => {};
  const channel = supabase
    .channel('nara-owner-live')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'attendance_records' },
      (payload) => {
        if (payload.new && onAttendanceEvent) {
          onAttendanceEvent(mapRecordFromDb(payload.new), payload.eventType);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'leave_requests' },
      (payload) => {
        if (payload.new && onLeaveEvent) {
          onLeaveEvent(mapLeaveFromDb(payload.new));
        }
      }
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'kasbon_requests' },
      (payload) => {
        if (payload.new && onKasbonEvent) {
          onKasbonEvent(mapKasbonFromDb(payload.new));
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function dbDeleteAttendance(recId) {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase
    .from('attendance_records')
    .delete()
    .eq('id', recId);
  if (error) throw new Error(error.message);
}

export async function dbInsertLeave(req) {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.from('leave_requests').insert({
    id: req.id,
    user_id: req.userId,
    type: req.type,
    date_key: req.dateKey,
    reason: req.reason,
    status: req.status,
    created_at: req.createdAt,
  });
  if (error) throw new Error(error.message);
}

export async function dbUpdateLeaveStatus(id, status) {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase
    .from('leave_requests')
    .update({ status })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function dbInsertKasbon(req) {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.from('kasbon_requests').insert({
    id: req.id,
    user_id: req.userId,
    month_key: req.monthKey,
    amount: Number(req.amount || 0),
    reason: req.reason,
    status: req.status,
    created_at: req.createdAt,
  });
  if (error) throw new Error(error.message);
}

export async function dbUpdateKasbonStatus(id, status) {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase
    .from('kasbon_requests')
    .update({ status })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function dbUpsertAdjustment(adjKey, userId, monthKey, adj) {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.from('payroll_adjustments').upsert({
    adj_key: adjKey,
    user_id: userId,
    month_key: monthKey,
    bonus: Number(adj.bonus || 0),
    bonus_note: adj.bonusNote || '',
    deduction: Number(adj.deduction || 0),
    deduction_note: adj.deductionNote || '',
    extra_overtime_hours: Number(adj.extraOvertimeHours || 0),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

export async function dbUpsertPayslip(slip) {
  if (!isSupabaseConfigured || !supabase) return;
  const { error } = await supabase.from('payslips').upsert({
    id: slip.id,
    user_id: slip.userId,
    employee_name: slip.employeeName,
    employee_position: slip.employeePosition || 'Barista',
    month_key: slip.monthKey,
    present_days: slip.presentDays,
    overtime_hours: slip.overtimeHours,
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
  });
  if (error) throw new Error(error.message);
}
