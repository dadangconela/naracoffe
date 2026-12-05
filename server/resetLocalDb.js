import { getLocalDbPaths, resetLocalDb } from './localDb.js';

resetLocalDb();
const { DB_PATH } = getLocalDbPaths();
console.log(`Database lokal berhasil di-reset dan di-seed ulang: ${DB_PATH}`);
