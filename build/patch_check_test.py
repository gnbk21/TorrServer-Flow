import unittest
from patch_check import affected, classify


class PatchScope(unittest.TestCase):
    def test_separate_scopes(self):
        self.assertEqual(classify(['README.md', 'docs/usage.md']), set())
        self.assertEqual(classify(['web/src/App.tsx']), {'web'})
        self.assertEqual(classify(['server/cmd/main.go', 'web/package.json']), {'go', 'web'})
        self.assertEqual(classify(['server/web/pages/template/index.html']), {'embed'})

    def test_unknown_and_dependency_changes_expand(self):
        for path in ('server/go.mod', 'server/go.sum', 'build/_deps.sh', '.github/workflows/build.yml',
                     'server/lt/bindings.cpp', '.node-version', 'server/embedded.md'):
            with self.subTest(path=path):
                self.assertTrue({'all-go', 'web'} <= classify([path]))

    def test_graph_closure_and_deleted_packages(self):
        graph = {'server/a': set(), 'server/b': {'server/a'}, 'server/c': {'server/b'},
                 'server/unrelated': set()}
        self.assertEqual(affected(['server/a/x.go'], graph), ['server/a', 'server/b', 'server/c'])
        self.assertEqual(affected(['server/a/x_test.go'], graph), ['server/a'])
        self.assertEqual(affected(['server/c/x.go'], graph), ['server/c'])
        self.assertEqual(affected(['server/gone/x.go'], graph), ['./...'])
