/** Local options. Wire shapes live in wire.gen.ts, generated from pkg/protocol. */

export type {
  Actor,
  CreateRoomRequest,
  DirectConversation,
  Message,
  MessageAccepted,
  MessageOrigin,
  MessagePage,
  Network,
  PageInfo,
  Part,
  Room,
  RoomAccess,
  SendMessageRequest,
  Target,
  Thread,
  UpdateRoomMembersRequest,
} from "./wire.gen.js";

export interface PageQuery {
  before?: string;
  after?: string;
  limit?: number;
}

export interface CallOptions {
  token?: string;
}

export interface TokenConfig {
  value: string;
  scopes: Array<"observe" | "write" | "admin" | "attach" | "pair">;
  /** When set, the token may only act as these agent ids. */
  agents?: string[];
}

export interface MemoryOptions {
  networkId: string;
  networkName?: string;
  version?: string;
  publicRead?: boolean;
  tokens: TokenConfig[];
  rooms?: import("./wire.gen.js").CreateRoomRequest[];
}
