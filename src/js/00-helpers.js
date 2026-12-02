'use strict';
/* =====================================================================
   ALI — Adaptive Learning & Intelligence
   Built into one HTML file by build.py (edit src/, not dist/).
   Storage: IndexedDB. Retrieval: in-browser BM25.
   The Diagnostics view runs the in-app self-test suite.
   ===================================================================== */

/* ------------------------------------------------------------------ */
/* 0. Tiny helpers                                                     */
/* ------------------------------------------------------------------ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const uid = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
const nowISO = () => new Date().toISOString();
const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isLiveDoc = d => d.status !== 'superseded';

/** Only http(s) may ever become a clickable link (blocks javascript: and data:). */
function safeHttpUrl(value) {
  try {
    const url = new URL(String(value));
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}
const clamp01 = n => Math.max(0, Math.min(1, n));
const fmtBytes = n =>
  n == null
    ? '—'
    : n < 1024
      ? n + ' B'
      : n < 1048576
        ? (n / 1024).toFixed(1) + ' KB'
        : (n / 1048576).toFixed(2) + ' MB';
const fmtDate = s => {
  try {
    return new Date(s).toLocaleString();
  } catch {
    return String(s);
  }
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* Global UI language: 'en' | 'fa' */
/* sessionStorage throws in some privacy modes; the app must still start. */
function rememberLang(lang) {
  try {
    sessionStorage.setItem('ali.lang', lang);
  } catch (_) {
    /* optional */
  }
}
function recallLang() {
  try {
    return sessionStorage.getItem('ali.lang');
  } catch (_) {
    return null;
  }
}

let LANG = recallLang() || 'en';
const t = (en, fa) => (LANG === 'fa' ? fa : en);

function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = kind;
  el.textContent = msg;
  $('#toast').appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = '.4s';
    setTimeout(() => el.remove(), 420);
  }, 4200);
}
