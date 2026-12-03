#!/usr/bin/env python3
"""Local preview server with an edit mode for the Cascabel site.

Run from anywhere:
    python3 ~/Documents/GitHub/my-blog/_editor/edit_server.py
then open http://localhost:8000

It serves the site exactly like `python3 -m http.server`, but adds an
"Edit" toolbar to every page it sends to your browser. Saving writes the
changed text back into that page's .html file (only the part inside <main>).

The toolbar is added on the fly, so the .html files themselves never contain
any editing code. GitHub Pages ignores folders starting with "_", so this
folder is never published to cascabel.ca. The server only listens on this
computer (127.0.0.1), so nobody else can reach it.
"""
import http.server
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EDITOR_JS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "editor.js")
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
TAG = '<script src="/__editor.js"></script>'


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _html_file(self, url_path):
        """Map a URL path to an .html file inside the site, or None."""
        fs = self.translate_path(url_path.split("?")[0].split("#")[0])
        if os.path.isdir(fs):
            fs = os.path.join(fs, "index.html")
        fs = os.path.realpath(fs)
        if not fs.startswith(ROOT + os.sep) or not fs.endswith(".html") or not os.path.isfile(fs):
            return None
        if os.sep + "_editor" + os.sep in fs:
            return None
        return fs

    def _send(self, code, body, ctype):
        data = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/__editor.js":
            with open(EDITOR_JS, encoding="utf-8") as f:
                return self._send(200, f.read(), "application/javascript; charset=utf-8")
        if os.path.isdir(self.translate_path(path)) and not path.endswith("/"):
            return super().do_GET()  # let it redirect to the trailing-slash URL
        fs = self._html_file(path)
        if fs is None:
            return super().do_GET()
        with open(fs, encoding="utf-8") as f:
            html = f.read()
        i = html.lower().rfind("</body>")
        html = html[:i] + TAG + "\n" + html[i:] if i != -1 else html + TAG
        self._send(200, html, "text/html; charset=utf-8")

    def do_POST(self):
        if self.path != "/__save":
            return self._send(404, "not found", "text/plain")
        try:
            data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            fs = self._html_file(data["page"])
            if fs is None:
                raise ValueError("That page isn't a file in the site.")
            with open(fs, encoding="utf-8") as f:
                src = f.read()
            if len(re.findall(r"<main[\s>]", src)) != 1:
                raise ValueError("Page needs exactly one <main> section to save into.")
            m = re.search(r"(<main[^>]*>)(.*)(</main>)", src, re.S)
            new = src[: m.start(2)] + data["main"] + src[m.end(2):]
            with open(fs, "w", encoding="utf-8") as f:
                f.write(new)
            rel = os.path.relpath(fs, ROOT)
            print(f"saved {rel}", flush=True)
            self._send(200, json.dumps({"ok": True, "file": rel}), "application/json")
        except Exception as e:
            self._send(400, json.dumps({"ok": False, "error": str(e)}), "application/json")


if __name__ == "__main__":
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Cascabel preview with edit mode: http://localhost:{PORT}  (Ctrl+C to stop)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
