"""Build local API/SPA candidates from a Git object; never deploy or write Git."""
import argparse
import gzip
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tarfile
import time

RECIPE = Path(__file__).resolve().parent
RECIPE_FILES = {
    'README.md', 'build.py', 'package.json', 'package-lock.json',
    'public-build-config.json', 'trace.mjs', 'smoke.cjs', 'spa-audit.py',
}
PUBLIC_KEYS = {
    'VITE_API_URL', 'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_STORAGE_BUCKET',
    'VITE_FIREBASE_MESSAGING_SENDER_ID', 'VITE_FIREBASE_APP_ID',
    'VITE_FIREBASE_MEASUREMENT_ID',
}

def sha(data):
    return hashlib.sha256(data).hexdigest()

def digest(path):
    return sha(path.read_bytes())

def write(path, value):
    path.write_text(json.dumps(value, indent=2) + '\n')

def archive(items, epoch):
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode='w', format=tarfile.PAX_FORMAT) as target:
        for name, path in sorted(items):
            data = path.read_bytes()
            info = tarfile.TarInfo(name)
            info.size = len(data)
            info.mtime = epoch
            info.mode = 0o644
            info.uid = info.gid = 0
            info.uname = info.gname = ''
            target.addfile(info, io.BytesIO(data))
    return gzip.compress(raw.getvalue(), compresslevel=9, mtime=0)

def main():
    if not __debug__:
        raise RuntimeError('Python optimization disables integrity assertions; run without -O')
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo', type=Path, required=True)
    parser.add_argument('--source-sha', required=True)
    parser.add_argument('--work', type=Path, required=True, help='New directory outside repository')
    parser.add_argument('--node', type=Path, required=True, help='Approved Node22 executable')
    parser.add_argument('--npm-cli', type=Path, required=True, help='Approved npm-cli.js (run with Node22)')
    parser.add_argument('--products', choices=['api', 'spa', 'api,spa'], default='api,spa')
    args = parser.parse_args()
    repo, work = args.repo.resolve(strict=True), args.work.resolve()
    node, npm_cli = args.node.resolve(strict=True), args.npm_cli.resolve(strict=True)
    if work == repo or repo in work.parents or work.exists():
        parser.error('--work must be a NEW directory outside the repository')
    if not work.parent.is_dir():
        parser.error('--work parent must already exist')
    if not re.fullmatch('[0-9a-f]{40}', args.source_sha):
        parser.error('Use a full immutable source SHA')

    def git(*argv):
        return subprocess.check_output(['git', *argv], cwd=repo)

    assert git('rev-parse', args.source_sha + '^{commit}').decode().strip() == args.source_sha
    epoch = int(git('show', '-s', '--format=%ct', args.source_sha))
    source_archive = git('archive', '--format=tar', args.source_sha)
    work.mkdir(mode=0o700)
    for name in ['source', 'recipe', 'evidence', 'artifacts', 'home', 'tmp']:
        (work / name).mkdir()
    source, tools, evidence = work / 'source', work / 'recipe', work / 'evidence'
    # Do not inherit HOME, npmrc, tokens, proxies, NODE_OPTIONS, NODE_PATH or VITE_*.
    env = {
        'PATH': str(node.parent) + os.pathsep + os.defpath,
        'HOME': str(work / 'home'), 'TMPDIR': str(work / 'tmp'),
        'LANG': 'C.UTF-8', 'CI': 'true', 'npm_config_update_notifier': 'false',
        'npm_config_userconfig': str(work / 'home/user-npmrc'),
        'npm_config_globalconfig': str(work / 'home/global-npmrc'),
        'npm_config_cache': str(work / 'home/npm-cache'),
    }

    def run(name, command, cwd=source, extra=None):
        started = time.monotonic()
        with (evidence / (name + '.log')).open('wb') as log:
            result = subprocess.run([str(x) for x in command], cwd=cwd, env={**env, **(extra or {})},
                                    stdout=log, stderr=subprocess.STDOUT)
        row = {'name': name, 'argv': [str(x) for x in command], 'exit': result.returncode,
               'cwd': str(cwd), 'seconds': round(time.monotonic() - started, 2)}
        with (evidence / 'commands.jsonl').open('a') as log:
            log.write(json.dumps(row) + '\n')
        print(json.dumps(row), flush=True)
        if result.returncode:
            raise RuntimeError(f'{name} failed; see {evidence / (name + ".log")}')

    run('runtime', [node, '-p', 'JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,versions:process.versions})'])
    runtime = json.loads((evidence / 'runtime.log').read_text())
    assert runtime['node'].startswith('v22.'), 'Node22 required; platform flags cannot change runtime'
    run('npm-version', [node, npm_cli, '--version'])
    with tarfile.open(fileobj=io.BytesIO(source_archive)) as snapshot:
        members = [m for m in snapshot.getmembers() if not m.name.startswith('.firebase/')]
        for member in members:
            parts = PurePosixPath(member.name).parts
            assert not member.name.startswith('/') and '..' not in parts
            assert member.isdir() or member.isfile(), 'Symlinks/special files require review'
            assert not any(p == '.npmrc' or p == '.env' or p.startswith('.env.') and p != '.env.example' for p in parts)
        snapshot.extractall(source, members=members, filter='data')
    originals = {m.name: digest(source / m.name) for m in members if m.isfile()}
    actual_files = {p.name for p in RECIPE.iterdir() if p.is_file() or p.is_symlink()}
    assert actual_files == RECIPE_FILES, 'Unexpected/missing recipe file; refuse to archive unreviewed inputs'
    assert all(not (RECIPE / name).is_symlink() for name in RECIPE_FILES)
    recipe_files = {name: digest(RECIPE / name) for name in sorted(RECIPE_FILES)}
    recipe_sha = sha(json.dumps(sorted(recipe_files.items()), separators=(',', ':')).encode())
    for name in recipe_files:
        shutil.copyfile(RECIPE / name, tools / name)
    write(evidence / 'recipe-manifest.json', {
        'recipeSHA256': recipe_sha, 'recipeGitCommit': None, 'versioned': False,
        'algorithm': 'SHA256 compact JSON sorted array [relativePath,fileSHA256]; UTF-8', 'files': recipe_files,
    })
    write(evidence / 'source-manifest.json', {
        'sourceSHA': args.source_sha, 'tree': git('rev-parse', args.source_sha + '^{tree}').decode().strip(),
        'gitArchiveSHA256': sha(source_archive), 'omitted': ['.firebase/'], 'files': originals,
    })
    locks = {name: h for name, h in originals.items() if name.endswith(('package.json', 'package-lock.json'))}
    locks['recipe/package-lock.json'] = digest(tools / 'package-lock.json')
    npm = [node, npm_cli]
    ci = ['ci', '--ignore-scripts', '--no-audit', '--no-fund']
    run('source-ci', npm + ci)
    artifacts = {}

    def pack(name, directory, prefix=''):
        files = [(prefix + str(p.relative_to(directory)), p) for p in directory.rglob('*') if p.is_file()]
        data = archive(files, epoch)
        (work / 'artifacts' / name).write_bytes(data)
        artifacts[name] = {'sha256': sha(data), 'bytes': len(data), 'files': len(files)}
        # Verify serialized paths and every file, not just the pre-archive tree.
        with tarfile.open(fileobj=io.BytesIO(data)) as target:
            expected = {n: digest(p) for n, p in files}
            assert {m.name: sha(target.extractfile(m).read()) for m in target.getmembers()} == expected

    if 'api' in args.products:
        run('tooling-ci', npm + ci, tools)
        assert digest(tools / 'package-lock.json') == locks['recipe/package-lock.json']
        # Only root install: nested API/functions locks are validation-only.
        assert not (source / 'api/node_modules').exists() and not (source / 'functions/node_modules').exists()
        run('trace', [node, tools / 'trace.mjs', source, evidence])
        trace = json.loads((evidence / 'trace.json').read_text())
        output = work / 'api-build-output'
        function = output / 'functions/api.func'
        function.mkdir(parents=True)
        paths = sorted(set(trace['files']) | {'package.json', 'api/package.json', 'functions/package.json'})
        for name in paths:
            parts = PurePosixPath(name).parts
            assert not name.startswith(('../', 'src/', 'tests/', 'events/', 'docs/'))
            assert 'node_modules' not in parts or name.startswith('node_modules/')
            assert not any(p == '.env' or p.startswith('.env.') for p in parts)
            assert not name.endswith(('.node', '.so', '.dylib', '.map')), 'Requires platform review'
            data = (source / name).read_bytes()
            assert str(repo).encode() not in data and str(work).encode() not in data
            assert not re.search(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\s*(?:\\n|\n)[A-Za-z0-9+/]{40,}', data)
            assert not re.search(rb'"type"\s*:\s*"service_account"|\b(?:ghp_|github_pat_)[A-Za-z0-9_]{30,}', data)
            dest = function / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
        vc = {'runtime': 'nodejs22.x', 'handler': 'api.cjs', 'launcherType': 'Nodejs',
              'shouldAddHelpers': True, 'regions': ['iad1']}
        config = json.loads((source / 'vercel.json').read_text())
        assert config['builds'] == [{'src': 'api.cjs', 'use': '@vercel/node'}]
        assert config['routes'] == [{'src': '/api/(.*)', 'dest': '/api.cjs'}] and config['regions'] == ['iad1']
        write(function / '.vc-config.json', vc)
        write(output / 'config.json', {'version': 3, 'routes': [{'src': '/api/(.*)', 'dest': '/api'}]})
        assert sum(p.stat().st_size for p in output.rglob('*') if p.is_file()) < 250 * 1024 * 1024
        pack('api-build-output.tar.gz', output, '.vercel/output/')
        extracted = work / 'extracted-api'
        extracted.mkdir()
        with tarfile.open(work / 'artifacts/api-build-output.tar.gz') as target:
            target.extractall(extracted, filter='data')
        run('api-smoke', [node, tools / 'smoke.cjs', extracted / '.vercel/output', source,
                          evidence / 'api-smoke.json'], cwd=work)

    if 'spa' in args.products:
        public = json.loads((tools / 'public-build-config.json').read_text())
        assert set(public) == PUBLIC_KEYS and all(isinstance(v, str) and v for v in public.values())
        assert public['VITE_API_URL'].startswith('https://')
        run('spa-build', npm + ['run', 'build', '--', '--mode', 'production'], extra={**public, 'NODE_ENV': 'production'})
        hosting = work / 'spa-hosting'
        hosting.mkdir()
        shutil.copytree(source / 'dist', hosting / 'dist')
        firebase = json.loads((source / 'firebase.json').read_text())
        assert firebase['hosting']['public'] == 'dist'
        assert firebase['hosting']['rewrites'] == [{'source': '**', 'destination': '/index.html'}]
        write(hosting / 'firebase.json', {'hosting': firebase['hosting']})
        shutil.copyfile(source / '.firebaserc', hosting / '.firebaserc')
        for path in (hosting / 'dist').rglob('*'):
            if path.is_file():
                data = path.read_bytes()
                assert path.suffix != '.map'
                assert not re.search(rb'PRIVATE KEY-----|"type"\s*:\s*"service_account"|\b(?:ghp_|github_pat_)[A-Za-z0-9_]{30,}', data)
                assert str(repo).encode() not in data and str(work).encode() not in data
        assert public['VITE_API_URL'].encode() in b''.join(p.read_bytes() for p in (hosting / 'dist').rglob('*.js'))
        run('spa-audit', [sys.executable, tools / 'spa-audit.py', hosting / 'dist',
                          tools / 'public-build-config.json', evidence / 'spa-audit.json'], cwd=work)
        pack('spa-hosting.tar.gz', hosting)

    assert all(digest(source / name) == h for name, h in originals.items()), 'Source/lock drift'
    assert all(digest(RECIPE / name) == h for name, h in recipe_files.items()), 'Recipe changed during run'
    recipe_data = archive([(name, tools / name) for name in recipe_files], epoch)
    (work / 'artifacts/recipe.tar.gz').write_bytes(recipe_data)
    artifacts['recipe.tar.gz'] = {'sha256': sha(recipe_data), 'bytes': len(recipe_data), 'files': len(recipe_files)}
    write(work / 'manifest.json', {
        'sourceSHA': args.source_sha, 'recipeSHA256': recipe_sha, 'recipeGitCommit': None,
        'recipeVersioned': False, 'runtime': runtime, 'npm': (evidence / 'npm-version.log').read_text().strip(),
        'tooling': {'@vercel/nft': '1.10.0', 'lockSHA256': locks['recipe/package-lock.json']},
        'sourceLocksAndManifests': locks, 'publicConfigSHA256': digest(tools / 'public-build-config.json'),
        'artifacts': artifacts, 'sourceUnchanged': True, 'releaseReady': False,
        'platformValidation': 'host-only; no Linux or hosted Vercel runtime inferred',
        'runtimeRequirements': ['VERCEL=1 exposed by platform (verify setting)', 'FIREBASE_SERVICE_ACCOUNT required outside emulators',
                                'GOOGLE_CLOUD_PROJECT and other private env/roles must be reviewed separately'],
        'builder': 'Direct NFT + public Build Output API v3; NOT vercel build/@vercel/node builder output',
    })
    (work / 'SHA256SUMS').write_text(''.join(digest(p) + '  ' + str(p.relative_to(work)) + '\n'
                                             for p in [*sorted((work / 'artifacts').iterdir()), work / 'manifest.json',
                                                       evidence / 'recipe-manifest.json', evidence / 'source-manifest.json']))
    print(json.dumps({'work': str(work), 'recipeSHA256': recipe_sha, 'artifacts': artifacts, 'releaseReady': False}, indent=2))

if __name__ == '__main__':
    main()
