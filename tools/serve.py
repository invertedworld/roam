"""Serves the game to other machines on the local network over HTTPS, which browsers require before a page may copy
pictures to the clipboard.
     python3 tools/serve.py <address> [port]
The certificate is made on the first run and kept, with its key, in ~/.config/albion, outside the folder that is served."""
import functools, http.server, os, ssl, subprocess, sys
address, port = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 8443
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
keep = os.path.expanduser('~/.config/albion'); os.makedirs(keep, mode=0o700, exist_ok=True)
cert, key = (os.path.join(keep, f'{address}.{e}') for e in ('crt', 'key'))
if not (os.path.exists(cert) and os.path.exists(key)):
    os.umask(0o077)
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '800', '-subj', '/CN=Albion', '-addext', f'subjectAltName=IP:{address}', '-keyout', key, '-out', cert], check=True, capture_output=True)
class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self): self.send_header('Cache-Control', 'no-cache'); super().end_headers()
    def send_head(self):
        if any(p.startswith('.') for p in self.path.split('?')[0].split('/') if p): return self.send_error(404)
        return super().send_head()
    def log_message(self, *a): pass
class Server(http.server.ThreadingHTTPServer):
    def finish_request(self, request, client):            # the handshake is made in the request's own thread, so that a slow one delays no one
        context_socket = context.wrap_socket(request, server_side=True); super().finish_request(context_socket, client)
        try: context_socket.unwrap()
        except OSError: pass
    def handle_error(self, request, client): pass
context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); context.load_cert_chain(cert, key)
Server((address, port), functools.partial(Handler, directory=root)).serve_forever()
