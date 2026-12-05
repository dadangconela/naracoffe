import crypto from 'node:crypto';

const ecdh = crypto.createECDH('prime256v1');
ecdh.generateKeys();

const publicKey = ecdh.getPublicKey().toString('base64url');
const privateKey = ecdh.getPrivateKey().toString('base64url');

console.log('=== VAPID Keys untuk Web Push PWA Nara Coffe ===\n');
console.log('1) Simpan di .env & Vercel Environment Variables (Publik):');
console.log(`VITE_VAPID_PUBLIC_KEY=${publicKey}\n`);
console.log('2) Simpan di Supabase Edge Function Secrets (RAHASIA, jangan commit ke Git):');
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log('VAPID_SUBJECT=mailto:email-anda@gmail.com  (WAJIB domain publik asli, jangan .local agar diterima Apple iOS/Safari)\n');
