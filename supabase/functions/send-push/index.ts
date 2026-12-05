import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const vapidPublicKey = (Deno.env.get('VAPID_PUBLIC_KEY') || '').trim();
    const vapidPrivateKey = (Deno.env.get('VAPID_PRIVATE_KEY') || '').trim();
    const vapidSubject = (
      Deno.env.get('VAPID_SUBJECT') || 'mailto:dadangconela@gmail.com'
    ).trim();

    if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
      return jsonResponse(
        { error: 'Konfigurasi VAPID / Supabase server belum lengkap.' },
        500
      );
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    const body = await req.json();
    const token = String(body?.token || '').trim();
    const target = String(body?.target || 'owners'); // 'owners' | 'user' | 'self'
    const targetUserId = String(body?.targetUserId || '').trim();
    const title = String(body?.title || 'Nara Coffe').slice(0, 120);
    const message = String(body?.body || '').slice(0, 300);
    const tag = String(body?.tag || 'nara-coffe-push').slice(0, 64);
    const rawUrl = String(body?.url || '/').trim();
    const url = rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl.slice(0, 200) : '/';

    if (!token || !message) {
      return jsonResponse({ error: 'Token dan isi pesan wajib diisi.' }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const tokenHash = await sha256Hex(token);

    const { data: sessionRow, error: sessErr } = await admin
      .from('auth_sessions')
      .select('user_id, expires_at')
      .eq('token_hash', tokenHash)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();

    if (sessErr || !sessionRow) {
      const detail = sessErr
        ? `db_error: ${sessErr.message} (${sessErr.code || ''})`
        : `session_not_found (hash_prefix=${tokenHash.slice(0, 8)})`;
      console.error('[send-push] auth failed:', detail);
      return jsonResponse(
        { error: `Sesi tidak valid atau kedaluwarsa (${detail}).` },
        401
      );
    }

    const { data: caller } = await admin
      .from('employees')
      .select('id, role, is_active')
      .eq('id', sessionRow.user_id)
      .maybeSingle();

    if (!caller || caller.is_active === false) {
      return jsonResponse({ error: 'Akun tidak aktif.' }, 403);
    }

    // Tentukan target user_id berdasarkan role pemanggil (RBAC ketat)
    let targetUserIds: string[] = [];
    if (target === 'self') {
      targetUserIds = [caller.id];
    } else if (target === 'owners') {
      const { data: owners } = await admin
        .from('employees')
        .select('id')
        .in('role', ['owner', 'superadmin'])
        .eq('is_active', true);
      targetUserIds = (owners || []).map((o) => o.id);
    } else if (target === 'user') {
      if (caller.role !== 'owner' && caller.role !== 'superadmin') {
        return jsonResponse({ error: 'Hanya Owner atau Superadmin yang dapat mengirim push ke karyawan.' }, 403);
      }
      if (!targetUserId) {
        return jsonResponse({ error: 'targetUserId wajib diisi.' }, 400);
      }
      targetUserIds = [targetUserId];
    } else {
      return jsonResponse({ error: 'Target push tidak dikenal.' }, 400);
    }

    if (targetUserIds.length === 0) {
      return jsonResponse({ ok: true, sent: 0 });
    }

    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('endpoint, p256dh, auth')
      .in('user_id', targetUserIds);

    if (!subs || subs.length === 0) {
      return jsonResponse({ ok: true, sent: 0 });
    }

    const payloadStr = JSON.stringify({ title, body: message, url, tag });
    let sent = 0;
    const staleEndpoints: string[] = [];
    const failed: Array<{ statusCode?: number; message: string }> = [];

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payloadStr,
            {
              TTL: 86400,
              urgency: 'high',
            }
          );
          sent += 1;
        } catch (err: unknown) {
          const e = err as { statusCode?: number; body?: string; message?: string };
          const statusCode = e?.statusCode;
          const detail = String(e?.body || e?.message || err || 'Unknown push error').slice(0, 200);
          console.error(
            '[send-push] delivery failed:',
            statusCode,
            detail,
            `(sub=${vapidSubject}, pubLen=${vapidPublicKey.length}, privLen=${vapidPrivateKey.length})`
          );
          failed.push({ statusCode, message: detail });
          if (statusCode === 404 || statusCode === 410) {
            staleEndpoints.push(sub.endpoint);
          }
        }
      })
    );

    if (staleEndpoints.length > 0) {
      await admin.from('push_subscriptions').delete().in('endpoint', staleEndpoints);
    }

    return jsonResponse({
      ok: true,
      sent,
      totalSubs: subs.length,
      cleaned: staleEndpoints.length,
      failed,
    });
  } catch (err: unknown) {
    return jsonResponse(
      { error: (err as Error)?.message || 'Gagal mengirim Web Push.' },
      500
    );
  }
});
