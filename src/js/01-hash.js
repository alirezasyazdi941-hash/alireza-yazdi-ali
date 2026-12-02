/* ------------------------------------------------------------------ */
/* 1. Hashing (SHA-256 with a documented non-crypto fallback)          */
/* ------------------------------------------------------------------ */
async function sha256Hex(str) {
  if (window.crypto && crypto.subtle && crypto.subtle.digest) {
    try {
      const buf = new TextEncoder().encode(str);
      const h = await crypto.subtle.digest('SHA-256', buf);
      return {
        hex: [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''),
        algo: 'SHA-256'
      };
    } catch (_) {
      /* fall through */
    }
  }
  // Fallback: cyrb128-style 128-bit non-cryptographic digest. Clearly labelled.
  let h1 = 1779033703,
    h2 = 3144134277,
    h3 = 1013904242,
    h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  const hex = [h1, h2, h3, h4].map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  return { hex, algo: 'cyrb128-fallback' };
}
