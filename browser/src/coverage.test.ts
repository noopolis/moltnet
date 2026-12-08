import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");

test("generated wire types match pkg/protocol", () => {
  execFileSync("go", ["run", "./browser/cmd/genwire", "-check"], { cwd: repoRoot, stdio: "inherit" });
});

test("every transport method has a conformance call", () => {
  const transport = readFileSync(path.join(here, "transport.ts"), "utf8");
  const conformance = readFileSync(path.join(here, "conformance.ts"), "utf8");
  const body = transport.slice(transport.indexOf("interface MoltnetTransport"), transport.lastIndexOf("}"));
  const methods = [...body.matchAll(/^\s+([A-Za-z]+)\(/gm)].map((match) => match[1]!);
  assert.ok(methods.length >= 12, methods.join(","));
  const missing = methods.filter((name) => !conformance.includes(`transport.${name}`));
  assert.deepEqual(missing, []);
  const cases = conformance.match(/await t\.test\(/g)?.length ?? 0;
  assert.ok(cases > 7, `expected more than 7 conformance cases, got ${cases}`);
});

test("the node backend is not optional", () => {
  const source = readFileSync(path.join(here, "conformance.test.ts"), "utf8") + readFileSync(path.join(here, "differential.test.ts"), "utf8");
  assert.equal(source.includes("skip"), false);
  assert.equal(source.includes("startNode"), true);
});
