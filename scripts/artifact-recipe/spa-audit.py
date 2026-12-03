"""Static artifact inspection only: no browser JS or remote requests."""
import hashlib
import http.server
import json
from pathlib import Path
import re
import sys
import threading
import urllib.request

directory, config_file, report_file = map(lambda p: Path(p).resolve(), sys.argv[1:])
public = json.loads(config_file.read_text())
files = {str(p.relative_to(directory)): p for p in sorted(directory.rglob('*')) if p.is_file()}
text = {n: p.read_text() for n, p in files.items() if p.suffix in ['.js', '.css', '.html', '.svg', '.json', '.txt']}
js = '\n'.join(v for n, v in text.items() if n.endswith('.js'))
for key in [public['VITE_API_URL'], public['VITE_FIREBASE_AUTH_DOMAIN'], public['VITE_FIREBASE_STORAGE_BUCKET'],
            'fin2_', 'processPurchase', 'processBulkPurchase', 'createDiamondOrder',
            'getPurchaseCredentials', 'getStockAvailability', 'getPublicAccount']:
    assert key in js, key
assert not any(n.endswith('.map') for n in files)
patterns = {
    'private-key': r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',
    'service-account': r'"type"\s*:\s*"service_account"',
    'telegram-token': r'\b\d{8,12}:[A-Za-z0-9_-]{30,}\b',
    'github-token': r'\b(?:ghp_|github_pat_)[A-Za-z0-9_]{30,}',
    'aws-key': r'\bAKIA[A-Z0-9]{16}\b',
    'machine-path': r'/(?:Users|home|private/var/folders)/',
    'source-map': r'[/#] sourceMappingURL=',
    'credential-url': r'https?://[^\s"<>/@:]+:[^\s"<>/@]+@',
}
findings = [{'path': n, 'pattern': k} for n, value in text.items() for k, pattern in patterns.items() if re.search(pattern, value)]
assert not findings, findings
references = []
for name, value in text.items():
    if name.endswith('.html'):
        urls = re.findall(r'(?:src|href)="([^"]+)"', value)
    elif name.endswith('.js'):
        urls = re.findall(r'["\'](\./[^"\']+\.(?:js|css))["\']', value)
    elif name.endswith('.css'):
        urls = re.findall(r'url\(["\']?([^"\')]+)', value)
    else:
        continue
    for url in urls:
        if url.startswith(('https:', 'http:', 'data:', '#')):
            continue
        target = (directory / url.lstrip('/')) if url.startswith('/') else (directory / name).parent / url
        target = target.resolve()
        assert directory in target.parents and target.is_file(), (name, url)
        references.append({'from': name, 'to': str(target.relative_to(directory))})

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path = directory / self.path.lstrip('/')
        if not path.is_file():
            path = directory / 'index.html'
        self.send_response(200)
        self.end_headers()
        self.wfile.write(path.read_bytes())

    def log_message(self, *args):
        pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
checks = []
try:
    for url in ['/', '/cuenta/local-synthetic-capability', '/admin/clientes', *['/' + n for n in files if n.startswith('assets/')]]:
        with opener.open(f'http://127.0.0.1:{server.server_port}{url}', timeout=10) as response:
            data = response.read()
            assert response.status == 200
            assert data == files.get(url.lstrip('/'), files['index.html']).read_bytes()
            checks.append({'url': url, 'status': response.status, 'sha256': hashlib.sha256(data).hexdigest()})
finally:
    server.shutdown()
    server.server_close()
report = {'fileCount': len(files), 'sourceMaps': 0, 'secretPatternFindings': findings,
          'files': {n: hashlib.sha256(p.read_bytes()).hexdigest() for n, p in files.items()},
          'references': references, 'staticChecks': checks, 'browserExecuted': False, 'remoteRequests': False}
report_file.write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps({'files': len(files), 'references': len(references), 'staticChecks': len(checks), 'findings': findings}))
