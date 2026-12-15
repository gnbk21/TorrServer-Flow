import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const estree = createRequire(require.resolve("@typescript-eslint/typescript-estree/package.json"));
const eslint = createRequire(require.resolve("eslint/package.json"));
const patched = estree("minimatch");
const eslintGlob = eslint("minimatch");

test("the parser and ESLint support the same minimatch API", () => {
  assert.match(estree("minimatch/package.json").version, /^11\./);
  assert.match(eslint("minimatch/package.json").version, /^11\./);
  const matchEslint = eslintGlob.minimatch ?? eslintGlob;
  // typescript-estree's allowDefaultProject consumer uses this named export
  // with dot:true. Exercise its file/glob contract across both consumers.
  for (const [file, glob, expected] of [
    ["config.ts", "*.ts", true],
    [".config.ts", "*.ts", true],
    ["src/config.ts", "*.ts", false],
    ["src/Settings.tsx", "src/**/*.{ts,tsx}", true],
    ["src/Settings.css", "src/**/*.{ts,tsx}", false],
    ["node_modules/dep/index.js", "**/node_modules/**", true],
  ]) {
    assert.equal(patched.minimatch(file, glob, { dot: true }), expected);
    assert.equal(matchEslint(file, glob, { dot: true }), expected);
  }
});
