#!/usr/bin/env python3
import http.server
import json
import os
import re
import socket
import socketserver
import sys
import urllib.parse

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FILES_DIR = os.path.join(BASE_DIR, "Files")

os.makedirs(FILES_DIR, exist_ok=True)

ALLOWED_STATIC = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/qr.js": ("qr.js", "application/javascript; charset=utf-8"),
    "/scripts.js": ("scripts.js", "application/javascript; charset=utf-8"),
}


def get_local_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
    except Exception:
        ip = "127.0.0.1"
    finally:
        s.close()
    return ip

def safe_filename(name):
    name = os.path.basename(name).strip()
    name = re.sub(r'[\\/*?:"<>|]', "_", name)
    return name or "arquivo"

def unique_path(directory, filename):
    base, ext = os.path.splitext(filename)
    candidate = os.path.join(directory, filename)
    counter = 1
    while os.path.exists(candidate):
        candidate = os.path.join(directory, f"{base} ({counter}){ext}")
        counter += 1
    return candidate

def resolve_in_files(rel_name):
    target = os.path.realpath(os.path.join(FILES_DIR, rel_name))
    files_root = os.path.realpath(FILES_DIR)
    if not target.startswith(files_root + os.sep):
        return None
    return target

class FileSendHandler(http.server.BaseHTTPRequestHandler):
    def send_json(self, data, status=200):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        route = urllib.parse.urlparse(self.path).path

        if route in ALLOWED_STATIC:
            filename, content_type = ALLOWED_STATIC[route]
            filepath = os.path.join(BASE_DIR, filename)
            if not os.path.isfile(filepath):
                self.send_error(404, f"{filename} nao encontrado")
                return
            with open(filepath, "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if route == "/api/ip":
            ip = get_local_ip()
            self.send_json({"ip": ip, "port": PORT, "url": f"http://{ip}:{PORT}"})
            return

        if route == "/api/files":
            items = []
            for entry in sorted(os.listdir(FILES_DIR), key=str.lower):
                if entry.startswith("."):
                    continue
                full_path = os.path.join(FILES_DIR, entry)
                if os.path.isfile(full_path):
                    stat = os.stat(full_path)
                    items.append({
                        "name": entry,
                        "size": stat.st_size,
                        "mtime": stat.st_mtime,
                        "url": "/Files/" + urllib.parse.quote(entry)
                    })
            self.send_json({"files": items})
            return

        if route.startswith("/Files/"):
            rel_name = urllib.parse.unquote(route[len("/Files/"):])
            target = resolve_in_files(rel_name)
            if not target or not os.path.isfile(target):
                self.send_error(404, "Arquivo nao encontrado")
                return

            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{urllib.parse.quote(os.path.basename(target))}")
            self.send_header("Content-Length", str(os.path.getsize(target)))
            self.end_headers()
            with open(target, "rb") as f:
                while chunk := f.read(65536):
                    self.wfile.write(chunk)
            return

        self.send_error(404, "Rota nao encontrada")

    def do_POST(self):
        route = urllib.parse.urlparse(self.path).path
        if route != "/api/upload":
            self.send_error(404, "Rota nao encontrada")
            return

        raw_name = self.headers.get("X-Filename", "")
        filename = safe_filename(urllib.parse.unquote(raw_name))
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_json({"ok": False, "error": "Tamanho invalido"}, status=400)
            return

        dest_path = unique_path(FILES_DIR, filename)
        remaining = length
        try:
            with open(dest_path, "wb") as f:
                while remaining > 0:
                    chunk = self.rfile.read(min(65536, remaining))
                    if not chunk:
                        break
                    f.write(chunk)
                    remaining -= len(chunk)
        except Exception as exc:
            if os.path.exists(dest_path):
                os.remove(dest_path)
            self.send_json({"ok": False, "error": str(exc)}, status=500)
            return

        self.send_json({"ok": True, "filename": os.path.basename(dest_path)})

    def do_DELETE(self):
        route = urllib.parse.urlparse(self.path).path
        if not route.startswith("/api/files/"):
            self.send_error(404, "Rota nao encontrada")
            return

        rel_name = urllib.parse.unquote(route[len("/api/files/"):])
        target = resolve_in_files(rel_name)
        if not target or not os.path.isfile(target):
            self.send_json({"ok": False, "error": "Arquivo nao encontrado"}, status=404)
            return

        try:
            os.remove(target)
            self.send_json({"ok": True})
        except Exception as exc:
            self.send_json({"ok": False, "error": str(exc)}, status=500)

    def log_message(self, format, *args):
        print(f"[{self.address_string()}] {format % args}")

class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

if __name__ == "__main__":
    local_ip = get_local_ip()
    print("=" * 48)
    print("  FileSend iniciado!")
    print(f"  Local:  http://127.0.0.1:{PORT}")
    print(f"  Rede:   http://{local_ip}:{PORT}")
    print(f"  Pasta:  {FILES_DIR}")
    print("  Pressione Ctrl+C para encerrar")
    print("=" * 48)

    with ThreadingHTTPServer(("0.0.0.0", PORT), FileSendHandler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServidor encerrado.")
