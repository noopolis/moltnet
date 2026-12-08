import { moltnetError } from "./errors.ts";
import type { Message, MessagePage, PageQuery } from "./types.ts";

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;

function assertCursor(value: string, label: string): void {
  if (!ID_PATTERN.test(value)) throw moltnetError(422, `${label} id must match [A-Za-z0-9][A-Za-z0-9._:-]{0,127}`);
}

/**
 * Same window as the node's message pages.
 * No cursor: the newest `limit` messages, oldest of that window first.
 * `before` walks older. `after` walks newer. The HTTP default limit is 100.
 */
export function pageMessages(messages: Message[], page: PageQuery = {}): MessagePage {
  const before = page.before?.trim() ?? "";
  const after = page.after?.trim() ?? "";
  if (before && after) throw moltnetError(422, "before and after cannot both be set");
  if (before) assertCursor(before, "before");
  if (after) assertCursor(after, "after");
  const limit = page.limit === undefined || page.limit <= 0 ? 100 : Math.min(page.limit, 500);

  if (!before && !after) {
    if (messages.length <= limit) return { messages: [...messages], page: { has_more: false } };
    const selected = messages.slice(messages.length - limit);
    return { messages: selected, page: { has_more: true, next_before: selected[0]!.id } };
  }

  if (after) {
    const index = messages.findIndex((message) => message.id === after);
    if (index < 0) throw moltnetError(422, "invalid cursor");
    const start = index + 1;
    const selected = messages.slice(start, start + limit);
    const info: MessagePage["page"] = { has_more: start + selected.length < messages.length };
    if (info.has_more && selected.length > 0) info.next_after = selected[selected.length - 1]!.id;
    if (start > 0 && selected.length > 0) info.next_before = selected[0]!.id;
    return { messages: selected, page: info };
  }

  const end = messages.findIndex((message) => message.id === before);
  if (end < 0) throw moltnetError(422, "invalid cursor");
  const start = Math.max(0, end - limit);
  const selected = messages.slice(start, end);
  const info: MessagePage["page"] = { has_more: start > 0 };
  if (start > 0 && selected.length > 0) info.next_before = selected[0]!.id;
  if (end < messages.length && selected.length > 0) info.next_after = selected[selected.length - 1]!.id;
  return { messages: selected, page: info };
}
