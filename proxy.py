#!/usr/bin/env python3
"""Local send-proxy for Benchtop's HTTP tab.

The Benchtop page runs from file:// and its Content-Security-Policy allows network
calls only to this proxy on 127.0.0.1. The proxy makes the real request with the
Python standard library, so browser CORS rules do not apply.

Run:  python3 -u proxy.py [--port 8765] [--allow-origin https://example.github.io]
Stop: Ctrl+C

Safety:
- Listens on 127.0.0.1 only.
- Accepts calls only from Benchtop itself: a file:// page (Origin "null") or the
  hosted copy on GitHub Pages, and only with the X-Benchtop header, which forces a
  CORS preflight. Other websites cannot use it. Add more origins with --allow-origin.
- No retries: a proxy that silently resends a POST would change what the user asked for.
- Logs one line per request (method, URL without query, status, time). It never logs
  headers or bodies, so tokens stay out of the log.
"""
import argparse
import base64
import gzip
import json
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

VERSION = 1
MAX_BODY = 20 * 1024 * 1024  # response bytes kept; the rest is cut
ALLOWED_ORIGINS = {"null", "https://nayansrivastav.github.io"}  # file:// pages send Origin: null


def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None  # urllib then raises HTTPError with the 3xx, which we return as the response


def ssl_ctx(insecure):
    if insecure:
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        return ctx
    try:
        import certifi  # python.org builds on macOS often lack system certs
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def decode_body(raw, encoding):
    enc = (encoding or "").lower()
    try:
        if enc == "gzip":
            return gzip.decompress(raw), True
        if enc == "deflate":
            try:
                return zlib.decompress(raw), True
            except zlib.error:
                return zlib.decompress(raw, -zlib.MAX_WBITS), True
    except Exception:
        pass
    return raw, False


def send(spec):
    method = (spec.get("method") or "GET").upper()
    url = spec.get("url") or ""
    if urllib.parse.urlsplit(url).scheme not in ("http", "https"):
        raise ValueError("URL must start with http:// or https://")
    body = spec.get("body")
    data = body.encode("utf-8") if isinstance(body, str) and body != "" else None
    req = urllib.request.Request(url, data=data, method=method)
    for k, v in spec.get("headers") or []:
        req.add_header(k, v)
    handlers = [urllib.request.HTTPSHandler(context=ssl_ctx(bool(spec.get("insecure"))))]
    if not spec.get("follow", True):
        handlers.append(NoRedirect())
    opener = urllib.request.build_opener(*handlers)
    timeout = float(spec.get("timeout") or 60)

    t0 = time.perf_counter()
    try:
        resp = opener.open(req, timeout=timeout)
    except urllib.error.HTTPError as e:  # 4xx, 5xx and unfollowed 3xx are still responses
        resp = e
    raw = resp.read(MAX_BODY + 1)
    ms = round((time.perf_counter() - t0) * 1000)
    truncated = len(raw) > MAX_BODY
    raw = raw[:MAX_BODY]
    headers = list(resp.headers.items())
    shown, decoded = decode_body(raw, resp.headers.get("Content-Encoding"))
    return {
        "ok": True,
        "status": resp.status if hasattr(resp, "status") else resp.code,
        "reason": getattr(resp, "reason", "") or "",
        "headers": headers,
        "bodyB64": base64.b64encode(shown).decode("ascii"),
        "size": len(raw),
        "decoded": decoded,
        "truncated": truncated,
        "ms": ms,
        "url": resp.geturl() if hasattr(resp, "geturl") else url,
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "BenchtopProxy/%d" % VERSION

    def log_message(self, *a):
        pass  # we write our own one-line log

    def cors(self):
        origin = self.headers.get("Origin")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Benchtop")
            self.send_header("Access-Control-Max-Age", "600")
            # Chrome asks before a public https page (the GitHub Pages copy) may call a local address.
            if self.headers.get("Access-Control-Request-Private-Network") == "true":
                self.send_header("Access-Control-Allow-Private-Network", "true")

    def allowed(self):
        return self.headers.get("Origin") in ALLOWED_ORIGINS and self.headers.get("X-Benchtop") == "1"

    def reply(self, code, obj):
        out = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def do_OPTIONS(self):
        self.send_response(204 if self.headers.get("Origin") in ALLOWED_ORIGINS else 403)
        self.cors()
        self.end_headers()

    def do_GET(self):
        if self.path == "/health" and self.allowed():
            return self.reply(200, {"ok": True, "version": VERSION})
        self.reply(403, {"ok": False, "error": "forbidden"})

    def do_POST(self):
        if self.path != "/send" or not self.allowed():
            return self.reply(403, {"ok": False, "error": "forbidden"})
        try:
            n = int(self.headers.get("Content-Length") or 0)
            spec = json.loads(self.rfile.read(n) or b"{}")
        except Exception as e:
            return self.reply(400, {"ok": False, "error": "bad request: %s" % e})
        short = urllib.parse.urlsplit(spec.get("url") or "")._replace(query="", fragment="").geturl()
        method = (spec.get("method") or "GET").upper()
        try:
            res = send(spec)
            log("%s %s -> %s in %d ms (%d bytes)" % (method, short, res["status"], res["ms"], res["size"]))
            self.reply(200, res)
        except Exception as e:
            reason = getattr(e, "reason", None) or e
            log("%s %s -> FAILED: %s" % (method, short, reason))
            self.reply(200, {"ok": False, "error": str(reason)})


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--allow-origin", action="append", default=[], metavar="ORIGIN",
                    help="also accept calls from this page origin (repeatable)")
    args = ap.parse_args()
    ALLOWED_ORIGINS.update(o.rstrip("/") for o in args.allow_origin)
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    log("Benchtop proxy listening on http://127.0.0.1:%d (Ctrl+C to stop)" % args.port)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        log("DONE: stopped")
    except Exception as e:
        log("FAILED: %s" % e)
        sys.exit(1)


if __name__ == "__main__":
    main()
