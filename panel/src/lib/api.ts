/**
 * The panel's only door to the Host. Every call is same-origin (`/api/...`), so the HttpOnly session cookie rides
 * along by itself; the Host answers errors as { code, message, fields? }.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }

  get isUnauthenticated() {
    return this.status === 401;
  }
}

const fallbackMessages: Record<number, string> = {
  400: "Check the highlighted fields.",
  401: "Sign in to continue.",
  403: "Your role can't do this.",
  404: "That doesn't exist any more.",
  409: "That conflicts with something that changed meanwhile.",
  423: "This account is locked for a few minutes.",
  429: "Too many attempts. Wait a minute and try again.",
  500: "Something went wrong on the server.",
  502: "The server isn't reachable right now.",
  503: "The server isn't ready yet.",
};

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export async function api<T>(
  path: string,
  options: { method?: Method; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const { method = "GET", body, signal } = options;

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      credentials: "same-origin",
      headers: body === undefined ? { Accept: "application/json" } : { "Content-Type": "application/json", Accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(0, "network", "Can't reach the server. Check your connection and try again.");
  }

  return read<T>(response);
}

/**
 * A form with files (a broadcast's picture, a channel post's cover), sent as multipart. The browser sets the boundary,
 * so no Content-Type header here.
 */
export async function upload<T>(path: string, form: FormData, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: "POST",
      signal,
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      body: form,
      cache: "no-store",
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(0, "network", "Can't reach the server. Check your connection and try again.");
  }
  return read<T>(response);
}

async function read<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  if (response.status === 413) throw new ApiError(413, "too_large", "That file is too big to upload.");

  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    throw new ApiError(
      response.status,
      typeof data?.code === "string" ? data.code : "error",
      typeof data?.message === "string" ? data.message : (fallbackMessages[response.status] ?? "Something went wrong."),
      (data?.fields as Record<string, string> | undefined) ?? {},
      data ?? {},
    );
  }
  return data as T;
}

/** The message to show for any thrown value. */
export function errorMessage(error: unknown) {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}
