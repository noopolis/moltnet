/**
 * Last-read message id for one actor and one target (`room:id`, `thread:id`, `dm:id`).
 * The node stores this in the CLI, not in HTTP, so both transports keep it here.
 */
export class ReadCursors {
  private readonly cursors = new Map<string, string>();

  get(actorId: string, target: string): string | undefined {
    return this.cursors.get(`${actorId}\n${target}`);
  }

  set(actorId: string, target: string, messageId: string): void {
    this.cursors.set(`${actorId}\n${target}`, messageId);
  }
}
