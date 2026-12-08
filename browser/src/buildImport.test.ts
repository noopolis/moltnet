import assert from "node:assert/strict";
import test from "node:test";

import { MoltnetError, memoryTransport } from "@noopolis/moltnet-browser";

test("compiled package entry exports memory transport", () => {
  assert.equal(typeof memoryTransport, "function");
  assert.equal(MoltnetError.name, "MoltnetError");
  const transport = memoryTransport({
    networkId: "pack",
    tokens: [{ value: "t", scopes: ["write"], agents: ["a"] }],
    rooms: [{ id: "r", visibility: "public", write_policy: "members", members: ["a"] }]
  });
  assert.equal(typeof transport.send, "function");
});