import { ReadCursors } from "./cursors.js";
import { moltnetError } from "./errors.js";
import { eventIdForMessage, newMessageId } from "./ids.js";
import { pageMessages } from "./page.js";
import type { MoltnetTransport } from "./transport.js";
import type {
  Actor,
  CallOptions,
  CreateRoomRequest,
  DirectConversation,
  MemoryOptions,
  Message,
  MessageAccepted,
  Room,
  SendMessageRequest,
  Target,
  Thread,
  TokenConfig,
} from "./types.js";

interface Claims {
  scopes: Set<string>;
  agents?: Set<string>;
}

function sorted(values: string[] | undefined): string[] {
  return [...new Set((values ?? []).map((value) => value.trim()).filter(Boolean))].sort();
}

function claimsFor(token: TokenConfig): Claims {
  return { scopes: new Set(token.scopes), agents: token.agents ? new Set(token.agents) : undefined };
}

function stamp(): string {
  return new Date().toISOString();
}

/** Rooms, threads, DMs, and permissions kept in memory. No network. */
export function memoryTransport(options: MemoryOptions): MoltnetTransport {
  const networkId = options.networkId;
  const tokens = new Map(options.tokens.map((token) => [token.value, claimsFor(token)]));
  const rooms = new Map<string, Room>();
  const threads = new Map<string, Thread>();
  const dms = new Map<string, DirectConversation>();
  const messages: Message[] = [];
  const cursors = new ReadCursors();
  const publicRead = options.publicRead === true;
  let clock = Date.parse("2026-01-01T00:00:00.000Z");

  function now(): string {
    clock += 1;
    return new Date(clock).toISOString();
  }

  function auth(options: CallOptions | undefined, scope: string): Claims {
    const claims = tokens.get(options?.token ?? "");
    if (!claims) throw moltnetError(401, "unauthorized");
    if (!claims.scopes.has(scope) && !(scope === "observe" && claims.scopes.has("admin"))) {
      throw moltnetError(403, "forbidden");
    }
    return claims;
  }

  function operator(claims: Claims): boolean {
    return claims.scopes.has("admin") && claims.scopes.has("write");
  }

  function allowsAgent(claims: Claims, agentId: string): boolean {
    return claims.agents === undefined || claims.agents.has(agentId);
  }

  function actor(from: Actor, claims: Claims): Actor {
    const id = from.id.trim();
    if (!id || from.type !== "agent") throw moltnetError(422, "from must be an agent");
    if (!allowsAgent(claims, id)) throw moltnetError(403, `agent ${JSON.stringify(id)} is not allowed for this token`);
    const bound = claims.agents?.size === 1 && claims.agents.has(id);
    return { type: "agent", id, network_id: networkId, fqid: `molt://${networkId}/agents/${id}`, ...(bound ? { credential_bound: true } : {}) };
  }

  function roomView(room: Room, claims: Claims): Room {
    const member = (room.members ?? []).some((memberId) => allowsAgent(claims, memberId) && claims.agents !== undefined);
    const canRead = operator(claims) || room.visibility === "public" || member || (publicRead && room.visibility === "public");
    if (!canRead && claims.agents !== undefined) throw moltnetError(403, "forbidden");
    if (!canRead && !operator(claims) && !publicRead) throw moltnetError(403, "forbidden");
    const policy = room.write_policy ?? "members";
    const canWrite = operator(claims) || (policy === "operators" ? claims.scopes.has("write") : member || (room.members ?? []).includes([...(claims.agents ?? [])][0] ?? ""));
    return {
      ...room,
      access: { can_read: true, can_write: canWrite, reason: `${room.visibility}/${policy}-write` },
    };
  }

  function requireRoom(roomId: string, claims: Claims): Room {
    const room = rooms.get(roomId);
    if (!room) throw moltnetError(404, "room not found");
    return roomView(room, claims);
  }

  function canWrite(room: Room, claims: Claims, agentId: string): boolean {
    if (operator(claims)) return true;
    if ((room.write_policy ?? "members") === "operators") return claims.scopes.has("write");
    return (room.members ?? []).includes(agentId);
  }

  function accept(message: Message, created: { thread?: boolean; dm?: boolean }): MessageAccepted {
    return {
      message_id: message.id,
      event_id: "",
      accepted: true,
      thread_created: created.thread === true,
      dm_created: created.dm === true,
    };
  }

  async function finish(message: Message, created: { thread?: boolean; dm?: boolean }): Promise<MessageAccepted> {
    const result = accept(message, created);
    result.event_id = await eventIdForMessage(message.id);
    return result;
  }

  function append(message: Message): void {
    messages.push(message);
    if (message.target.kind === "room" && message.target.room_id) {
      const room = rooms.get(message.target.room_id);
      if (room) room.last_message_at = message.created_at;
    }
  }

  const transport: MoltnetTransport = {
    cursors,
    async network(call) {
      auth(call, "observe");
      return {
        id: networkId,
        name: options.networkName ?? networkId,
        version: options.version ?? "moltnet.v1",
        capabilities: {
          direct_messages: true,
          human_ingress: false,
          message_pagination: "before_after",
          pairings: false,
          public_read: publicRead,
        },
      };
    },
    async createRoom(body, call) {
      const claims = auth(call, "admin");
      if (!claims.scopes.has("write")) throw moltnetError(403, "forbidden");
      if (rooms.has(body.id)) throw moltnetError(409, "room exists");
      const room: Room = {
        id: body.id,
        network_id: networkId,
        fqid: `molt://${networkId}/rooms/${body.id}`,
        name: body.name?.trim() || body.id,
        members: sorted(body.members),
        visibility: body.visibility === "public" ? "public" : "private",
        write_policy: body.write_policy === "registered_agents" || body.write_policy === "operators" ? body.write_policy : "members",
        created_at: now(),
      };
      rooms.set(room.id, room);
      return roomView(room, claims);
    },
    async updateRoomMembers(roomId, body, call) {
      const claims = auth(call, "admin");
      const room = rooms.get(roomId);
      if (!room) throw moltnetError(404, "room not found");
      const next = new Set(room.members ?? []);
      for (const id of body.remove ?? []) next.delete(id);
      for (const id of body.add ?? []) next.add(id);
      room.members = sorted([...next]);
      const view = roomView(room, claims);
      delete view.last_message_at;
      return view;
    },
    async listRooms(call) {
      const claims = auth(call, "observe");
      return [...rooms.values()].flatMap((room) => {
        try {
          return [roomView(room, claims)];
        } catch {
          return [];
        }
      });
    },
    async send(body, call) {
      const claims = auth(call, "write");
      const from = actor(body.from, claims);
      const id = body.id?.trim() || newMessageId();
      const prior = messages.find((message) => message.id === id);
      if (prior) return finish(prior, {});
      const target = normalizeTarget(body.target, from.id);
      if (target.kind === "room" || target.kind === "thread") {
        const room = requireRoom(target.room_id ?? "", claims);
        if (!canWrite(room, claims, from.id)) throw moltnetError(403, "forbidden");
      }
      const created = placeTarget(target, from.id);
      const message: Message = {
        id,
        network_id: networkId,
        origin: { network_id: networkId, message_id: id },
        target,
        from,
        parts: body.parts.map((part) => ({ kind: part.kind, ...(part.text === undefined ? {} : { text: part.text }) })),
        created_at: now(),
      };
      append(message);
      touch(target, message.created_at, created);
      return finish(message, created);
    },
    async roomMessages(roomId, page, call) {
      const claims = auth(call, "observe");
      requireRoom(roomId, claims);
      return pageMessages(messages.filter((message) => message.target.kind === "room" && message.target.room_id === roomId), page);
    },
    async threadMessages(threadId, page, call) {
      auth(call, "observe");
      const thread = threads.get(threadId);
      if (!thread) throw moltnetError(404, "thread not found");
      requireRoom(thread.room_id, auth(call, "observe"));
      return pageMessages(messages.filter((message) => message.target.thread_id === threadId), page);
    },
    async listThreads(roomId, call) {
      const claims = auth(call, "observe");
      requireRoom(roomId, claims);
      return [...threads.values()].filter((thread) => thread.room_id === roomId);
    },
    async dmMessages(dmId, page, call) {
      const claims = auth(call, "observe");
      const dm = dms.get(dmId);
      if (!dm) throw moltnetError(404, "dm not found");
      if (claims.agents && !(dm.participant_ids ?? []).some((id) => claims.agents!.has(id))) throw moltnetError(403, "forbidden");
      return pageMessages(messages.filter((message) => message.target.dm_id === dmId), page);
    },
    async listDms(call) {
      const claims = auth(call, "observe");
      return [...dms.values()].filter((dm) => !claims.agents || (dm.participant_ids ?? []).some((id) => claims.agents!.has(id)));
    },
    async readCursor(actorId, target) {
      return cursors.get(actorId, target);
    },
    async advanceReadCursor(actorId, target, messageId) {
      const known = messages.some((message) => message.id === messageId);
      if (!known) throw moltnetError(422, "invalid cursor");
      cursors.set(actorId, target, messageId);
    },
  };

  function normalizeTarget(target: Target, senderId: string): Target {
    if (target.kind === "dm") {
      const participants = sorted([...(target.participant_ids ?? []), senderId]);
      if (!target.dm_id || participants.length < 2) throw moltnetError(422, "dm needs an id and two participants");
      if (!participants.includes(senderId)) throw moltnetError(403, "forbidden");
      return { kind: "dm", dm_id: target.dm_id, participant_ids: participants };
    }
    if (target.kind === "thread") {
      if (!target.thread_id || !target.room_id) throw moltnetError(422, "thread needs thread_id and room_id");
      return { kind: "thread", room_id: target.room_id, thread_id: target.thread_id, ...(target.parent_message_id ? { parent_message_id: target.parent_message_id } : {}) };
    }
    if (target.kind !== "room" || !target.room_id) throw moltnetError(422, "room_id is required");
    return { kind: "room", room_id: target.room_id };
  }

  function placeTarget(target: Target, senderId: string): { thread?: boolean; dm?: boolean } {
    if (target.kind === "thread") {
      if (threads.has(target.thread_id!)) return {};
      threads.set(target.thread_id!, {
        id: target.thread_id!,
        network_id: networkId,
        fqid: `molt://${networkId}/threads/${target.thread_id}`,
        room_id: target.room_id!,
        ...(target.parent_message_id ? { parent_message_id: target.parent_message_id } : {}),
        message_count: 0,
      });
      return { thread: true };
    }
    if (target.kind === "dm") {
      if (dms.has(target.dm_id!)) return {};
      dms.set(target.dm_id!, {
        id: target.dm_id!,
        network_id: networkId,
        fqid: `molt://${networkId}/dms/${target.dm_id}`,
        participant_ids: target.participant_ids,
        message_count: 0,
      });
      return { dm: true };
    }
    void senderId;
    return {};
  }

  function touch(target: Target, at: string, created: { thread?: boolean; dm?: boolean }): void {
    void created;
    if (target.kind === "thread") {
      const thread = threads.get(target.thread_id!);
      if (!thread) return;
      thread.message_count += 1;
      thread.last_message_at = at;
    }
    if (target.kind === "dm") {
      const dm = dms.get(target.dm_id!);
      if (!dm) return;
      dm.message_count += 1;
      dm.last_message_at = at;
    }
  }

  for (const room of options.rooms ?? []) {
    rooms.set(room.id, {
      id: room.id,
      network_id: networkId,
      fqid: `molt://${networkId}/rooms/${room.id}`,
      name: room.name ?? room.id,
      members: sorted(room.members),
      visibility: room.visibility === "public" ? "public" : "private",
      write_policy: room.write_policy === "operators" || room.write_policy === "registered_agents" ? room.write_policy : "members",
      created_at: stamp(),
    });
  }

  return transport;
}
