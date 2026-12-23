// Puts ONNX Runtime's files where the browser can load them. Runs before every build and dev start.
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";

const from = "node_modules/onnxruntime-web";
const { version } = JSON.parse(await readFile(`${from}/package.json`, "utf8"));
await rm("public/ort", { recursive: true, force: true });
await mkdir(`public/ort/${version}`, { recursive: true });
for (const kind of ["ort-wasm-simd-threaded", "ort-wasm-simd-threaded.asyncify"]) {
  for (const type of ["wasm", "mjs"]) await cp(`${from}/dist/${kind}.${type}`, `public/ort/${version}/${kind}.${type}`);
}
const hash = createHash("sha256");
for (const name of (await readdir("public/models")).sort()) hash.update(await readFile(`public/models/${name}`));
await writeFile("data/runtime.json", `${JSON.stringify({ runtime: version, models: hash.digest("hex").slice(0, 10) })}\n`);
