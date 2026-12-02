# ALI 1.1.0

Author: Alireza Yazdi · Alireza_Yazdi@nononick.ir

`dist/ali.html` is the whole app: open it in a browser. Edit `src/`, never `dist/`.

    python build.py            # rebuild dist/ali.html (standard library only)
    cp dist/ali.html index.html   # keep the root copy (for web hosting) in step
    python tests/test_ali.py   # browser tests (Python Playwright + Chromium)

## Layout
- `src/js/00…18` logic, `19…28` router and views, `29` startup (joined in filename order)
- `src/pdf-sandbox.mjs` PDF parser that runs in an isolated iframe
- `src/styles.css`, `src/index.template.html`
- `build.py` also writes the Content-Security-Policy and refuses a literal closing script tag in JS

## Fixed
**App did not start**
- Test strings containing a closing script tag cut the script in half.
- A missing `};` after the Answers view was a syntax error.

**Wrong results**
- ZWNJ became a space (`می‌رود` -> `می رود`); Persian/Arabic digits and some stopwords did not match.
- Superseded versions were searched and cited; deleting the newest version hid all older ones.
- "does" / "does not" sentences were merged as duplicates; identical numbers could be flagged as conflicting;
  `اخیر` was read as the negation `خیر`.
- HTML paragraphs were glued together; canonical links and "referenced by" scores were never detected.
- PDF import requested a file that does not exist in pdf.js 4.0.379.
- Highlighting words such as `amp` broke the page markup; date filters used UTC instead of local days.
- URL imports through a proxy recorded the proxy as the source.

**Data safety and security**
- A crafted backup could run script. A failed "replace" restore lost data. Writes could half-commit.
- Backups contained the API key. "Clear all data" kept it.

**Interface**
- Library filter lost focus; links between documents did not navigate; a slow view could overwrite a newer one.

## Isolation
- PDF parsing: sandboxed iframe, opaque origin, no access to the database or key; pdf.js 4.10.38.
- Content-Security-Policy: only the two built scripts (by hash) and the pinned pdf.js folder may run.
- Backups are validated, rebuilt field by field and restored in one transaction.
- API key and proxy traffic require https (http only for localhost).

## Behaviour changes
- Existing data is re-normalized automatically on first start. Originals are not modified.
- Source score model is now 1.1.0, so scores can differ from before.
- Changing the proxy or model provider asks for the passcode, if one is set.

## Still true (not fixed)
- A file with the same name as an earlier one counts as its new version, even if unrelated;
  the older one is then left out of search.
- The passcode only gates actions in the interface; stored data and the API key are not encrypted.
- Browser code cannot stop a public hostname that resolves to a private address.
- PDF import needs network access; no OCR; no semantic search.
- Tested in Chromium only, with pdf.js served from the npm package in place of the CDN.
