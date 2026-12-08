import type { ReadCursors } from "./cursors.js";
import type {
  CallOptions,
  CreateRoomRequest,
  DirectConversation,
  MessageAccepted,
  MessagePage,
  Network,
  PageQuery,
  Room,
  SendMessageRequest,
  Thread,
  UpdateRoomMembersRequest,
} from "./types.js";

/**
 * One set of calls. `memoryTransport` keeps them in the tab.
 * `httpTransport` sends the same JSON to a node.
 */
export interface MoltnetTransport {
  readonly cursors: ReadCursors;
  network(options?: CallOptions): Promise<Network>;
  createRoom(body: CreateRoomRequest, options?: CallOptions): Promise<Room>;
  updateRoomMembers(roomId: string, body: UpdateRoomMembersRequest, options?: CallOptions): Promise<Room>;
  listRooms(options?: CallOptions): Promise<Room[]>;
  send(body: SendMessageRequest, options?: CallOptions): Promise<MessageAccepted>;
  roomMessages(roomId: string, page?: PageQuery, options?: CallOptions): Promise<MessagePage>;
  threadMessages(threadId: string, page?: PageQuery, options?: CallOptions): Promise<MessagePage>;
  listThreads(roomId: string, options?: CallOptions): Promise<Thread[]>;
  dmMessages(dmId: string, page?: PageQuery, options?: CallOptions): Promise<MessagePage>;
  listDms(options?: CallOptions): Promise<DirectConversation[]>;
  readCursor(actorId: string, target: string): Promise<string | undefined>;
  advanceReadCursor(actorId: string, target: string, messageId: string): Promise<void>;
}
