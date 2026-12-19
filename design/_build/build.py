"""Build design/keyflow-mockup.html from design/_build/.

    python design/_build/build.py

Order:
  CSS  = base.css + screens/*.css (sorted by file name)
  JS   = kit.js
  SCREENS = screens/*.js (sorted), each wrapped in its own IIFE + try/catch so one
            broken screen can't take the others down.
Inter (variable woff2) is base64-inlined wherever the sources say url("__INTER__").
The result has no external requests.
"""
from __future__ import annotations

import base64
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / "keyflow-mockup.html"
INTER = pathlib.Path(r"C:\Users\User\.claude\skills\reference-to-design-system\styles\sprout-sunny\vendor\inter\InterVariable.woff2")


def read(p: pathlib.Path) -> str:
    return p.read_text(encoding="utf-8")


def main() -> int:
    shell = read(HERE / "shell.html")
    for marker in ("/*__CSS__*/", "/*__JS__*/", "/*__SCREENS__*/"):
        if shell.count(marker) != 1:
            print(f"error: shell.html must contain {marker} exactly once", file=sys.stderr)
            return 1

    screens = HERE / "screens"
    css_files = sorted(screens.glob("*.css"))
    js_files = sorted(screens.glob("*.js"))

    css = [f"/* ==== base.css ==== */\n{read(HERE / 'base.css')}"]
    css += [f"/* ==== screens/{p.name} ==== */\n{read(p)}" for p in css_files]

    js_parts = []
    import shutil, subprocess
    node = shutil.which("node")
    for p in js_files:
        if node:  # syntax-check each screen so one broken file is reported, not silently skipped
            r = subprocess.run([node, "--check", str(p)], capture_output=True, text=True)
            if r.returncode != 0:
                print(f"error: screens/{p.name} has a syntax error:\n{r.stderr.strip()[:400]}", file=sys.stderr)
                return 1
        body = read(p)
        js_parts.append(
            f"/* ==== screens/{p.name} ==== */\n"
            f";(function () {{\ntry {{\n{body}\n}} catch (e) {{ console.error('[KF] screens/{p.name} failed to load', e); }}\n}})();\n"
        )

    html = shell
    html = html.replace("/*__CSS__*/", "\n".join(css))
    html = html.replace("/*__JS__*/", read(HERE / "kit.js"))
    html = html.replace("/*__SCREENS__*/", "\n".join(js_parts))

    if "__INTER__" in html:
        if not INTER.exists():
            print(f"error: font not found: {INTER}", file=sys.stderr)
            return 1
        b64 = base64.b64encode(INTER.read_bytes()).decode("ascii")
        html = html.replace("__INTER__", "data:font/woff2;base64," + b64)

    # Guard: the file must be self-contained.
    ext = re.findall(r'(?:src|href)\s*=\s*["\']https?://', html)
    ext += re.findall(r'url\(\s*["\']?https?://', html)
    ext += re.findall(r'@import\s+(?:url\()?["\']?https?://', html)
    if ext:
        print(f"warning: {len(ext)} external reference(s) found: {ext[:3]}", file=sys.stderr)

    OUT.write_text(html, encoding="utf-8")
    size = OUT.stat().st_size
    print(f"wrote {OUT}")
    print(f"size: {size:,} bytes ({size / 1024 / 1024:.2f} MB) | css files: {1 + len(css_files)} | screen scripts: {len(js_files)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
