function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function formatUuid(source: Uint8Array): string {
  const bytes = source.slice(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const text = hex(bytes);
  return `${text.slice(0, 8)}-${text.slice(8, 12)}-${text.slice(12, 16)}-${text.slice(16, 20)}-${text.slice(20)}`;
}

/** Same evt id the node derives from a message id (sha256, UUID version bits). */
export async function eventIdForMessage(messageId: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(messageId.trim())));
  return `evt_${formatUuid(digest)}`;
}

export function newMessageId(): string {
  return `msg_${formatUuid(crypto.getRandomValues(new Uint8Array(16)))}`;
}
