/* ------------------------------------------------------------------ */
/* 10. Extractors                                                      */
/* ------------------------------------------------------------------ */
const MAX_FILE_BYTES = () => S.maxFileBytes || DEFAULT_SETTINGS.maxFileBytes;

function parseFrontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const mm = /^([A-Za-z_][\w-]*)\s*:\s*(.+)$/.exec(line.trim());
    if (mm) meta[mm[1].toLowerCase()] = mm[2].replace(/^["']|["']$/g, '').trim();
  }
  return { meta, body: text.slice(m[0].length) };
}

const BLOCK_TAGS = new Set(
  (
    'ADDRESS ARTICLE ASIDE BLOCKQUOTE BR CAPTION DD DIV DL DT FIGCAPTION FIGURE FOOTER ' +
    'H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION TABLE TBODY TFOOT THEAD TR UL'
  ).split(' ')
);

/** innerText is not computed for a detached document, so add the line breaks ourselves. */
function blockText(root) {
  const out = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (typeof node === 'string') {
      out.push(node);
      continue;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      out.push(node.nodeValue.replace(/\s+/g, ' '));
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const edge = BLOCK_TAGS.has(node.tagName) ? '\n' : /^T[DH]$/.test(node.tagName) ? ' ' : '';
    out.push(edge);
    stack.push(edge);
    for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
  return out
    .join('')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/ {2,}/g, ' ')
    .trim();
}

function htmlToText(html) {
  // DOMParser documents are inert: no scripts run and no resources load.
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const attr = (selector, name = 'content') => doc.querySelector(selector)?.getAttribute(name) || '';
  // Read metadata before anything is removed (the canonical link is a <link>).
  const meta = {
    title: doc.querySelector('title')?.textContent?.trim() || '',
    author: attr('meta[name="author"]') || attr('meta[property="article:author"]'),
    publisher: attr('meta[property="og:site_name"]'),
    pubDate:
      attr('meta[property="article:published_time"]') ||
      attr('meta[name="date"]') ||
      attr('time[datetime]', 'datetime'),
    description: attr('meta[name="description"]'),
    license: attr('meta[name="license"]'),
    canonical: attr('link[rel="canonical"]', 'href')
  };
  doc
    .querySelectorAll('script,style,noscript,template,iframe,object,embed,svg,form,link,meta')
    .forEach(n => n.remove());
  return { text: blockText(doc.body || doc.documentElement), meta, hadScripts: /<script/i.test(html) };
}

function csvToText(csv) {
  // RFC4180-ish parser (handles quoted fields with escaped quotes and newlines)
  const rows = [];
  let row = [],
    field = '',
    inQ = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (inQ) {
      if (c === '"') {
        if (csv[i + 1] === '"') {
          field += '"';
          i++;
        } else inQ = false;
      } else field += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ',') {
        row.push(field);
        field = '';
      } else if (c === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (c === '\r') {
        /* skip */
      } else field += c;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  if (!rows.length) return { text: '', rows: 0, cols: 0 };
  const header = rows[0];
  const lines = [];
  for (let r = 1; r < rows.length; r++) {
    const parts = [];
    for (let c = 0; c < header.length; c++) {
      const v = (rows[r][c] || '').trim();
      if (v) parts.push(header[c] + ': ' + v);
    }
    if (parts.length) lines.push(parts.join(' | '));
  }
  return { text: lines.join('\n'), rows: rows.length - 1, cols: header.length, header };
}

function jsonToText(json) {
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    throw new Error('Invalid JSON: ' + e.message);
  }
  const flat = [];
  const walk = (v, path, depth) => {
    if (depth > 6) return;
    if (v === null || typeof v !== 'object') {
      flat.push((path || 'value') + ': ' + String(v));
      return;
    }
    if (Array.isArray(v)) {
      v.slice(0, 400).forEach((x, i) => walk(x, path + '[' + i + ']', depth + 1));
      return;
    }
    for (const k of Object.keys(v).slice(0, 400)) walk(v[k], path ? path + '.' + k : k, depth + 1);
  };
  walk(parsed, '', 0);
  return { text: flat.join('\n'), keys: flat.length };
}

/* --- PDF: third-party parser, isolated in a sandboxed iframe --- */
const PDF_SANDBOX_HTML = __PDF_SANDBOX_HTML__;
const PDF_TIMEOUT_MS = 60000;

function parsePdfInSandbox(buffer) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts'); // never add allow-same-origin
    frame.hidden = true;

    const finish = (settle, value) => {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      frame.remove();
      settle(value);
    };
    const fail = reason => finish(reject, new Error('PDF extraction failed: ' + reason));
    const onMessage = event => {
      if (event.source !== frame.contentWindow) return;
      const msg = event.data || {};
      if (msg.type === 'ready') frame.contentWindow.postMessage({ type: 'extract', buffer }, '*', [buffer]);
      else if (msg.type === 'error') fail(String(msg.message));
      else if (msg.type === 'result') {
        if (!Array.isArray(msg.pages) || !msg.pages.every(p => typeof p === 'string'))
          return fail('invalid sandbox reply.');
        finish(resolve, {
          pages: msg.pages,
          pageCount: Number(msg.pageCount) || 0,
          pagesExtracted: Number(msg.pagesExtracted) || 0
        });
      }
    };
    const timer = setTimeout(
      () => fail('timed out (pdf.js needs network access to cdn.jsdelivr.net).'),
      PDF_TIMEOUT_MS
    );

    window.addEventListener('message', onMessage);
    frame.srcdoc = PDF_SANDBOX_HTML;
    document.body.appendChild(frame);
  });
}

async function extractPdf(file) {
  const { pages, pageCount, pagesExtracted } = await parsePdfInSandbox(await file.arrayBuffer());
  const text = pages
    .join('\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return {
    text,
    meta: { pageCount, pagesExtracted },
    warning:
      text.length < 40
        ? 'Very little text extracted — this is likely a scanned PDF. OCR is not available in this build.'
        : pageCount > pagesExtracted
          ? 'Only the first ' + pagesExtracted + ' of ' + pageCount + ' pages were extracted.'
          : ''
  };
}

/** Parse a File into {text, meta, warning, sourceType} */
async function extractFile(file) {
  if (file.size > MAX_FILE_BYTES()) {
    throw new Error('File exceeds configured size limit (' + fmtBytes(MAX_FILE_BYTES()) + ').');
  }
  const name = file.name || 'untitled';
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  const size = file.size;

  if (ext === 'pdf' || file.type === 'application/pdf') {
    const r = await extractPdf(file);
    return {
      ...r,
      sourceType: 'pdf',
      meta: { ...r.meta, filename: name, sizeBytes: size, chan: { metadata: true } }
    };
  }
  const text = await file.text();
  if (!text.trim()) throw new Error('File is empty or contains no readable text.');
  if (text.includes('\u0000')) throw new Error('This looks like a binary file, not text.');

  if (ext === 'html' || ext === 'htm' || file.type === 'text/html') {
    const r = htmlToText(text);
    return {
      text: r.text,
      sourceType: 'html',
      meta: {
        ...r.meta,
        filename: name,
        sizeBytes: size,
        chan: { metadata: true, html: true },
        scriptsStripped: r.hadScripts
      }
    };
  }
  if (ext === 'csv' || file.type === 'text/csv') {
    const r = csvToText(text);
    return {
      text: r.text || text,
      sourceType: 'csv',
      meta: {
        filename: name,
        sizeBytes: size,
        rows: r.rows,
        cols: r.cols,
        header: r.header,
        chan: { structured: true }
      }
    };
  }
  if (ext === 'json' || file.type === 'application/json') {
    const r = jsonToText(text);
    return {
      text: r.text,
      sourceType: 'json',
      meta: { filename: name, sizeBytes: size, fields: r.keys, chan: { structured: true } }
    };
  }
  if (ext === 'md' || ext === 'markdown') {
    const fm = parseFrontMatter(text);
    return {
      text: fm.body,
      sourceType: 'markdown',
      meta: {
        filename: name,
        sizeBytes: size,
        title: fm.meta.title || '',
        author: fm.meta.author || '',
        pubDate: fm.meta.date || fm.meta.published || '',
        tags: fm.meta.tags || '',
        chan: { metadata: !!Object.keys(fm.meta).length, frontmatter: true }
      }
    };
  }
  if (ext === 'txt' || ext === '' || file.type.startsWith('text/')) {
    return { text, sourceType: 'text', meta: { filename: name, sizeBytes: size, chan: {} } };
  }
  throw new Error('Unsupported file type: .' + ext + ' (supported: txt, md, csv, json, html, pdf)');
}

/* --- URL ingestion with SSRF-oriented guards (best effort in-browser) --- */
function isPrivateIPv4(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

function validateUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, reason: 'Malformed URL.' };
  }
  if (!/^https?:$/.test(u.protocol))
    return { ok: false, reason: 'Only http:// and https:// URLs are allowed.' };
  if (u.username || u.password) return { ok: false, reason: 'URLs containing credentials are rejected.' };
  const host = u.hostname.toLowerCase().replace(/\.+$/, '');
  if (host === 'localhost' || /\.(localhost|local|internal|home\.arpa)$/.test(host) || isPrivateIPv4(host)) {
    return {
      ok: false,
      reason: 'Destination is a loopback/private/link-local address and is blocked (SSRF guard).'
    };
  }
  // Also rejects IPv6 literals and single-label intranet names.
  if (!host.includes('.') || host.startsWith('['))
    return { ok: false, reason: 'Hostname has no public-looking domain component.' };
  return { ok: true, url: u };
}

/** Read a response body, stopping as soon as it passes the size limit. */
async function readTextLimited(resp, maxBytes) {
  if (!resp.body) return resp.text();
  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let size = 0,
    text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error('Response exceeds size limit.');
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function fetchUrl(rawUrl, { timeoutMs = 20000 } = {}) {
  const v = validateUrl(rawUrl);
  if (!v.ok) throw new Error(v.reason);
  const proxy = S.corsProxy;
  const target = proxy ? proxy.replace('{url}', encodeURIComponent(v.url.href)) : v.url.href;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs); // covers headers and body
  try {
    const resp = await fetch(target, {
      signal: ctrl.signal,
      redirect: 'follow',
      credentials: 'omit',
      mode: 'cors'
    });
    if (!resp.ok) throw new Error('HTTP ' + resp.status + ' ' + resp.statusText);
    // Through a proxy, resp.url is the proxy's address, not the source's.
    const finalUrl = proxy ? v.url.href : resp.url || v.url.href;
    const rechecked = validateUrl(finalUrl);
    if (!rechecked.ok) throw new Error('Redirected to a blocked destination: ' + rechecked.reason);

    const ctype = resp.headers.get('content-type') || '';
    if (ctype && !/^text\/|json|xml|html/i.test(ctype)) {
      throw new Error('Unsupported content type "' + ctype + '". Download the file and import it instead.');
    }
    const body = await readTextLimited(resp, MAX_FILE_BYTES());
    const common = { url: finalUrl, requestedUrl: rawUrl, contentType: ctype, fetchedAt: nowISO() };
    if (/html/i.test(ctype) || /^\s*<(!doctype html|html)/i.test(body)) {
      const r = htmlToText(body);
      return {
        text: r.text,
        sourceType: 'url',
        meta: {
          ...r.meta,
          ...common,
          scriptsStripped: r.hadScripts,
          chan: { metadata: true, html: true, network: true }
        }
      };
    }
    return { text: body, sourceType: 'url', meta: { ...common, chan: { network: true } } };
  } catch (e) {
    if (e.name === 'AbortError')
      throw new Error('Fetch failed: request timed out after ' + timeoutMs + ' ms.');
    if (e instanceof TypeError)
      throw new Error(
        'Fetch failed: ' +
          e.message +
          ' — most likely the site does not send CORS headers. Browser-side URL ingestion only works for CORS-enabled origins unless a proxy is configured in Settings.'
      );
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
