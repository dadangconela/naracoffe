import fs from 'node:fs';
import path from 'node:path';
import { loadEnv } from 'vite';
import {
  adminDeletePushSubscriptionLocal,
  cleanupOldPhotosLocal,
  deleteAttendanceLocal,
  deleteEmployeeLocal,
  deleteOffDayOverrideLocal,
  deletePushSubscriptionLocal,
  fetchAllLocalData,
  fetchSuperadminMetaLocal,
  getLocalDb,
  getLocalDbPaths,
  insertKasbonLocal,
  insertLeaveLocal,
  insertOvertimeBatchLocal,
  loginLocal,
  logoutLocal,
  markManagerReportReadLocal,
  recordAttendanceServerLocal,
  requireSessionLocal,
  resetOperationalDataLocal,
  revokeSessionLocal,
  savePushSubscriptionLocal,
  saveShopConfigLocal,
  saveUploadedPhotoLocal,
  submitManagerReportLocal,
  updateEmployeeScheduleLocal,
  updateKasbonStatusLocal,
  updateLeaveStatusLocal,
  updateOvertimeStatusLocal,
  uploadLeaveSkdLocal,
  upsertAdjustmentLocal,
  upsertAttendanceLocal,
  upsertEmployeeLocal,
  upsertOffDayOverrideLocal,
  upsertPayslipLocal,
} from './localDb.js';

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function extractToken(req, urlObj) {
  const auth = String(req.headers.authorization || '');
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return urlObj.searchParams.get('token') || '';
}

export function localDbPlugin() {
  const sseClients = new Set();

  const broadcast = (event, payload) => {
    const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(data);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  return {
    name: 'naracoffe-local-sqlite-db',
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.root, '');
      const useLocalDb = String(env.VITE_USE_LOCAL_DB || '').toLowerCase() === 'true';
      if (!useLocalDb) return;

      getLocalDb();
      const { DB_PATH, UPLOADS_DIR } = getLocalDbPaths();
      console.log(`[local-db] SQLite aktif di ${DB_PATH}`);

      server.middlewares.use(async (req, res, next) => {
        const urlObj = new URL(req.url || '/', 'http://localhost');
        const pathname = urlObj.pathname;
        if (!pathname.startsWith('/api/local-db')) {
          return next();
        }

        const token = extractToken(req, urlObj);

        try {
          if (req.method === 'GET' && pathname === '/api/local-db/health') {
            return sendJson(res, 200, { ok: true, dbPath: DB_PATH });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/login') {
            const body = await readJsonBody(req);
            const result = loginLocal(body.username, body.password);
            return sendJson(res, 200, result);
          }

          if (req.method === 'POST' && pathname === '/api/local-db/logout') {
            logoutLocal(token);
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'GET' && pathname === '/api/local-db/events') {
            requireSessionLocal(token);
            res.writeHead(200, {
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
              Connection: 'keep-alive',
            });
            res.write(': connected\n\n');
            sseClients.add(res);
            req.on('close', () => sseClients.delete(res));
            return;
          }

          if (req.method === 'GET' && pathname.startsWith('/api/local-db/uploads/')) {
            const rel = decodeURIComponent(pathname.slice('/api/local-db/uploads/'.length));
            const filePath = path.resolve(UPLOADS_DIR, rel);
            if (!filePath.startsWith(UPLOADS_DIR) || !fs.existsSync(filePath)) {
              res.statusCode = 404;
              res.end('Not found');
              return;
            }
            const ext = path.extname(filePath).toLowerCase();
            const mime =
              ext === '.png'
                ? 'image/png'
                : ext === '.webp'
                  ? 'image/webp'
                  : 'image/jpeg';
            res.setHeader('Content-Type', mime);
            fs.createReadStream(filePath).pipe(res);
            return;
          }

          if (req.method === 'GET' && pathname === '/api/local-db/all') {
            const monthsBack = urlObj.searchParams.has('monthsBack')
              ? Number(urlObj.searchParams.get('monthsBack'))
              : 3;
            return sendJson(res, 200, fetchAllLocalData(token, monthsBack));
          }

          if (req.method === 'POST' && pathname === '/api/local-db/cleanup-photos') {
            const body = await readJsonBody(req);
            return sendJson(res, 200, cleanupOldPhotosLocal(token, body.days ?? 90));
          }

          if (req.method === 'POST' && pathname === '/api/local-db/push-subscriptions') {
            const body = await readJsonBody(req);
            savePushSubscriptionLocal(token, body);
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'DELETE' && pathname === '/api/local-db/push-subscriptions') {
            const body = await readJsonBody(req);
            deletePushSubscriptionLocal(token, body.endpoint);
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'GET' && pathname === '/api/local-db/superadmin/meta') {
            return sendJson(res, 200, fetchSuperadminMetaLocal(token));
          }

          if (req.method === 'POST' && pathname === '/api/local-db/superadmin/revoke-session') {
            const body = await readJsonBody(req);
            revokeSessionLocal(token, body.tokenHash);
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/superadmin/delete-push') {
            const body = await readJsonBody(req);
            adminDeletePushSubscriptionLocal(token, body.endpoint);
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/superadmin/reset-data') {
            resetOperationalDataLocal(token);
            broadcast('sync', { kind: 'reset' });
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/shop-config') {
            const body = await readJsonBody(req);
            saveShopConfigLocal(token, body);
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/employees') {
            const body = await readJsonBody(req);
            upsertEmployeeLocal(token, body);
            broadcast('sync', { kind: 'employee' });
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'PATCH' && pathname.startsWith('/api/local-db/employees/') && pathname.endsWith('/schedule')) {
            const id = decodeURIComponent(
              pathname.slice('/api/local-db/employees/'.length, -'/schedule'.length)
            );
            const body = await readJsonBody(req);
            updateEmployeeScheduleLocal(token, { ...body, id });
            broadcast('sync', { kind: 'schedule' });
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/off-days') {
            const body = await readJsonBody(req);
            const saved = upsertOffDayOverrideLocal(token, body);
            broadcast('sync', { kind: 'schedule' });
            return sendJson(res, 200, { ok: true, record: saved });
          }

          if (req.method === 'DELETE' && pathname.startsWith('/api/local-db/off-days/')) {
            const id = decodeURIComponent(pathname.slice('/api/local-db/off-days/'.length));
            deleteOffDayOverrideLocal(token, id);
            broadcast('sync', { kind: 'schedule' });
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'DELETE' && pathname.startsWith('/api/local-db/employees/')) {
            const id = decodeURIComponent(pathname.slice('/api/local-db/employees/'.length));
            deleteEmployeeLocal(token, id);
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/attendance') {
            const body = await readJsonBody(req);
            const saved = upsertAttendanceLocal(token, body);
            if (saved) broadcast('sync', { kind: 'attendance' });
            return sendJson(res, 200, { ok: true, record: saved });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/attendance/record-server') {
            const body = await readJsonBody(req);
            const saved = recordAttendanceServerLocal(token, body);
            if (saved) broadcast('sync', { kind: 'attendance' });
            return sendJson(res, 200, { ok: true, record: saved });
          }

          if (req.method === 'DELETE' && pathname.startsWith('/api/local-db/attendance/')) {
            const id = decodeURIComponent(pathname.slice('/api/local-db/attendance/'.length));
            deleteAttendanceLocal(token, id);
            broadcast('sync', { kind: 'attendance' });
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/leaves') {
            const body = await readJsonBody(req);
            const saved = insertLeaveLocal(token, body);
            if (saved) broadcast('sync', { kind: 'leave' });
            return sendJson(res, 200, { ok: true, record: saved });
          }

          if (req.method === 'PATCH' && pathname.startsWith('/api/local-db/leaves/') && pathname.endsWith('/skd')) {
            const id = decodeURIComponent(
              pathname.slice('/api/local-db/leaves/'.length, -'/skd'.length)
            );
            const body = await readJsonBody(req);
            const saved = uploadLeaveSkdLocal(token, id, body.skdPhotoUrl);
            broadcast('sync', { kind: 'leave' });
            return sendJson(res, 200, { ok: true, record: saved });
          }

          if (req.method === 'PATCH' && pathname.startsWith('/api/local-db/leaves/')) {
            const id = decodeURIComponent(pathname.slice('/api/local-db/leaves/'.length));
            const body = await readJsonBody(req);
            const saved = updateLeaveStatusLocal(token, id, body.status, {
              skdStatus: body.skdStatus ?? null,
              isPaidSick: body.isPaidSick ?? null,
            });
            broadcast('sync', { kind: 'leave' });
            return sendJson(res, 200, { ok: true, record: saved });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/manager-reports') {
            const body = await readJsonBody(req);
            const saved = submitManagerReportLocal(token, body);
            broadcast('sync', { kind: 'report' });
            return sendJson(res, 200, { ok: true, record: saved });
          }

          if (req.method === 'PATCH' && pathname.startsWith('/api/local-db/manager-reports/') && pathname.endsWith('/read')) {
            const id = decodeURIComponent(
              pathname.slice('/api/local-db/manager-reports/'.length, -'/read'.length)
            );
            const saved = markManagerReportReadLocal(token, id);
            broadcast('sync', { kind: 'report' });
            return sendJson(res, 200, { ok: true, record: saved });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/overtime') {
            const body = await readJsonBody(req);
            const saved = insertOvertimeBatchLocal(token, body);
            broadcast('sync', { kind: 'overtime' });
            return sendJson(res, 200, { ok: true, records: saved });
          }

          if (req.method === 'PATCH' && pathname.startsWith('/api/local-db/overtime/')) {
            const id = decodeURIComponent(pathname.slice('/api/local-db/overtime/'.length));
            const body = await readJsonBody(req);
            const saved = updateOvertimeStatusLocal(token, id, body.status, {
              approvedHours: body.approvedHours ?? null,
              ownerNote: body.ownerNote || '',
            });
            broadcast('sync', { kind: 'overtime' });
            return sendJson(res, 200, { ok: true, record: saved });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/kasbon') {
            const body = await readJsonBody(req);
            const saved = insertKasbonLocal(token, body);
            if (saved) broadcast('sync', { kind: 'kasbon' });
            return sendJson(res, 200, { ok: true, record: saved });
          }

          if (req.method === 'PATCH' && pathname.startsWith('/api/local-db/kasbon/')) {
            const id = decodeURIComponent(pathname.slice('/api/local-db/kasbon/'.length));
            const body = await readJsonBody(req);
            updateKasbonStatusLocal(
              token,
              id,
              body.status,
              body.approvedAmount ?? null,
              body.ownerNote || ''
            );
            broadcast('sync', { kind: 'kasbon' });
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/adjustments') {
            const body = await readJsonBody(req);
            upsertAdjustmentLocal(token, body);
            broadcast('sync', { kind: 'payroll' });
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/payslips') {
            const body = await readJsonBody(req);
            upsertPayslipLocal(token, body);
            broadcast('sync', { kind: 'payslip' });
            return sendJson(res, 200, { ok: true });
          }

          if (req.method === 'POST' && pathname === '/api/local-db/upload') {
            const body = await readJsonBody(req);
            const url = saveUploadedPhotoLocal(token, body.dataUrl, body.path);
            return sendJson(res, 200, { ok: true, url });
          }

          return sendJson(res, 404, { error: 'Endpoint local-db tidak ditemukan.' });
        } catch (err) {
          return sendJson(res, err?.statusCode || 500, {
            error: err?.message || 'Terjadi kesalahan pada database lokal.',
          });
        }
      });
    },
  };
}
