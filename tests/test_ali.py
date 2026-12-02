"""Browser tests for dist/ali.html.  Run:  python tests/test_ali.py

Needs Python Playwright with Chromium. Each run uses a throwaway browser profile.
The PDF test also needs an unpacked pdfjs-dist 4.10.38: set PDFJS_DIR=/path/to/package
(the test serves it in place of the CDN); without it that test is skipped.
"""
import asyncio
import json
import os
import pathlib
import sys

from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = (ROOT / "dist" / "ali.html").read_text(encoding="utf-8")
URL = "http://localhost:8123/ali.html"
PDFJS_DIR = os.environ.get("PDFJS_DIR")
OLD_APP = os.environ.get("OLD_APP")  # optional: earlier build, to test data migration

CHECKS = r"""async () => {
  const out = {};
  const check = (name, ok, info) => { out[name] = ok ? true : (info ?? false); };
  const reset = () => wipeAllData();
  const add = (text, filename) => ingestRecord({ text, sourceType: 'text', meta: { filename, chan: {} } });

  const st = await runSelfTests();
  check('in-app self-tests ' + st.passed + '/' + st.total, st.failed === 0, st.results.filter(r => !r.pass));

  await reset();
  await add('The reactor temperature limit is 300 degrees in this design.', 'a.txt');
  await add('The reactor temperature limit is 900 degrees in this design.', 'a.txt');
  let a = await askQuestion('reactor temperature limit');
  check('old versions are not cited', a.citations.length === 1 && a.contradictions.length === 0, a.citations);
  await deleteDoc([...DOCS.values()].find(d => d.version === 2).id);
  check('deleting newest version restores previous', [...DOCS.values()].map(d => d.status).join() === 'indexed');

  await reset();
  await add('The vaccine does cause the illness in healthy adults.', 'p.txt');
  await add('The vaccine does not cause the illness in healthy adults.', 'n.txt');
  a = await askQuestion('vaccine illness adults');
  check('negated pair is kept and flagged', a.citations.length === 2 && a.contradictions.length === 1, a);

  await reset();
  const twice = await Promise.all([add('identical content for the race test', 'r.txt'), add('identical content for the race test', 'r.txt')]);
  check('concurrent imports deduplicated', twice.map(r => r.status).join() === 'imported,duplicate', twice);

  await setSetting('llm', { enabled: false, endpoint: '', apiKey: 'SECRET-KEY-123' });
  check('API key not in backup', !JSON.stringify(await exportBackup()).includes('SECRET-KEY-123'));

  const snapshot = async () => JSON.stringify([await idbAll('documents'), await idbCount('chunks')]);
  const before = await snapshot();
  for (const bad of [[{ id: 'ok' }, { id: { x: 1 } }], [{ id: 'no-content' }]]) {
    try { await importBackup({ format: 'ali-backup', stores: { documents: bad } }, { replace: true }); } catch (_) {}
  }
  check('failed restore keeps existing data', (await snapshot()) === before);
  try { await atomic([{ store: 'settings', type: 'put', value: { k: 'partial', v: 1 } }, { store: 'settings', type: 'put', value: {} }]); } catch (_) {}
  await sleep(100);
  check('atomic write has no partial commit', !(await idbGet('settings', 'partial')));

  window.__pwned = 0;
  try {
    await importBackup({ format: 'ali-backup', stores: { documents: [{ id: "x',y:(window.__pwned=1)})//" }], content: [] } });
  } catch (_) {}
  await importBackup({ format: 'ali-backup', stores: {
    documents: [{ id: 'evil', title: '<img src=x onerror="window.__pwned=2">', version: '<img src=x onerror="window.__pwned=3">', sourceUrl: 'javascript:window.__pwned=4', createdAt: nowISO() }],
    content: [{ id: 'evil', raw: 'hostile record' }] } });
  for (const [v, p] of [['library', {}], ['dashboard', {}], ['doc', { id: 'evil' }]]) { go(v, p); await sleep(300); }
  check('hostile backup cannot run script', window.__pwned === 0 && !document.querySelector('a[href^="javascript"]'), window.__pwned);

  await reset();
  await setSetting('storeOriginalBlob', true);
  await ingestRecord({ text: 'blob round trip text', sourceType: 'text', meta: { filename: 'o.txt' } }, { originalBlob: new Blob(['ORIGINAL'], { type: 'text/plain' }) });
  const dump = JSON.parse(JSON.stringify(await exportBackup({ includeBlobs: true })));
  await reset();
  const counts = await importBackup(dump, { replace: true });
  const restored = (await idbAll('content'))[0];
  check('backup round trip incl. original file', counts.documents === 1 && (await restored.blob.text()) === 'ORIGINAL', counts);

  await add('second document about quantum keys and photons', 'q.txt');
  go('library'); await sleep(300);
  const filter = $('#libFilter'); filter.focus(); filter.value = 'q.t'; filter.dispatchEvent(new Event('input')); await sleep(100);
  check('library filter keeps focus', document.activeElement === filter && $$('#libList tbody tr').length === 1);
  const ids = [...DOCS.keys()];
  go('doc', { id: ids[0] }); await sleep(300); location.hash = '#/doc/' + ids[1]; await sleep(400);
  check('document-to-document links navigate', CURRENT_PARAMS.id === ids[1]);
  $('[data-go="answer"]').click(); await sleep(300);
  check('"ask about this" preselects the document', $('#aDoc').value === ids[1]);
  go('scoring'); go('settings'); await sleep(800);
  check('slow view cannot overwrite newer one', !!$('#saveIngest'));
  location.hash = '#/toString'; await sleep(200);
  check('unknown route ignored', !!$('#saveIngest'));

  const broken = [];
  for (const lang of ['en', 'fa']) {
    LANG = lang; applyLang();
    for (const v of Object.keys(VIEWS).filter(v => v !== 'doc')) {
      go(v); await sleep(250);
      if ($('#view pre.out') && $('#view h3')?.style.color) broken.push(lang + ':' + v);
    }
  }
  check('every view renders in EN and FA', broken.length === 0, broken);

  go('search'); await sleep(300); $('#q').value = 'quantum'; $('#searchBtn').click(); await sleep(300);
  check('search UI returns highlighted hit', !!$('#results mark'));
  go('dashboard'); await sleep(300); $('#view [data-go="import"]').click(); await sleep(300);
  check('delegated buttons work under CSP', !!$('#pasteBtn'));
  $('#pasteText').value = 'pasted through the real button'; $('#pasteBtn').click(); await sleep(500);
  check('paste import works', $('#importLog').textContent.includes('imported'));
  await setSetting('llm', { apiKey: 'k' }); await wipeAllData();
  check('clear all data removes the API key', !S.llm.apiKey && (await idbCount('documents')) === 0);

  check('README-style file name accepted', (await extractFile(new File(['hello'], 'README'))).sourceType === 'text');
  return out;
}"""


async def serve(context, html):
    async def app(route):
        await route.fulfill(body=html, content_type="text/html; charset=utf-8")
    await context.route("http://localhost:8123/**", app)


async def main():
    results = {}
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(timezone_id="Asia/Tehran")
        await serve(context, APP)
        if PDFJS_DIR:
            async def cdn(route):
                name = route.request.url.rsplit("/", 1)[1]
                body = (pathlib.Path(PDFJS_DIR) / "legacy" / "build" / name).read_bytes()
                await route.fulfill(body=body, content_type="text/javascript",
                                    headers={"Access-Control-Allow-Origin": "*"})
            await context.route("https://cdn.jsdelivr.net/**", cdn)

        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await page.goto(URL)
        await page.wait_for_selector("#nav button")
        results.update(await page.evaluate(CHECKS))

        if PDFJS_DIR:
            maker = await browser.new_page()
            await maker.set_content("<h1>Sandboxed PDF</h1><p>The quantum reactor report.</p>")
            pdf = await maker.pdf()
            await page.evaluate("go('import')")
            await page.wait_for_selector("#fileInput", state="attached")
            await page.set_input_files("#fileInput", files=[{"name": "t.pdf", "mimeType": "application/pdf", "buffer": pdf}])
            try:
                await page.wait_for_function("() => [...DOCS.values()].some(d => d.sourceType === 'pdf')", timeout=20000)
                text = await page.evaluate("idbAll('content').then(r => r.map(x => x.raw).join(' '))")
                results["PDF extracted inside sandbox"] = "quantum reactor" in text or text
            except Exception:
                results["PDF extracted inside sandbox"] = await page.inner_text("#importLog")
            results["sandbox frame removed"] = await page.evaluate("!document.querySelector('iframe')")
        else:
            print("SKIP PDF test (PDFJS_DIR not set)")

        blocked = await page.evaluate("""async () => {
          const s = document.createElement('script'); s.textContent = 'window.__inline = 1'; document.body.appendChild(s);
          return !window.__inline; }""")
        results["CSP blocks injected scripts"] = blocked
        expected = "Content Security Policy"
        unexpected = [e for e in errors if not (expected in e and "inline script" in e)]
        results["no unexpected console errors"] = not unexpected or unexpected

        local = await browser.new_page()
        await local.goto((ROOT / "dist" / "ali.html").as_uri())
        try:
            await local.wait_for_selector("#nav button", timeout=5000)
            await local.wait_for_function("() => document.querySelector('#buildinfo').textContent.startsWith('v1.1.0')", timeout=5000)
            results["starts from file://"] = True
        except Exception as e:
            results["starts from file://"] = str(e)

        if OLD_APP:
            old = await browser.new_context()
            await serve(old, pathlib.Path(OLD_APP).read_text(encoding="utf-8"))
            first = await old.new_page()
            await first.goto(URL)
            await first.wait_for_selector("#nav button")
            await first.evaluate("ingestRecord({text: 'می\\u200Cرود شماره ۱۲۳ در گزارش آزمایشی راکتور تهران ثبت شده است', meta: {filename: 'm.txt'}, sourceType: 'text'})")
            await first.close()
            await old.unroute("http://localhost:8123/**")
            await serve(old, APP)
            second = await old.new_page()
            await second.goto(URL)
            await second.wait_for_function("() => document.querySelector('#buildinfo').textContent.startsWith('v1.1.0')")
            found = await second.evaluate("askQuestion('میرود 123').then(a => a.citations.length)")
            results["data from the old version is migrated"] = found == 1 or found

        await browser.close()

    failed = {k: v for k, v in results.items() if v is not True}
    for name, value in results.items():
        print("PASS" if value is True else "FAIL", name, "" if value is True else json.dumps(value, ensure_ascii=False)[:600])
    print(f"\n{len(results) - len(failed)}/{len(results)} passed")
    sys.exit(1 if failed else 0)


asyncio.run(main())
