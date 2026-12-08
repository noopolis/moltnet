import { ReadCursors } from "./cursors.js";
import { MoltnetError, moltnetError } from "./errors.js";
import { pageMessages } from "./page.js";
import type { MoltnetTransport } from "./transport.js";
import type {
  CallOptions,
  CreateRoomRequest,
  DirectConversation,
  Message,
  MessageAccepted,
  MessagePage,
  Network,
  PageQuery,
  Room,
  SendMessageRequest,
  Thread,
  UpdateRoomMembersRequest,
} from "./types.js";

export interface HttpTransportOptions {
  baseUrl: string;
  fetch?: typeof fetch;
}

function query(page: PageQuery | undefined): string {
  const params = new URLSearchParams();
  if (page?.before) params.set("before", page.before);
  if (page?.after) params.set("after", page.after);
  if (page?.limit !== undefined) params.set("limit", String(page.limit));
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Same calls as the memory transport, over a node's HTTP JSON API. */
export function httpTransport(options: HttpTransportOptions): MoltnetTransport {
  const base = options.baseUrl.replace(/\/$/u, "");
  const fetchImpl = options.fetch ?? fetch;
  const cursors = new ReadCursors();
  const seen = new Map<string, Message[]>();

  async function call<T>(method: string, path: string, token: string | undefined, body?: unknown, ok?: number): Promise<T> {
    const response = await fetchImpl(`${base}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const payload = await response.json().catch(() => ({})) as { error?: string; code?: string };
    if (!response.ok || (ok !== undefined && response.status !== ok)) {
      throw new MoltnetError(response.status, payload.code ?? "internal_error", payload.error ?? response.statusText);
    }
    return payload as T;
  }

  function remember(key: string, page: MessagePage): MessagePage {
    const prior = seen.get(key) ?? [];
    for (const message of page.messages) {
      if (!prior.some((item) => item.id === message.id)) prior.push(message);
    }
    prior.sort((left, right) => left.created_at.localeCompare(right.created_at) || left.id.localeCompare(right.id));
    seen.set(key, prior);
    return { messages: page.messages ?? [], page: page.page };
  }

  async function messages(path: string, key: string, page: PageQuery | undefined, callOptions?: CallOptions): Promise<MessagePage> {
    const result = await call<MessagePage>("GET", `${path}${query(page)}`, callOptions?.token);
    return remember(key, { messages: result.messages ?? [], page: result.page ?? { has_more: false } });
  }

  return {
    cursors,
    network: (callOptions) => call<Network>("GET", "/v1/network", callOptions?.token),
    createRoom: (body: CreateRoomRequest, callOptions) => call<Room>("POST", "/v1/rooms", callOptions?.token, body, 201),
    updateRoomMembers: (roomId, body: UpdateRoomMembersRequest, callOptions) =>
      call<Room>("PATCH", `/v1/rooms/${encodeURIComponent(roomId)}/members`, callOptions?.token, body),
    async listRooms(callOptions) {
      const page = await call<{ rooms?: Room[] }>("GET", "/v1/rooms?limit=500", callOptions?.token);
      return page.rooms ?? [];
    },
    send: (body: SendMessageRequest, callOptions) => call<MessageAccepted>("POST", "/v1/messages", callOptions?.token, body, 202),
    roomMessages: (roomId, page, callOptions) => messages(`/v1/rooms/${encodeURIComponent(roomId)}/messages`, `room:${roomId}`, page, callOptions),
    threadMessages: (threadId, page, callOptions) => messages(`/v1/threads/${encodeURIComponent(threadId)}/messages`, `thread:${threadId}`, page, callOptions),
    async listThreads(roomId, callOptions) {
      const page = await call<{ threads?: Thread[] }>("GET", `/v1/rooms/${encodeURIComponent(roomId)}/threads`, callOptions?.token);
      return page.threads ?? [];
    },
    dmMessages: (dmId, page, callOptions) => messages(`/v1/dms/${encodeURIComponent(dmId)}/messages`, `dm:${dmId}`, page, callOptions),
    async listDms(callOptions) {
      const page = await call<{ dms?: DirectConversation[] }>("GET", "/v1/dms?limit=500", callOptions?.token);
      return page.dms ?? [];
    },
    async readCursor(actorId, target) {
      return cursors.get(actorId, target);
    },
    async advanceReadCursor(actorId, target, messageId) {
      const history = seen.get(target) ?? [];
      if (!history.some((message) => message.id === messageId)) throw moltnetError(422, "invalid cursor");
      cursors.set(actorId, target, messageId);
    },
  };
}

/** Read the messages strictly after a stored cursor. Fetches with `after` on the node. */
export async function readSince(transport: MoltnetTransport, actorId: string, target: string, read: (page: PageQuery) => Promise<MessagePage>): Promise<MessagePage> {
  const after = await transport.readCursor(actorId, target);
  const page = await read(after ? { after, limit: 100 } : { limit: 100 });
  const fresh = pageMessages(page.messages, after ? { after, limit: 100 } : { limit: 100 });
  return after ? { messages: page.messages, page: page.page } : fresh;
}
