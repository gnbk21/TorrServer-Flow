import { createHash } from "node:crypto";
import { readFile, writeFile, readdir } from "node:fs/promises";
// Use the built asset inventory, never arbitrary requests visited by the user.
const shell = (await readdir("build", { recursive: true }))
  .map((name) => name.replaceAll("\\", "/"))
  .filter((name) =>
    /^(?:assets\/[^/]+\.(?:js|css|woff2)|index\.html|appearance\.js|site\.webmanifest|manrope-[\w-]+\.woff2|(?:icon|logo|favicon-\d+x\d+)\.png|flow-192\.svg|favicon\.ico)$/.test(
      name,
    ),
  )
  .sort();
const worker = await readFile("scripts/worker.js", "utf8");
const hash = createHash("sha256").update(worker);
for (const file of shell)
  hash.update(file).update(await readFile("build/" + file));
const version = hash.digest("hex").slice(0, 20);
await writeFile(
  "build/sw.js",
  "const version=" +
    JSON.stringify(version) +
    ",assets=" +
    JSON.stringify(shell.map((file) => "/" + file)) +
    ";\n" +
    worker,
);
