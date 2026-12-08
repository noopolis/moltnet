// Generated from pkg/protocol by go run ./browser/cmd/genwire. Do not edit.

export interface Actor {
  type: string;
  id: string;
  name?: string;
  network_id?: string;
  fqid?: string;
  credential_bound?: boolean;
}

export interface ConsoleViewer {
  kind: string;
  id?: string;
}

export interface CreateRoomRequest {
  id: string;
  name?: string;
  members?: string[];
  visibility?: string;
  write_policy?: string;
  federation?: RoomFederation;
  credential?: string;
}

export interface DirectConversation {
  id: string;
  network_id?: string;
  fqid?: string;
  participant_ids?: string[];
  message_count: number;
  last_message_at?: string;
}

export interface Message {
  id: string;
  network_id: string;
  origin?: MessageOrigin;
  target: Target;
  from: Actor;
  parts: Part[];
  mentions?: string[];
  created_at: string;
}

export interface MessageAccepted {
  message_id: string;
  event_id: string;
  accepted: boolean;
  thread_created: boolean;
  dm_created: boolean;
  unresolved_mentions?: string[];
  receipt?: SignedRoomReceipt;
}

export interface MessageOrigin {
  claimed_author?: Actor;
  claimed_network_id?: string;
  claimed_message_id?: string;
  claimed_discovery_network_id?: string;
  network_id: string;
  message_id: string;
  received_via?: string;
}

export interface MessagePage {
  messages: Message[];
  page: PageInfo;
}

export interface Network {
  id: string;
  name: string;
  version: string;
  protocols?: NetworkProtocols;
  capabilities?: NetworkCapabilities;
  console?: NetworkConsole;
  warnings?: NetworkWarning[];
  identity?: NetworkIdentity;
}

export interface NetworkCapabilities {
  event_stream?: string;
  attachment_protocol?: string;
  public_read: boolean;
  agent_registration?: string;
  debug_events?: boolean;
  human_ingress: boolean;
  direct_messages: boolean;
  message_pagination?: string;
  pairings: boolean;
}

export interface NetworkConsole {
  can_follow: boolean;
  can_send_human: boolean;
  viewer: ConsoleViewer;
  can_read_pairings: boolean;
  can_read_dms: boolean;
  can_connect_agent: boolean;
}

export interface NetworkIdentity {
  algorithm: string;
  public_key: string;
  fingerprint: string;
}

export interface NetworkProtocols {
  http?: string[];
  attach?: string[];
  pair?: string[];
}

export interface NetworkWarning {
  severity: string;
  code: string;
  message: string;
  action?: string;
  docs_url?: string;
}

export interface PageInfo {
  has_more: boolean;
  next_before?: string;
  next_after?: string;
}

export interface Part {
  kind: string;
  text?: string;
  media_type?: string;
  url?: string;
  filename?: string;
  data?: Record<string, unknown>;
}

export interface Room {
  follow?: RoomFollow;
  id: string;
  network_id?: string;
  fqid?: string;
  name: string;
  members?: string[];
  visibility?: string;
  write_policy?: string;
  federation?: RoomFederation;
  access?: RoomAccess;
  created_at: string;
  last_message_at?: string;
}

export interface RoomAccess {
  can_read: boolean;
  can_write: boolean;
  reason?: string;
}

export interface RoomFederation {
  Mode: string;
  Pairings: string[];
}

export interface RoomFollow {
  id: string;
  remote_base_url: string;
  remote_room_id: string;
}

export interface SendMessageRequest {
  id?: string;
  origin?: MessageOrigin;
  target: Target;
  from: Actor;
  parts: Part[];
  mentions?: string[];
  cause_event_ids?: string[];
  envelope?: SignedEnvelope;
  receipt?: SignedRoomReceipt;
}

export interface SignedEnvelope {
  envelope: string;
  public_key: string;
  signature: string;
}

export interface SignedRoomReceipt {
  receipt: string;
  signature: string;
}

export interface Target {
  kind: string;
  room_id?: string;
  thread_id?: string;
  parent_message_id?: string;
  dm_id?: string;
  participant_ids?: string[];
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

export interface UpdateRoomMembersRequest {
  add?: string[];
  remove?: string[];
}

