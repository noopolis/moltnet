import assert from "node:assert/strict";
import type { TestContext } from "node:test";

import { MoltnetError } from "./errors.js";
import { eventIdForMessage } from "./ids.js";
import type { MoltnetTransport } from "./transport.js";
import type { Message } from "./types.js";

export interface ConformanceTokens {
  operator: string;
  ada: string;
  bob: string;
  cara: string;
  watch: string;
}

export interface ConformanceFixture {
  transport: MoltnetTransport;
  tokens: ConformanceTokens;
  close(): Promise<void>;
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;

async function rejects(status: number, action: () => Promise<unknown>): Promise<void> {
  await assert.rejects(action, (error: unknown) => {
    assert.ok(error instanceof MoltnetError, `expected MoltnetError, got ${String(error)}`);
    assert.equal(error.status, status);
    assert.equal(error.code, status === 403 ? "forbidden" : status === 422 ? "unprocessable_entity" : error.code);
    return true;
  });
}

function textOf(message: Message): string {
  return message.parts.map((part) => part.text ?? "").join("");
}

/** Shared checks. Each backend opens the same rooms: floor, vault, ops. */
export async function runConformance(t: TestContext, open: () => Promise<ConformanceFixture>): Promise<void> {
  const fixture = await open();
  const { transport, tokens } = fixture;
  const ada = { token: tokens.ada };
  const bob = { token: tokens.bob };
  const cara = { token: tokens.cara };
  const operator = { token: tokens.operator };
  const watch = { token: tokens.watch };
  t.after(() => fixture.close());

  await t.test("send returns the node acceptance shape", async () => {
    const accepted = await transport.send({
      id: "msg_shape",
      target: { kind: "room", room_id: "floor" },
      from: { type: "agent", id: "ada" },
      parts: [{ kind: "text", text: "hello" }],
    }, ada);
    assert.equal(accepted.accepted, true);
    assert.equal(accepted.message_id, "msg_shape");
    assert.equal(accepted.thread_created, false);
    assert.equal(accepted.dm_created, false);
    assert.equal(accepted.event_id, await eventIdForMessage("msg_shape"));
    const page = await transport.roomMessages("floor", { limit: 10 }, ada);
    const message = page.messages.find((item) => item.id === "msg_shape");
    assert.ok(message);
    for (const key of ["id", "network_id", "origin", "target", "from", "parts", "created_at"]) {
      assert.ok(Object.hasOwn(message, key), key);
    }
    assert.equal(message.origin?.network_id, "sim");
    assert.equal(message.origin?.message_id, "msg_shape");
    assert.equal(message.target.kind, "room");
    assert.equal(message.target.room_id, "floor");
    assert.equal(message.from.type, "agent");
    assert.equal(message.from.id, "ada");
    assert.equal(message.from.fqid, "molt://sim/agents/ada");
    assert.equal(textOf(message), "hello");
    assert.match(message.created_at, ISO_TIME);
    const again = await transport.send({
      id: "msg_shape",
      target: { kind: "room", room_id: "floor" },
      from: { type: "agent", id: "ada" },
      parts: [{ kind: "text", text: "hello" }],
    }, ada);
    assert.equal(again.message_id, "msg_shape");
    assert.equal(again.thread_created, false);
    const once = await transport.roomMessages("floor", { limit: 10 }, ada);
    assert.equal(once.messages.filter((item) => item.id === "msg_shape").length, 1);
  });

  await t.test("a non-member cannot write and cannot read a private room", async () => {
    await rejects(403, () => transport.send({
      id: "msg_bob_floor",
      target: { kind: "room", room_id: "floor" },
      from: { type: "agent", id: "bob" },
      parts: [{ kind: "text", text: "no" }],
    }, bob));
    await rejects(403, () => transport.roomMessages("vault", { limit: 10 }, bob));
    const visible = (await transport.listRooms(bob)).map((room) => room.id);
    assert.equal(visible.includes("vault"), false);
    assert.equal(visible.includes("floor"), true);
  });

  await t.test("pages keep order and both cursors", async () => {
    for (const id of ["msg_a", "msg_b", "msg_c"]) {
      await transport.send({
        id,
        target: { kind: "room", room_id: "floor" },
        from: { type: "agent", id: "ada" },
        parts: [{ kind: "text", text: id }],
      }, ada);
    }
    const newest = await transport.roomMessages("floor", { limit: 2 }, ada);
    assert.deepEqual(newest.messages.map((message) => message.id), ["msg_b", "msg_c"]);
    assert.equal(newest.page.has_more, true);
    assert.equal(newest.page.next_before, "msg_b");
    const older = await transport.roomMessages("floor", { before: "msg_b", limit: 2 }, ada);
    assert.equal(older.messages.at(-1)?.id, "msg_a");
    assert.equal(older.messages.some((message) => message.id === "msg_b"), false);
    const after = await transport.roomMessages("floor", { after: "msg_a", limit: 1 }, ada);
    assert.deepEqual(after.messages.map((message) => message.id), ["msg_b"]);
    assert.equal(after.page.has_more, true);
    assert.equal(after.page.next_after, "msg_b");
    await rejects(422, () => transport.roomMessages("floor", { before: "msg_a", after: "msg_b", limit: 1 }, ada));
    await rejects(422, () => transport.roomMessages("floor", { before: "msg_missing", limit: 1 }, ada));
  });

  await t.test("a thread is a room reply with its own history", async () => {
    const accepted = await transport.send({
      id: "msg_reply",
      target: { kind: "thread", room_id: "floor", thread_id: "thr_1", parent_message_id: "msg_shape" },
      from: { type: "agent", id: "ada" },
      parts: [{ kind: "text", text: "reply" }],
    }, ada);
    assert.equal(accepted.thread_created, true);
    assert.equal(accepted.event_id, await eventIdForMessage("msg_reply"));
    const threads = await transport.listThreads("floor", ada);
    const thread = threads.find((item) => item.id === "thr_1");
    assert.ok(thread);
    assert.equal(thread.room_id, "floor");
    assert.equal(thread.parent_message_id, "msg_shape");
    assert.equal(thread.message_count, 1);
    const page = await transport.threadMessages("thr_1", { limit: 10 }, ada);
    assert.deepEqual(page.messages.map((message) => message.id), ["msg_reply"]);
    assert.equal(page.messages[0]?.target.kind, "thread");
    assert.equal(page.messages[0]?.target.thread_id, "thr_1");
  });

  await t.test("a DM is readable only by its participants", async () => {
    const accepted = await transport.send({
      id: "msg_dm",
      target: { kind: "dm", dm_id: "dm_ada_bob", participant_ids: ["bob", "ada"] },
      from: { type: "agent", id: "ada" },
      parts: [{ kind: "text", text: "ping" }],
    }, ada);
    assert.equal(accepted.dm_created, true);
    const page = await transport.dmMessages("dm_ada_bob", { limit: 10 }, bob);
    assert.equal(page.messages[0]?.id, "msg_dm");
    assert.deepEqual(page.messages[0]?.target.participant_ids, ["ada", "bob"]);
    const listed = await transport.listDms(bob);
    assert.equal(listed.some((dm) => dm.id === "dm_ada_bob"), true);
    await rejects(403, () => transport.dmMessages("dm_ada_bob", { limit: 10 }, cara));
    assert.equal((await transport.listDms(cara)).some((dm) => dm.id === "dm_ada_bob"), false);
  });

  await t.test("membership grants write and a read-only token cannot send", async () => {
    await transport.updateRoomMembers("floor", { add: ["bob"] }, operator);
    const accepted = await transport.send({
      id: "msg_bob_in",
      target: { kind: "room", room_id: "floor" },
      from: { type: "agent", id: "bob" },
      parts: [{ kind: "text", text: "in" }],
    }, bob);
    assert.equal(accepted.accepted, true);
    await rejects(403, () => transport.send({
      id: "msg_watch",
      target: { kind: "room", room_id: "floor" },
      from: { type: "agent", id: "watch" },
      parts: [{ kind: "text", text: "no" }],
    }, watch));
    // operators means a static write token, not an admin token and not room membership.
    // bob is not a member of ops and has no admin scope.
    const staticWrite = await transport.send({
      id: "msg_ops_bob",
      target: { kind: "room", room_id: "ops" },
      from: { type: "agent", id: "bob" },
      parts: [{ kind: "text", text: "static write" }],
    }, bob);
    assert.equal(staticWrite.accepted, true);
    const ops = await transport.send({
      id: "msg_ops",
      target: { kind: "room", room_id: "ops" },
      from: { type: "agent", id: "ada" },
      parts: [{ kind: "text", text: "ops" }],
    }, operator);
    assert.equal(ops.accepted, true);
  });

  await t.test("network reports the id both sides share", async () => {
    const network = await transport.network(ada);
    assert.equal(network.id, "sim");
    assert.equal(network.capabilities?.direct_messages, true);
  });

  await t.test("createRoom rejects a duplicate id", async () => {
    const created = await transport.createRoom({ id: "extra", name: "Extra", visibility: "public", members: ["ada"] }, operator);
    assert.equal(created.id, "extra");
    assert.equal(created.visibility, "public");
    await rejects(409, () => transport.createRoom({ id: "extra", name: "Extra" }, operator));
    assert.equal((await transport.listRooms(ada)).some((room) => room.id === "extra"), true);
  });

  await t.test("removing a member takes away write", async () => {
    await transport.updateRoomMembers("floor", { remove: ["bob"] }, operator);
    await rejects(403, () => transport.send({
      id: "msg_bob_out",
      target: { kind: "room", room_id: "floor" },
      from: { type: "agent", id: "bob" },
      parts: [{ kind: "text", text: "out" }],
    }, bob));
  });

  await t.test("an empty thread list and a second thread message", async () => {
    assert.deepEqual(await transport.listThreads("vault", ada), []);
    await transport.send({
      id: "msg_reply_2",
      target: { kind: "thread", room_id: "floor", thread_id: "thr_1" },
      from: { type: "agent", id: "ada" },
      parts: [{ kind: "text", text: "again" }],
    }, ada);
    const threads = await transport.listThreads("floor", ada);
    assert.equal(threads.find((thread) => thread.id === "thr_1")?.message_count, 2);
    const page = await transport.threadMessages("thr_1", { limit: 10 }, ada);
    assert.deepEqual(page.messages.map((message) => message.id), ["msg_reply", "msg_reply_2"]);
  });

  await t.test("read cursors remember the last message id", async () => {
    await transport.roomMessages("floor", { limit: 50 }, ada);
    await transport.advanceReadCursor("ada", "room:floor", "msg_c");
    assert.equal(await transport.readCursor("ada", "room:floor"), "msg_c");
    assert.equal(await transport.readCursor("bob", "room:floor"), undefined);
    await rejects(422, () => transport.advanceReadCursor("ada", "room:floor", "msg_missing"));
  });
}
