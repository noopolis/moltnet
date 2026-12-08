import { memoryTransport } from "./memory.js";
import type { MoltnetTransport } from "./transport.js";
import type { PageQuery, TokenConfig } from "./types.js";

export interface DiffTokens {
  operator: string;
  ada: string;
  bob: string;
  cara: string;
  watch: string;
}

const TIME_KEY = /^(created_at|last_message_at|received_at)$/u;
const DROP_KEY = /^(signature|fingerprint|introduced_by|local_mentions|room_seq|membership_epoch|access|federation)$/u;

/** Drop timestamps and node-only signature fields so the two backends can be compared. */
export function normalise(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalise);
  if (value === null || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    if (DROP_KEY.test(key)) continue;
    const item = (value as Record<string, unknown>)[key];
    out[key] = TIME_KEY.test(key) ? "<time>" : normalise(item);
  }
  return out;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let next = state;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

interface Step {
  name: string;
  run(transport: MoltnetTransport): Promise<unknown>;
}

function tokensOf(tokens: DiffTokens): TokenConfig[] {
  return [
    { value: tokens.operator, scopes: ["observe", "write", "admin"] },
    { value: tokens.ada, scopes: ["observe", "write"], agents: ["ada"] },
    { value: tokens.bob, scopes: ["observe", "write"], agents: ["bob"] },
    { value: tokens.cara, scopes: ["observe", "write"], agents: ["cara"] },
    { value: tokens.watch, scopes: ["observe"], agents: ["watch"] },
  ];
}

function pick<T>(random: () => number, values: T[]): T {
  return values[Math.floor(random() * values.length)]!;
}

/** One seeded script. Room ids are unique to the sequence so a shared node stays isolated. */
export function sequence(seed: number, index: number, tokens: DiffTokens): Step[] {
  const random = mulberry32(seed + index * 997);
  const room = `r${index}`;
  const vault = `v${index}`;
  const thread = `thr${index}`;
  const dm = `dm${index}`;
  const ada = { token: tokens.ada };
  const bob = { token: tokens.bob };
  const cara = { token: tokens.cara };
  const operator = { token: tokens.operator };
  const watch = { token: tokens.watch };
  const steps: Step[] = [
    { name: "create-public", run: (transport) => transport.createRoom({ id: room, name: room, visibility: "public", write_policy: "members", members: ["ada"] }, operator) },
    { name: "create-private", run: (transport) => transport.createRoom({ id: vault, name: vault, visibility: "private", write_policy: "members", members: ["ada"] }, operator) },
    { name: "list-bob", run: async (transport) => (await transport.listRooms(bob)).filter((item) => item.id === room || item.id === vault) },
    { name: "bob-denied", run: (transport) => transport.send({ id: `m${index}deny`, target: { kind: "room", room_id: room }, from: { type: "agent", id: "bob" }, parts: [{ kind: "text", text: "no" }] }, bob) },
    { name: "vault-denied", run: (transport) => transport.roomMessages(vault, { limit: 5 }, bob) },
    { name: "watch-denied", run: (transport) => transport.send({ id: `m${index}watch`, target: { kind: "room", room_id: room }, from: { type: "agent", id: "watch" }, parts: [{ kind: "text", text: "no" }] }, watch) },
  ];
  const sends = 1 + Math.floor(random() * 3);
  for (let nth = 0; nth < sends; nth += 1) {
    const id = `m${index}s${nth}`;
    steps.push({ name: `send-${nth}`, run: (transport) => transport.send({ id, target: { kind: "room", room_id: room }, from: { type: "agent", id: "ada" }, parts: [{ kind: "text", text: id }] }, ada) });
  }
  const page: PageQuery = random() < 0.5 ? { limit: 1 } : { limit: 2, before: `m${index}s${sends - 1}` };
  steps.push({ name: "read-room", run: (transport) => transport.roomMessages(room, page, ada) });
  if (random() < 0.7) {
    steps.push({ name: "thread", run: (transport) => transport.send({ id: `m${index}t`, target: { kind: "thread", room_id: room, thread_id: thread, parent_message_id: `m${index}s0` }, from: { type: "agent", id: "ada" }, parts: [{ kind: "text", text: "thread" }] }, ada) });
    steps.push({ name: "list-threads", run: (transport) => transport.listThreads(room, ada) });
    steps.push({ name: "read-thread", run: (transport) => transport.threadMessages(thread, { limit: 5 }, ada) });
  }
  if (random() < 0.7) {
    steps.push({ name: "dm", run: (transport) => transport.send({ id: `m${index}d`, target: { kind: "dm", dm_id: dm, participant_ids: ["ada", "bob"] }, from: { type: "agent", id: "ada" }, parts: [{ kind: "text", text: "dm" }] }, ada) });
    steps.push({ name: "read-dm", run: (transport) => transport.dmMessages(dm, { limit: 5 }, bob) });
    steps.push({ name: "dm-denied", run: (transport) => transport.dmMessages(dm, { limit: 5 }, cara) });
    steps.push({ name: "list-dms", run: async (transport) => (await transport.listDms(bob)).filter((item) => item.id === dm) });
  }
  if (random() < 0.8) {
    steps.push({ name: "join", run: (transport) => transport.updateRoomMembers(room, { add: ["bob"] }, operator) });
    steps.push({ name: "bob-send", run: (transport) => transport.send({ id: `m${index}bob`, target: { kind: "room", room_id: room }, from: { type: "agent", id: "bob" }, parts: [{ kind: "text", text: "in" }] }, bob) });
  }
  steps.push({
    name: "cursor",
    run: async (transport) => {
      const pageResult = await transport.roomMessages(room, { limit: 10 }, ada);
      const id = pageResult.messages.at(-1)?.id;
      if (id) await transport.advanceReadCursor("ada", `room:${room}`, id);
      return { cursor: await transport.readCursor("ada", `room:${room}`), count: pageResult.messages.length };
    },
  });
  steps.push({
    name: "network",
    run: async (transport) => {
      const network = await transport.network(ada);
      return { id: network.id, direct_messages: network.capabilities?.direct_messages ?? false };
    },
  });
  return steps;
}

async function runStep(step: Step, transport: MoltnetTransport): Promise<unknown> {
  try {
    return { ok: normalise(await step.run(transport)) };
  } catch (error) {
    const status = typeof error === "object" && error && "status" in error ? (error as { status: number }).status : 0;
    const code = typeof error === "object" && error && "code" in error ? (error as { code: string }).code : "";
    return { error: { status, code } };
  }
}

export async function compareSequence(seed: number, index: number, tokens: DiffTokens, node: MoltnetTransport): Promise<void> {
  const steps = sequence(seed, index, tokens);
  const memory = memoryTransport({ networkId: "sim", networkName: "Sim", tokens: tokensOf(tokens) });
  for (const step of steps) {
    const left = await runStep(step, memory);
    const right = await runStep(step, node);
    const a = JSON.stringify(left);
    const b = JSON.stringify(right);
    if (a !== b) throw new Error(`seed ${seed} sequence ${index} step ${step.name}\nmemory ${a}\nnode   ${b}`);
  }
}

export async function compareSequences(seed: number, count: number, tokens: DiffTokens, node: MoltnetTransport): Promise<void> {
  for (let index = 0; index < count; index += 1) await compareSequence(seed, index, tokens, node);
}
