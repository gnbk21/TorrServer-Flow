"""Offline tests for release-tag lookup in TorrServer-LT installer scripts."""
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile
import unittest


SCRIPTS = ('installTorrServerLinux.sh', 'installTorrServerMac.sh')
ROOT = Path(__file__).resolve().parent.parent


def _find_bash() -> str | None:
    bash = shutil.which('bash')
    if os.name == 'nt':
        candidate = Path(r'C:\Program Files\Git\bin\bash.exe')
        if candidate.exists():
            return str(candidate)
    return bash


class InstallScriptTagLookupTests(unittest.TestCase):
    def _run_case(self, script_name: str, payload: bytes, exit_code: int, version_arg: str) -> str:
        bash = _find_bash()
        if bash is None:
            self.skipTest('Bash is unavailable')

        source_lines = (ROOT / script_name).read_text(encoding='utf-8').splitlines()
        body_lines = [line for line in source_lines if line.strip() != 'main "$@"']
        source_body = '\n'.join(body_lines) + '\n'

        with tempfile.TemporaryDirectory() as directory:
            fixture = Path(directory)
            bin_dir = fixture / 'bin'
            bin_dir.mkdir()

            sourced = fixture / script_name
            sourced.write_text(source_body, encoding='utf-8', newline='\n')

            payload_file = fixture / 'payload.bin'
            payload_file.write_bytes(payload)

            url_log = fixture / 'curl_url.txt'
            curl_stub = bin_dir / 'curl'
            curl_stub.write_text(
                '#!/usr/bin/env bash\n'
                f'printf "%s\\n" "${{@: -1}}" >> "{url_log.as_posix()}"\n'
                f'if [[ "{exit_code}" -ne 0 ]]; then\n'
                f'  cat "{payload_file.as_posix()}" 2>/dev/null || true\n'
                f'  exit {exit_code}\n'
                'fi\n'
                f'cat "{payload_file.as_posix()}"\n',
                encoding='utf-8',
                newline='\n',
            )
            curl_stub.chmod(curl_stub.stat().st_mode | stat.S_IXUSR)

            proc = subprocess.run(
                [
                    bash,
                    '-c',
                    'bin_posix=$(cd "$1" && pwd); '
                    'export PATH="$bin_posix:$PATH"; '
                    'source "$2"; '
                    'out=$(getSpecificRelease "$3"); '
                    'printf "%s|%s\\n" "$REPO_API_URL" "$out"',
                    'install-script-test',
                    str(bin_dir),
                    sourced.as_posix(),
                    version_arg,
                ],
                cwd=ROOT,
                capture_output=True,
                text=True,
            )
            self.assertEqual(
                proc.returncode,
                0,
                f'{script_name} exited with {proc.returncode}: stderr={proc.stderr!r}',
            )
            repo_api, _, tag = proc.stdout.rstrip('\r\n').partition('|')
            self.assertEqual(repo_api, 'https://api.github.com/repos/gnbk21/TorrServer-Flow')
            self.assertTrue(url_log.exists(), 'curl stub was not invoked')
            self.assertIn('/releases/tags/', url_log.read_text(encoding='utf-8'))
            return tag

    def test_specific_release_lookup_fixtures(self):
        small_json = b'{"tag_name": "MatriX.152.LT-1.2.5", "name": "Release"}\n'
        multiline_padding = (b'{"tag_name": "MatriX.152.LT-1.2.5",\n "body": "' + (b'x' * 64 + b'\n') * 6000 + b'"}\n')
        self.assertGreater(len(multiline_padding), 384000)
        missing_tag = b'{"message": "Not Found"}\n'
        oversized = b'{"tag_name": "MatriX.152.LT-1.2.5", "pad": "' + (b'a' * (2 * 1024 * 1024 + 4096)) + b'"}\n'

        for script in SCRIPTS:
            with self.subTest(script=script):
                self.assertEqual(
                    self._run_case(script, small_json, 0, 'MatriX.152.LT-1.2.5'),
                    'MatriX.152.LT-1.2.5',
                )
                self.assertEqual(
                    self._run_case(script, small_json, 0, '2'),
                    'MatriX.LT-002',
                )
                self.assertEqual(
                    self._run_case(script, multiline_padding, 0, 'MatriX.152.LT-1.2.5'),
                    'MatriX.152.LT-1.2.5',
                )
                self.assertEqual(
                    self._run_case(script, missing_tag, 0, 'MatriX.152.LT-1.2.5'),
                    '',
                )
                self.assertEqual(
                    self._run_case(script, b'', 22, 'MatriX.152.LT-1.2.5'),
                    '',
                )
                self.assertEqual(
                    self._run_case(script, small_json, 0, 'MatriX.148.Flow-v1.4.0'),
                    'MatriX.148.Flow-v1.4.0',
                )
                self.assertEqual(
                    self._run_case(script, oversized, 0, 'MatriX.152.LT-1.2.5'),
                    '',
                )


if __name__ == '__main__':
    unittest.main()
