/* ------------------------------------------------------------------ */
/* 7. Auth (optional local passcode gate for destructive operations)   */
/* ------------------------------------------------------------------ */
let UNLOCKED = false; // recalculated at boot
const subtleOK = !!(window.crypto && crypto.subtle && crypto.subtle.importKey);

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
function bytesToHex(buf) {
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function pbkdf2(pass, saltHex, iter) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, [
    'deriveBits'
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: iter, hash: 'SHA-256' },
    key,
    256
  );
  return bytesToHex(bits);
}
async function setPasscode(pass) {
  if (!subtleOK) throw new Error('Web Crypto unavailable — cannot hash a passcode in this context.');
  if (!pass || pass.length < 8) throw new Error('Passcode must be at least 8 characters.');
  const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await pbkdf2(pass, salt, S.authIter);
  await setSetting('authSalt', salt);
  await setSetting('authHash', hash);
  await setSetting('authEnabled', true);
  UNLOCKED = true;
  await audit('auth.passcode_set', 'PBKDF2-SHA256 / ' + S.authIter + ' iterations');
}
async function verifyPasscode(pass) {
  if (!S.authEnabled) return true;
  if (!S.authSalt || !S.authHash) return false;
  const h = await pbkdf2(pass, S.authSalt, S.authIter);
  return h === S.authHash;
}
async function requireAdmin(reason) {
  if (!S.authEnabled || UNLOCKED) return true;
  const pass = prompt(t('Admin passcode required for: ', 'رمز مدیریت لازم است برای: ') + reason);
  if (pass == null) return false;
  const ok = await verifyPasscode(pass);
  if (ok) {
    UNLOCKED = true;
    await audit('auth.unlock', reason);
  } else {
    toast(t('Incorrect passcode.', 'رمز نادرست است.'), 'err');
    await audit('auth.fail', reason);
  }
  return ok;
}
