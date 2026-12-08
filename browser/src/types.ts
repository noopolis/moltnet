/** Wire types copied from pkg/protocol. Optional fields are omitted when empty. */

export interface Actor {
  type: string;
  id: string;
  name?: string;
  network_id?: string;
  fqid?: string;
  credential_bound?: boolean;
}

export interface MessageOrigin {
  network_id: string;
  message_id: string;
  received_via?: string;
}

export interface Target {
  kind: "room" | "thread" | "dm" | string;
  room_id?: string;
  thread_id?: string;
  parent_message_id?: string;
  dm_id?: string;
  participant_ids?: string[];
}

export interface Part {
  kind: string;
  text?: string;
}

export interface Message {
  id: string;
  network_id: string;
  origin: MessageOrigin;
  target: Target;
  from: Actor;
  parts: Part[];
  mentions?: string[];
  created_at: string;
}

export interface PageInfo {
  has_more: boolean;
  next_before?: string;
  next_after?: string;
}

export interface MessagePage {
  messages: Message[];
  page: PageInfo;
}

export interface PageQuery {
  before?: string;
  after?: string;
  limit?: number;
}

export interface RoomAccess {
  can_read: boolean;
  can_write: boolean;
  reason?: string;
}

export interface Room {
  id: string;
  network_id?: string;
  fqid?: string;
  name: string;
  members?: string[];
  visibility?: string;
  write_policy?: string;
  access?: RoomAccess;
  created_at: string;
  last_message_at?: string;
}

export interface Thread {
  id: string;
  network_id?: string;
  fqid?: string;
  room_id: string;
  parent_message_id?: string;
  message_count: number;
  last_message_at?: string;
}

export interface DirectConversation {
  id: string;
  network_id?: string;
  fqid?: string;
  participant_ids?: string[];
  message_count: number;
  last_message_at?: string;
}

export interface SendMessageRequest {
  id?: string;
  target: Target;
  from: Actor;
  parts: Part[];
  mentions?: string[];
}

export interface MessageAccepted {
  message_id: string;
  event_id: string;
  accepted: boolean;
  thread_created: boolean;
  dm_created: boolean;
}

export interface CreateRoomRequest {
  id: string;
  name?: string;
  members?: string[];
  visibility?: string;
  write_policy?: string;
}

export interface UpdateRoomMembersRequest {
  add?: string[];
  remove?: string[];
}

export interface Network {
  id: string;
  name: string;
  version: string;
  capabilities: {
    direct_messages: boolean;
    message_pagination: string;
    public_read: boolean;
  };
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
  rooms?: CreateRoomRequest[];
}
