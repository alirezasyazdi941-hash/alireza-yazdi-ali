/* ------------------------------------------------------------------ */
/* 16. Backup / restore                                                */
/* ------------------------------------------------------------------ */
const SECRET_SETTINGS = new Set(['authHash', 'authSalt']);

/** Strip every credential from a settings row before it leaves the browser. */
function redactSetting(row) {
  if (SECRET_SETTINGS.has(row.k)) return { k: row.k, v: null };
  if (row.k === 'llm' && row.v) return { k: row.k, v: { ...row.v, apiKey: '' } };
  return row;
}

const blobToDataUrl = blob =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

function dataUrlToBlob(url) {
  const m = /^data:([^,]*?);base64,([A-Za-z0-9+/=]*)$/.exec(url);
  if (!m) return null;
  return new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] });
}

async function exportBackup({ includeBlobs = false } = {}) {
  const stores = ['documents', 'content', 'chunks', 'settings', 'tools', 'answers'];
  const dump = { format: 'ali-backup', version: 1, exportedAt: nowISO(), dbVersion: DB_VER, stores: {} };
  for (const s of stores) dump.stores[s] = await idbAll(s);
  dump.stores.settings = dump.stores.settings.map(redactSetting);
  dump.stores.content = await Promise.all(
    dump.stores.content.map(async r => {
      const out = { id: r.id, raw: r.raw, norm: r.norm };
      if (includeBlobs && r.blob instanceof Blob) out.blobDataUrl = await blobToDataUrl(r.blob);
      return out;
    })
  );
  dump.stats = Object.fromEntries(
    ['documents', 'chunks', 'answers', 'tools'].map(s => [s, dump.stores[s].length])
  );
  return dump;
}

function validateBackup(obj) {
  if (!isPlainObject(obj)) return ['Not an object.'];
  const errs = [];
  if (obj.format !== 'ali-backup') errs.push('format is not "ali-backup"');
  if (!isPlainObject(obj.stores)) return [...errs, 'missing "stores"'];
  for (const name of ['documents', 'content', 'chunks', 'answers', 'tools']) {
    const rows = obj.stores[name];
    if (rows !== undefined && !(Array.isArray(rows) && rows.every(isPlainObject)))
      errs.push(name + ' is not an array of records');
  }
  return errs;
}

/* A backup file is untrusted input: every record is checked and rebuilt field by field. */
const SAFE_ID = /^[A-Za-z0-9_.:-]{1,200}$/;
const asText = (v, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
const asCount = v => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : 0);
const asRef = v => (typeof v === 'string' && SAFE_ID.test(v) ? v : null);
function requireId(v, what) {
  if (!asRef(v)) throw new Error('Invalid backup: unsafe or missing id in ' + what + '.');
  return v;
}

function cleanDocument(d) {
  return {
    id: requireId(d.id, 'documents'),
    title: asText(d.title, 300) || 'Untitled',
    sourceType: /^[a-z]{1,20}$/.test(d.sourceType) ? d.sourceType : 'text',
    sourceKey: asText(d.sourceKey),
    sourceUrl: safeHttpUrl(d.sourceUrl),
    filename: asText(d.filename),
    mime: asText(d.mime, 200),
    sizeBytes: asCount(d.sizeBytes),
    contentHash: asText(d.contentHash, 128),
    hashAlgo: asText(d.hashAlgo, 40),
    version: asCount(d.version) || 1,
    prevId: asRef(d.prevId),
    lang: /^[a-z]{1,10}$/.test(d.lang) ? d.lang : 'und',
    createdAt: asText(d.createdAt, 40),
    updatedAt: asText(d.updatedAt, 40),
    status: d.status === 'superseded' ? 'superseded' : 'indexed',
    supersededBy: asRef(d.supersededBy),
    chunkCount: asCount(d.chunkCount),
    charCount: asCount(d.charCount),
    wordCount: asCount(d.wordCount),
    meta: isPlainObject(d.meta) ? d.meta : {}
  };
}

function cleanTool(tl) {
  return {
    ...Object.fromEntries(
      ['version', 'origin', 'capability', 'input', 'output', 'description', 'knownLimitations', 'tests'].map(
        k => [k, asText(tl[k])]
      )
    ),
    id: requireId(tl.id, 'tools'),
    permissions: Array.isArray(tl.permissions) ? tl.permissions.map(p => asText(p, 80)) : [],
    limits: isPlainObject(tl.limits) ? tl.limits : {},
    health: 'unknown',
    lastChecked: null // health must be re-verified here
  };
}

/** Validate and convert the whole backup into write operations before touching data. */
async function planRestore(obj) {
  const rows = name => obj.stores[name] || [];
  const ops = [];
  const counts = { documents: 0, content: 0, chunks: 0, answers: 0, tools: 0 };
  const add = (store, value) => {
    ops.push({ store, type: 'put', value });
    counts[store]++;
  };

  const docs = new Map(rows('documents').map(d => [d.id, cleanDocument(d)]));
  const withContent = new Set();
  for (const c of rows('content')) {
    const doc = docs.get(c.id);
    if (!doc) continue;
    if (typeof c.raw !== 'string') throw new Error('Invalid backup: content without text.');
    const norm = normalizeText(c.raw);
    const { hex, algo } = await sha256Hex(norm);
    Object.assign(doc, { contentHash: hex, hashAlgo: algo });
    add('content', {
      id: doc.id,
      raw: c.raw,
      norm,
      blob: typeof c.blobDataUrl === 'string' ? dataUrlToBlob(c.blobDataUrl) : null
    });
    withContent.add(doc.id);
  }
  for (const doc of docs.values()) {
    if (!withContent.has(doc.id))
      throw new Error('Invalid backup: document "' + doc.title + '" has no content.');
    add('documents', doc);
  }
  for (const ch of rows('chunks')) {
    if (!docs.has(ch.docId)) continue;
    if (typeof ch.raw !== 'string') throw new Error('Invalid backup: chunk without text.');
    add('chunks', {
      id: requireId(ch.id, 'chunks'),
      docId: ch.docId,
      idx: asCount(ch.idx),
      raw: ch.raw,
      norm: normalizeText(ch.raw),
      start: asCount(ch.start),
      end: asCount(ch.end)
    });
  }
  for (const a of rows('answers')) add('answers', { ...a, id: requireId(a.id, 'answers') });
  const internal = new Set(INTERNAL_TOOLS.map(x => x.id));
  for (const tl of rows('tools')) if (!internal.has(tl.id)) add('tools', cleanTool(tl));
  return { ops, counts };
}

async function importBackup(obj, { replace = false } = {}) {
  const errs = validateBackup(obj);
  if (errs.length) throw new Error('Invalid backup: ' + errs.join('; '));
  const { ops, counts } = await planRestore(obj);
  const clears = replace
    ? ['documents', 'content', 'chunks', 'answers'].map(store => ({ store, type: 'clear' }))
    : [];
  // One transaction: a failed restore leaves the existing data exactly as it was.
  if (clears.length || ops.length) await atomic([...clears, ...ops]);
  await reloadDocs();
  invalidateIndex();
  await audit('backup.import', JSON.stringify(counts) + ' replace=' + replace);
  return counts;
}
