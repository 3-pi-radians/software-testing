'use client';
// Session handling + authenticated fetch for the MediConnect frontend.
// The JWT issued by the patient service is kept in localStorage (key "mc_token") and the
// public user profile in "mc_user". Every API call goes through apiFetch, which
// attaches the token and sends the user back to /login on a 401.

export const API = '/proxy';
const TOKEN_KEY = 'mc_token';
const USER_KEY = 'mc_user';

function safeGet(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

export function getToken() {
  return safeGet(TOKEN_KEY);
}

export function getUser() {
  try { return JSON.parse(safeGet(USER_KEY) || 'null'); } catch { return null; }
}

export function setSession(token, user) {
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
  } catch { /* ignore */ }
}

// Decodes the JWT payload without verifying it — only used to skip an obviously
// expired or malformed token client-side. The server does the real verification.
export function decodeToken(token) {
  try {
    const part = token.split('.')[1];
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function hasValidSession() {
  const token = getToken();
  if (!token) return false;
  const claims = decodeToken(token);
  if (!claims || typeof claims.exp !== 'number') return false;
  return claims.exp * 1000 > Date.now();
}

export function redirectToLogin(reason) {
  clearSession();
  const q = reason ? `?reason=${encodeURIComponent(reason)}` : '';
  if (!window.location.pathname.startsWith('/login')) {
    window.location.assign(`/login${q}`);
  }
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { ...options, headers });
  if (res.status === 401) {
    redirectToLogin('expired');
  }
  return res;
}
