"""Reusable web jobs must not cancel different callers on the same PR."""
import ast
import json
import subprocess
import textwrap
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parent.parent


def job(workflow, name):
    """Read a top-level job without adding a YAML dependency to portable tests."""
    text = (ROOT / '.github/workflows' / workflow).read_text()
    match = re.search(r'^  ' + re.escape(name) + r':\n(.*?)(?=^  [\w-]+:|\Z)',
                      text, re.M | re.S)
    assert match, name
    return match[1]


class WorkflowPolicyTests(unittest.TestCase):
    def test_linux_fixtures_do_not_wait_for_other_architectures(self):
        for name in ('controlled-integration', 'high-bitrate-comparison'):
            text = job('build.yml', name)
            self.assertIn('needs: linux-build\n', text)
            self.assertIn('name: TorrServer-LT-linux-amd64', text)
        self.assertIn('needs: [cross, linux-build,', job('build.yml', 'docker'))

    def test_both_browser_results_gate_the_lab_and_artifact(self):
        text = job('build-web.yml', 'web')
        self.assertIn("hashFiles('web/node_modules/playwright-core/browsers.json')", text)
        self.assertIn('yarn test:e2e &', text)
        self.assertIn('yarn test:critical &', text)
        for suite in ('dev', 'preview'):
            self.assertLess(text.index(f'wait "${suite}" || result=$?'), text.index('exit "$result"'))
        self.assertLess(text.index('exit "$result"'), text.index('yarn test:lab'))
        self.assertLess(text.index('yarn test:lab'), text.index('go run gen_web.go'))
        scripts = json.loads((ROOT / 'web/package.json').read_text())['scripts']
        self.assertIn('&& tsc &&', scripts['build'])

    def test_browser_cache_identity_includes_qualified_distribution(self):
        text = job('build-web.yml', 'web')
        host = re.search(r'^    runs-on: (ubuntu-\d+\.\d+)$', text, re.M)
        self.assertIsNotNone(host)
        self.assertIn('key: playwright-'+host.group(1)+'-', text)
        self.assertNotIn('restore-keys:', text)
        self.assertIn('yarn playwright install --with-deps chromium firefox webkit', text)
        self.assertIn('yarn test:critical', text)

    def test_all_browser_servers_isolate_unmocked_owner_apis(self):
        configs=list((ROOT/'web').glob('playwright*.config.ts'))
        self.assertGreaterEqual(len(configs),3)
        for config in configs:
            text=config.read_text(encoding='utf-8')
            self.assertRegex(text,r'''FLOW_TEST_API_STUB:\s*["']1["']''',config.name)
            self.assertIn('reuseExistingServer: false',text,config.name)
        self.assertIn('configurePreviewServer: installMockAPI',(ROOT/'web/vite.config.ts').read_text(encoding='utf-8'))

    def test_staged_release_keeps_gates_and_defers_public_container(self):
        classify = job('ts_release.yml', 'classify')
        self.assertIn('stage_before_publish', classify)
        self.assertIn('==os.environ["FLOW_TAG"]', classify)
        release = job('ts_release.yml', 'release')
        self.assertIn("draft: ${{ needs.classify.outputs.staged == 'true' }}", release)
        self.assertIn("needs.classify.outputs.staged != 'true' && needs.classify.outputs.channel == 'stable'", release)
        self.assertIn('needs: [classify, cross, macos]', release)
        self.assertIn("if: needs.classify.outputs.staged != 'true'", job('ts_release.yml', 'docker'))

    def test_resumed_container_requires_published_exact_successful_tagged_source(self):
        text = job('build-docker.yml', 'docker')
        gate = text.index('Validate published source')
        self.assertLess(gate, text.index('Download linux binaries'))
        self.assertLess(gate, text.index('Login to GitHub Container Registry'))
        for guard in ('r["status"]=="completed"', 'r["conclusion"]=="success"',
                      'r["head_sha"]==os.environ["FLOW_SOURCE"]',
                      'r["path"]==".github/workflows/ts_release.yml"',
                      'not p["draft"]', 'git rev-parse "$FLOW_VERSION^{commit}"'):
            self.assertIn(guard, text)

    def test_active_comparisons_do_not_depend_on_withdrawn_releases(self):
        for workflow, name in [('build.yml', 'high-bitrate-comparison'),
                               ('upgrade-benchmarks.yml', 'compare')]:
            text = job(workflow, name)
            self.assertIn('gh release download MatriX.148.Flow-v1.2.0 ', text)
            self.assertIn('f234d9d6934543480b41f4f11810499dc66bd5d7d8a7540b28416eceba7371c2', text)
            self.assertIn('--source-digest aaf2bc583d196d376751dccf265242273eaad89d', text)
            self.assertIn('--source-ref refs/tags/MatriX.148.Flow-v1.2.0', text)
            self.assertIn('--deny-self-hosted-runners', text)
            self.assertNotIn('gh release download MatriX.145.Flow-v1.0.1 ', text)
            self.assertNotIn('gh release download MatriX.145.Flow-v1.1.3 ', text)

    def test_reusable_web_concurrency_is_scoped_to_caller(self):
        text=(Path(__file__).resolve().parent.parent/'.github/workflows/build-web.yml').read_text()
        group=next(line for line in text.splitlines() if line.startswith('  group:'))
        self.assertIn('github.workflow',group)
        self.assertIn("github.event_name == 'pull_request'",text)

    def test_only_superseded_pr_builds_and_scans_are_cancelled(self):
        root=Path(__file__).resolve().parent.parent/'.github/workflows'
        for name in ['build.yml','codeql.yml']:
            text=(root/name).read_text()
            self.assertIn("cancel-in-progress: ${{ github.event_name == 'pull_request' }}",text)

    def test_release_builds_share_one_validated_web_artifact_in_same_run(self):
        web = job('ts_release.yml', 'web')
        self.assertIn('uses: ./.github/workflows/build-web.yml', web)
        self.assertIn('artifact-name: flow-web-cross', web)
        for name in ('cross', 'macos'):
            caller = job('ts_release.yml', name)
            self.assertIn('needs: [classify, web]', caller)
            self.assertIn('web_artifact: flow-web-cross', caller)
        for workflow, name in [('build.yml', 'cross'), ('build-macos.yml', 'macos')]:
            consumer = job(workflow, name)
            # A failed local web build cannot become an accepted shared build.
            self.assertIn("needs.web.result == 'success'", consumer)
            self.assertNotIn("needs.web.result == 'skipped'", consumer)
            self.assertIn("name: ${{ inputs.web_artifact || 'flow-web-", consumer)
            self.assertNotIn('run-id:', consumer)

    def test_shared_web_keeps_successful_jobs_and_skips_only_validation_steps(self):
        for workflow in ('build.yml', 'build-macos.yml'):
            web = job(workflow, 'web')
            self.assertIn('reuse-artifact: ${{ inputs.web_artifact }}', web)
            self.assertNotIn('!inputs.web_artifact', web)
        web = job('build-web.yml', 'web')
        self.assertIn('Download validated same-run web UI', web)
        self.assertIn("if: inputs.reuse-artifact != ''", web)
        self.assertIn("if: env.FLOW_WEB_BUILD == '1'", web)
        self.assertIn("inputs.artifact-name == 'flow-web-pr'", web)
        self.assertIn('build/shared_web.py verify', web)
        release = job('ts_release.yml', 'release')
        self.assertIn('python3 build/release_gates.py verified-jobs.json', release)

    def test_independent_checks_do_not_serialize_platform_builds(self):
        cross = job('build.yml', 'cross')
        self.assertIn('needs: [sources, web]', cross)
        self.assertNotIn('native-streaming-tests', cross)
        self.assertNotIn('go test ', cross)
        self.assertNotIn('playback_harness.py', cross)
        linux = job('build.yml', 'linux-build')
        self.assertIn('needs: [sources, web]', linux)
        self.assertIn('name: linux-amd64', linux)
        self.assertIn('name: flow-linux-native-deps', linux)
        self.assertNotIn('          - linux-amd64', cross)
        native = job('build.yml', 'linux-validation')
        self.assertIn('needs: linux-build', native)
        for gate in ('Native upload cache-miss regression', 'Unit tests', 'Go vet',
                     'Verify API contracts', 'Race tests and reachable Go vulnerability scan',
                     'Bounded fuzz campaigns', 'Library persistence measurement'):
            self.assertIn(gate, native)
        self.assertIn('name: flow-linux-native-deps', native)
        self.assertIn('tar -xzf _out/linux-native-deps.tar.gz', native)

    def test_pr_web_consumers_require_the_same_validated_source(self):
        source=job('checks.yml','web')
        self.assertIn("'flow-web-pr'",source)
        self.assertNotIn("if: github.event_name == 'push'",source)
        shared=job('build-web.yml','web')
        self.assertIn('build/shared_web.py resolve',shared)
        self.assertIn('build/shared_web.py write',shared)
        self.assertIn('build/shared_web.py verify',shared)
        self.assertIn('run-id: ${{ steps.shared.outputs.run-id }}',shared)
        self.assertNotIn('pull_request_target',shared)

    def test_every_integration_case_is_retained_and_dispatched(self):
        script = (ROOT / 'build/ci-integration.sh').read_text()
        expected = {
            'playback_harness.py': 1, 'startup_harness.py': 1,
            'startup_piece_check.py': 3, 'discovery_harness.py': 1,
            'preparation_harness.py': 1, 'peerhint_harness.py': 1,
            'webseed_harness.py': 1, 'adaptive_harness.py': 1,
            'request_capacity_check.py': 1, 'request_cancel_check.py': 1,
            'integrity_harness.py': 1, 'sparse_harness.py': 2,
            'maintenance_harness.py': 1, 'upstream_tls_check.py': 1,
            'console_harness.py': 1, 'console_stall.py': 1,
        }
        commands = re.findall(r'^\s*python3 build/([\w.]+)', script, re.M)
        for name, count in expected.items():
            self.assertEqual(commands.count(name), count, name)
        declared = set(re.findall(r'^    (\w+)\)', script, re.M))
        scheduled = set(re.search(r'group: \[([^]]+)\]',
                                 job('build.yml', 'controlled-integration'))[1].split(', '))
        self.assertEqual(declared, scheduled)
        for flag in ('--duration 20 --debug', 'for profile in legacy custom; do',
                     'for trial in 1 2 3 4 5; do', '--profile "$profile" --assert-fast',
                     '--case ordering --assert-fixed', '--case progress --assert-fixed',
                     '--case missing-index --assert-fixed',
                     '--rate-aware --cases below complementary late-have'):
            self.assertIn(flag, script)
        self.assertIn('set -euo pipefail', script)
        self.assertIn('timeout 120s ffmpeg', script)
        self.assertIn('-stream_loop -1', script)
        self.assertIn('-fs 83886080', script)
        portable = job('checks.yml', 'portable')
        self.assertIn("GOARCH: '386'", portable)
        self.assertIn('go test ./settings/metadata_integer.go ./settings/metadata_integer_test.go', portable)

    def test_publication_remains_gated_and_merged_receipts_remain_compatible(self):
        release = job('ts_release.yml', 'release')
        self.assertIn('needs: [classify, cross, macos]', release)
        self.assertNotIn('if: always()', release)
        self.assertIn('Attest release artifacts', release)
        self.assertIn('Verify reproducible packaging', release)
        for gate in ('native-streaming-tests', 'linux-validation', 'controlled-evidence',
                     'high-bitrate-comparison', 'windows-service', 'native-profiling'):
            self.assertIn(gate, job('build.yml', 'docker').split('if:')[0])
        evidence = job('build.yml', 'controlled-evidence')
        self.assertIn('needs: [linux-validation, controlled-integration]', evidence)
        self.assertIn('merge-multiple: true', evidence)
        self.assertIn('name: flow-controlled-playback', evidence)
        matrix = job('build.yml', 'high-bitrate-comparison')
        self.assertEqual(matrix.count('- {mbps:'), 10)
        self.assertIn("'5' || '3'", matrix)
        self.assertIn("'30' || '120'", matrix)

    def test_essential_scope_requires_unchanged_runtime_and_successful_full_run(self):
        classify = job('ts_release.yml', 'classify')
        self.assertIn('python3 build/essential_release.py d482e8c06d0e7cce7575f5300f30cfc70290153b', classify)
        self.assertIn('actions/runs/39761266311', classify)
        self.assertIn('d482e8c06d0e7cce7575f5300f30cfc70290153b\\tsuccess', classify)
        self.assertIn('scope=full', classify)
        self.assertIn('web_run_id=39761266311', classify)
        self.assertIn('run-id: ${{ steps.scope.outputs.web_run_id }}', classify)
        self.assertIn('--release-tag "$FLOW_TAG" --repository "$GITHUB_REPOSITORY" --github-output "$GITHUB_OUTPUT"', classify)
        self.assertIn('Make validated UI available in this run', classify)
        self.assertIn("needs.classify.outputs.validation_scope == 'essential'", job('ts_release.yml', 'web'))
        self.assertIn('if [ "$FLOW_TAG" = MatriX.145.Flow-v1.1.4 ]', classify)
        for name in ('native-profiling', 'high-bitrate-comparison'):
            self.assertIn("inputs.validation_scope != 'essential'", job('build.yml', name))
        for name in ('native-streaming-tests', 'linux-validation', 'controlled-integration',
                     'windows-service', 'release-inventory', 'windows-network-notifications'):
            self.assertNotIn('validation_scope', job('build.yml', name))

    def test_apt_keeps_signed_repositories_and_packages_track_lockfile(self):
        script = (ROOT / 'build/ci-apt.sh').read_text()
        self.assertIn('https://archive.ubuntu.com/ubuntu', script)
        self.assertIn('Acquire::http::Timeout "20"', script)
        self.assertIn('Acquire::Retries "2"', script)
        for unsafe in ('--allow-unauthenticated', 'trusted=yes', 'Verify-Peer "false"'):
            self.assertNotIn(unsafe, script)
        web = job('build-web.yml', 'web')
        self.assertIn('cache-dependency-path: web/yarn.lock', web)
        self.assertIn('yarn install --frozen-lockfile', web)
        self.assertIn('playwright install --with-deps chromium', web)


class StagedPublicationTransitionTests(unittest.TestCase):
    def stage(self, policy, tag, response):
        script=job('ts_release.yml','classify').split('# FLOW_STAGE_RECONCILIATION\n',1)[1].split('# END_FLOW_STAGE_RECONCILIATION',1)[0]
        parsed=ast.parse(textwrap.dedent(script))
        functions=[n for n in parsed.body if isinstance(n,ast.FunctionDef)]
        namespace={'json':json}
        exec(compile(ast.Module(body=functions,type_ignores=[]),'<publication-stage>','exec'),namespace)
        return namespace['should_stage'](policy,tag,response)

    def response(self, draft):
        return subprocess.CompletedProcess([],0,json.dumps({'tag_name':'v1','draft':draft}),'')

    def test_missing_draft_published_and_other_tags(self):
        self.assertTrue(self.stage('v1','v1',subprocess.CompletedProcess([],1,'','gh: Not Found (HTTP 404)')))
        self.assertTrue(self.stage('v1','v1',self.response(True)))
        self.assertFalse(self.stage('v1','v1',self.response(False)))
        self.assertFalse(self.stage('v2','v1',None))

    def test_unknown_api_failures_stop_publication(self):
        for code in (401,403,429,500):
            with self.subTest(code=code),self.assertRaises(RuntimeError):
                self.stage('v1','v1',subprocess.CompletedProcess([],1,'',f'gh: failed (HTTP {code})'))

    def test_unexpected_identity_or_visibility_stops_publication(self):
        for payload in ('{}','not json',json.dumps({'tag_name':'v2','draft':False}),json.dumps({'tag_name':'v1','draft':'false'})):
            with self.subTest(payload=payload),self.assertRaises(ValueError):
                self.stage('v1','v1',subprocess.CompletedProcess([],0,payload,''))
