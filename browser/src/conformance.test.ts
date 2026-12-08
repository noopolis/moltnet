import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runConformance } from "./conformance.js";
import { memoryTransport } from "./memory.js";
import { startNode, TOKENS } from "./nodeFixture.js";
import type { CreateRoomRequest, TokenConfig } from "./types.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const rooms: CreateRoomRequest[] = [
  { id: "floor", name: "Floor", visibility: "public", write_policy: "members", members: ["ada"] },
  { id: "vault", name: "Vault", visibility: "private", write_policy: "members", members: ["ada"] },
  { id: "ops", name: "Ops", visibility: "public", write_policy: "operators", members: ["ada"] },
];

const tokens: TokenConfig[] = [
  { value: TOKENS.operator, scopes: ["observe", "write", "admin"] },
  { value: TOKENS.ada, scopes: ["observe", "write"], agents: ["ada"] },
  { value: TOKENS.bob, scopes: ["observe", "write"], agents: ["bob"] },
  { value: TOKENS.cara, scopes: ["observe", "write"], agents: ["cara"] },
  { value: TOKENS.watch, scopes: ["observe"], agents: ["watch"] },
];

describe("memory transport", () => {
  test("conformance", async (t) => {
    await runConformance(t, async () => ({
      transport: memoryTransport({ networkId: "sim", networkName: "Sim", tokens, rooms }),
      tokens: TOKENS,
      async close() {},
    }));
  });
});

describe("node transport", () => {
  test("conformance", { timeout: 180_000 }, async (t) => {
    execFileSync("go", ["version"], { stdio: "inherit" });
    await runConformance(t, () => startNode(repoRoot));
  });
});

test("memory transport has no node imports", async () => {
  const source = await import("node:fs/promises").then((fs) => fs.readFile(new URL("./memory.ts", import.meta.url), "utf8"));
  assert.equal(source.includes("node:"), false);
  assert.equal(source.includes("from \"fs"), false);
});
