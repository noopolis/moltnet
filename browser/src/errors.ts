/** HTTP failure from either transport. `code` matches the node's error JSON. */
export class MoltnetError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "MoltnetError";
    this.status = status;
    this.code = code;
  }
}

export function moltnetError(status: number, message: string): MoltnetError {
  const code =
    status === 400 ? "bad_request"
    : status === 401 ? "unauthorized"
    : status === 403 ? "forbidden"
    : status === 404 ? "not_found"
    : status === 409 ? "conflict"
    : status === 422 ? "unprocessable_entity"
    : "internal_error";
  return new MoltnetError(status, code, message);
}
