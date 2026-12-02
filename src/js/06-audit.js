/* ------------------------------------------------------------------ */
/* 6. Audit log                                                        */
/* ------------------------------------------------------------------ */
async function audit(action, detail = '', actor = 'user') {
  try {
    await idbPut('audit', { ts: nowISO(), action, detail: String(detail).slice(0, 800), actor });
  } catch (e) {
    console.warn('audit failed', e);
  }
}
