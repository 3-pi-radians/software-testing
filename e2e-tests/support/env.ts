// Central test configuration. Every value can be overridden through env vars.
export const BASE_URL = process.env.BASE_URL || 'http://localhost:3001';
// The patient service (the single backend under test).
export const API_URL = process.env.API_URL || 'http://127.0.0.1:8081';
export const JWT_SECRET = process.env.JWT_SECRET || 'mediconnect-dev-secret-change-me';

export const ADMIN = {
  email: process.env.ADMIN_EMAIL || 'admin@mediconnect.local',
  password: process.env.ADMIN_PASSWORD || 'Admin@1234',
};

export const DB = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
};

export const AUTH_DIR = require('node:path').join(__dirname, '..', '.auth');
