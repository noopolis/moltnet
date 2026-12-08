import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { compareSequences } from "./differential.js";
import { startNode, TOKENS } from "./nodeFixture.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const seed = Number(process.env.MOLTNET_DIFFERENTIAL_SEED ?? 20261208);
const count = Number(process.env.MOLTNET_DIFFERENTIAL_COUNT ?? 200);

test("differential sequences match the node", { timeout: 180_000 }, async () => {
  execFileSync("go", ["version"], { stdio: "inherit" });
  console.log(`differential seed ${seed} count ${count}`);
  const fixture = await startNode(repoRoot);
  try {
    await compareSequences(seed, count, TOKENS, fixture.transport);
  } finally {
    await fixture.close();
  }
  assert.ok(count >= 200);
});
