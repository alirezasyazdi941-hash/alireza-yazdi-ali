"""Build dist/ali.html (one self-contained file) from the sources in src/.

Standard library only. Run:  python build.py
"""
import base64
import hashlib
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "dist" / "ali.html"

# The only third-party code ALI can load, and only inside the PDF sandbox.
PDFJS_BASE = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/"


def read(path):
    return path.read_text(encoding="utf-8").replace("\r\n", "\n")


def csp_hash(script):
    digest = hashlib.sha256(script.encode("utf-8")).digest()
    return "'sha256-%s'" % base64.b64encode(digest).decode("ascii")


def reject_script_breakers(name, source):
    """A literal closing script tag inside JS silently cuts the whole app in half."""
    if re.search(r"</script|<!--", source, re.IGNORECASE):
        raise SystemExit(f"{name}: contains '</script' or '<!--'. Write it as '<\\/script' or '<\\!--'.")


def build_pdf_sandbox():
    script = read(SRC / "pdf-sandbox.mjs").replace("__PDFJS_BASE__", PDFJS_BASE)
    reject_script_breakers("pdf-sandbox.mjs", script)
    policy = (
        "default-src 'none'; "
        f"script-src {csp_hash(script)} {PDFJS_BASE}; "
        "connect-src 'none'"
    )
    page = (
        '<!doctype html><meta charset="utf-8">'
        f'<meta http-equiv="Content-Security-Policy" content="{policy}">'
        f'<script type="module">{script}</script>'
    )
    return script, page


def main():
    sandbox_script, sandbox_page = build_pdf_sandbox()

    modules = []
    for path in sorted((SRC / "js").glob("*.js")):
        source = read(path)
        reject_script_breakers(path.name, source)
        modules.append(source)

    # JSON-encode the sandbox page; "<\/" keeps it from closing the outer script.
    sandbox_literal = json.dumps(sandbox_page).replace("</", "<\\/")
    app_script = "\n" + "\n".join(modules).replace("__PDF_SANDBOX_HTML__", sandbox_literal)

    # No 'unsafe-inline' for scripts: only these two exact scripts may run.
    # The sandbox hash is listed too because a srcdoc iframe inherits this policy.
    policy = "; ".join([
        "default-src 'none'",
        f"script-src {csp_hash(app_script)} {csp_hash(sandbox_script)} {PDFJS_BASE}",
        "style-src 'unsafe-inline'",
        "img-src data: blob:",
        "connect-src http: https:",
        "manifest-src blob:",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
    ])

    html = (
        read(SRC / "index.template.html")
        .replace("__CSP__", policy)
        .replace("__STYLES__", read(SRC / "styles.css"))
        .replace("__SCRIPT__", app_script)
    )
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(html, encoding="utf-8", newline="\n")
    print(f"built {OUT.relative_to(ROOT)} ({len(html.encode('utf-8')):,} bytes, {len(modules)} modules)")


if __name__ == "__main__":
    main()
