// Runs inside <iframe sandbox="allow-scripts">: an opaque origin with no access to
// ALI's database, settings or API key. It receives PDF bytes and returns plain text.
const BASE = '__PDFJS_BASE__';
const MAX_PAGES = 400;

const reply = message => parent.postMessage(message, '*');

async function extract(buffer) {
  const [pdfjs, worker] = await Promise.all([
    import(BASE + 'pdf.min.mjs'),
    import(BASE + 'pdf.worker.min.mjs')
  ]);
  globalThis.pdfjsWorker = worker; // parse inside this frame; no separate Worker needed

  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false }).promise;
  const pagesExtracted = Math.min(pdf.numPages, MAX_PAGES);
  const pages = [];
  for (let n = 1; n <= pagesExtracted; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    pages.push(content.items.map(item => (item.str || '') + (item.hasEOL ? '\n' : ' ')).join(''));
  }
  return { pages, pageCount: pdf.numPages, pagesExtracted };
}

addEventListener('message', async event => {
  if (event.source !== parent || event.data?.type !== 'extract') return;
  try {
    reply({ type: 'result', ...(await extract(event.data.buffer)) });
  } catch (error) {
    reply({ type: 'error', message: String(error?.message || error) });
  }
});

reply({ type: 'ready' });
