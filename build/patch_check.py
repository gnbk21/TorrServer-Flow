"""Fast local feedback from the current diff. Never used as release evidence."""
import argparse
import os
from pathlib import Path, PurePosixPath
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]


def output(*args, cwd=ROOT):
    return subprocess.check_output(args, cwd=cwd, encoding='utf-8').rstrip('\n')


def changes(base):
    # Include both sides of moves, staged/unstaged changes and non-ignored new files.
    if base:
        revision = output('git', 'rev-parse', '--verify', '--end-of-options', base+'^{commit}')
        start = output('git', 'merge-base', 'HEAD', revision)
    else:
        start = 'HEAD'
    files = output('git', 'diff', '--no-renames', '--name-only', '-z', start, '--')
    files += output('git', 'ls-files', '--others', '--exclude-standard', '-z')
    return start, set(files.split('\0')) - {''}


def classify(files):
    groups = set()
    for path in files:
        if path.startswith('web/'):
            groups.add('web')
        elif path.startswith('server/web/pages/template/'):
            groups.add('embed')
        elif path.startswith('server/') and path.endswith('.go'):
            groups.add('go')
        elif path in ('server/go.sum', 'server/go.mod'):
            groups.update(('all-go', 'web'))
        elif path.startswith('build/') and path.endswith(('.py', '.cjs')):
            groups.add('tools')
        elif path.endswith('.md') and ('/' not in path or path.startswith('docs/')):
            continue
        else:
            groups.update(('all-go', 'web', 'tools', 'embed'))
    return groups


def affected(files, graph):
    # Include reverse dependencies, even when the dependency occurs in a test.
    roots = {str(PurePosixPath(p).parent) for p in files
             if p.startswith('server/') and p.endswith('.go')}
    if not roots <= graph.keys():
        return ['./...']
    if all(p.endswith('_test.go') for p in files if p.startswith('server/') and p.endswith('.go')):
        return sorted(roots)
    affected_packages = set(roots)
    while True:
        more = {name for name, deps in graph.items() if deps & affected_packages}
        if more <= affected_packages:
            return sorted(affected_packages)
        affected_packages.update(more)


def plan(groups, files):
    if 'tools' in groups:
        yield '.', [sys.executable, '-X', 'utf8', '-m', 'unittest', 'discover', '-s', 'build', '-p', '*_test.py']
        yield '.', ['node', '--test', 'build/validate_sbom_test.cjs']
    if 'web' in groups:
        npm = 'npm.cmd' if os.name == 'nt' else 'npm'
        for task in ('typecheck', 'lint', 'test'):
            yield 'web', [npm, 'run', task]
    if 'embed' in groups:
        yield '.', ['go', 'test', 'gen_web.go', 'gen_web_test.go']
        yield 'server', ['go', 'test', './web/pages/template']
    if 'all-go' in groups:
        yield 'server', ['go', 'test', './...']
    elif 'go' in groups:
        fmt = '{{.ImportPath}} {{join .Imports " "}} {{join .TestImports " "}} {{join .XTestImports " "}}'
        rows = output('go', 'list', '-f', fmt, './...', cwd=ROOT/'server')
        graph = {name: set(deps) for name, *deps in map(str.split, rows.splitlines())}
        yield 'server', ['go', 'test', *affected(files, graph)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base', help='also include commits since the merge base with this ref')
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()
    started = time.monotonic()
    base, files = changes(args.base)
    groups = classify(files)
    print(f'{len(files)} changed files. Local checks: diff', *sorted(groups), flush=True)
    if 'all-go' in groups:
        print('Broad change. Run full platform verification before shipping.', flush=True)
    steps = [('.', ['git', 'diff', '--check', base, '--'])]
    for directory, command in [*steps, *plan(groups, files)]:
        print(directory, '>', *command, flush=True)
        if not args.dry_run:
            subprocess.run(command, cwd=ROOT/directory, check=True)
    print(f'Elapsed {time.monotonic()-started:.1f}s. No release approval generated.')


if __name__ == '__main__':
    main()
