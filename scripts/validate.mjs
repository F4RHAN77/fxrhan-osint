import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import vm from "node:vm";

const worker = readFileSync("worker.js", "utf8");
const workerCheck = spawnSync(process.execPath, ["--check", "--input-type=module"], {
  input: worker,
  encoding: "utf8"
});
if (workerCheck.status !== 0) {
  process.stderr.write(workerCheck.stderr || workerCheck.stdout);
  process.exit(1);
}

const html = readFileSync("index.html", "utf8");
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
if (!scripts.length) throw new Error("No inline frontend script found.");
for (const [index, match] of scripts.entries()) {
  new vm.Script(match[1], { filename: \`index.html:inline-script-\${index + 1}\` });
}

for (const required of ["checkBackendBtn", "importBtn", "rotateBtn", "revokeBtn"]) {
  if (!html.includes(\`id="\${required}"\`)) throw new Error(\`Missing frontend control: \${required}\`);
}
for (const required of ['"/health"', '"/api/import"', '"/api/data/"']) {
  if (!worker.includes(required)) throw new Error(\`Missing Worker route marker: \${required}\`);
}

console.log("FXRHAN OSINT validation passed: Worker syntax, frontend syntax, and core UI/API markers.");
