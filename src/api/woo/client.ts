// Transport for the Store API (ARCHITECTURE.md D3/D4): same-origin cookies,
// the rotating `Nonce` header for writes, timeouts, and WooCommerce error
// codes turned into messages a shopper can act on.

import { ApiError } from "../client";
import { SERVICE_AREA_MESSAGE } from "./delivery";
import { htmlToText } from "./text";

const BASE = "/wp-json";
const CART_PATH = "/wc/store/v1/cart";
const BATCH_PATH = "/wc/store/v1/batch";
// Batch.php rejects more than 25 sub-requests.
const BATCH_LIMIT = 25;
const NONCE_ERRORS = new Set([
  "woocommerce_rest_missing_nonce",
  "woocommerce_rest_invalid_nonce",
]);
const MESSAGES: Record<string, string> = {
  woocommerce_rest_invalid_shipping_option: SERVICE_AREA_MESSAGE,
  // WooCommerce's own text embeds escaped price HTML.
  woocommerce_rest_checkout_total_mismatch:
    "Your total changed while you were checking out. Please review it and place your order again.",
};

/** An ApiError that also carries WooCommerce's error code. */
export class WooApiError extends ApiError {
  constructor(
    message: string,
    status: number,
    public code: string,
  ) {
    super(message, status);
    this.name = "WooApiError";
  }
}

type Method = "GET" | "POST" | "PUT" | "DELETE";
type Options = {
  method?: Method;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
};
export type WooSubRequest = {
  path: string;
  method?: Exclude<Method, "GET">;
  body?: unknown;
};
export type WooSubResponse = { status: number; body: unknown };

// The latest nonce WooCommerce sent. It rotates on every response, and lives
// only in memory: after a reload the first write fetches a new one.
let nonce: string | null = null;

/** Forget the nonce, e.g. between tests. */
export function resetWooSession(): void {
  nonce = null;
}

export async function wooRequest<T>(
  path: string,
  options: Options = {},
): Promise<T> {
  const write = (options.method ?? "GET") !== "GET";
  if (write && !nonce) await renewNonce(options.signal);
  try {
    return await send<T>(path, options, write);
  } catch (error) {
    if (!write || !isNonceError(error)) throw error;
    await renewNonce(options.signal);
    return send<T>(path, options, write);
  }
}

/** Sends cart changes as Store API batches; each sub-request needs a nonce. */
export async function wooBatch(
  requests: WooSubRequest[],
  signal?: AbortSignal,
): Promise<WooSubResponse[]> {
  const responses: WooSubResponse[] = [];
  for (let start = 0; start < requests.length; start += BATCH_LIMIT) {
    const chunk = requests.slice(start, start + BATCH_LIMIT);
    responses.push(...(await sendBatch(chunk, signal)));
  }
  return responses;
}

async function sendBatch(
  chunk: WooSubRequest[],
  signal: AbortSignal | undefined,
  retried = false,
): Promise<WooSubResponse[]> {
  if (!nonce) await renewNonce(signal);
  const body = {
    requests: chunk.map((request) => ({
      ...request,
      method: request.method ?? "POST",
      headers: { Nonce: nonce },
    })),
  };
  const { responses } = await send<{ responses: WooSubResponse[] }>(
    BATCH_PATH,
    { method: "POST", body, signal },
    true,
  );
  if (retried || !responses.some(isNonceRejection)) return responses;
  await renewNonce(signal);
  return sendBatch(chunk, signal, true);
}

async function renewNonce(signal?: AbortSignal): Promise<void> {
  nonce = null;
  await send(CART_PATH, { signal }, false);
}

function isNonceError(error: unknown): boolean {
  return error instanceof WooApiError && NONCE_ERRORS.has(error.code);
}

function isNonceRejection(response: WooSubResponse): boolean {
  const code = (response.body as { code?: unknown } | null)?.code;
  return typeof code === "string" && NONCE_ERRORS.has(code);
}

async function send<T>(path: string, options: Options, write: boolean) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.signal?.aborted) controller.abort();
  const timer = setTimeout(abort, options.timeoutMs ?? 15000);
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (options.body !== undefined)
      headers["Content-Type"] = "application/json";
    if (write && nonce) headers.Nonce = nonce;
    const response = await fetch(`${BASE}${path}`, {
      method: options.method ?? "GET",
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "same-origin",
      signal: controller.signal,
    });
    nonce = response.headers.get("Nonce") ?? nonce;
    const body: unknown = await response.json().catch(() => undefined);
    if (!response.ok) throw toWooError(body, response.status);
    if (body === undefined) {
      throw new ApiError(
        "The store returned an unexpected response. Please try again.",
      );
    }
    return body as T;
  } catch (error) {
    if (options.signal?.aborted)
      throw new DOMException("Request cancelled", "AbortError");
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      controller.signal.aborted
        ? "The request took too long. Please try again."
        : "We couldn\u2019t connect to the store. Check your connection and try again.",
    );
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", abort);
  }
}

/** Turns a Store API error body into the message a shopper should see. */
export function toWooError(body: unknown, status: number): WooApiError {
  const data = (body ?? {}) as { code?: unknown; message?: unknown };
  const code = typeof data.code === "string" ? data.code : "";
  // 5xx messages can carry internal details (e.g. a PHP exception), so
  // shoppers only ever get the generic text for them.
  const serverMessage =
    status < 500 && typeof data.message === "string"
      ? htmlToText(data.message)
      : "";
  const message =
    MESSAGES[code] ??
    (serverMessage ||
      (status >= 500
        ? "The store is temporarily unavailable. Please try again."
        : "This request could not be completed. Please try again."));
  return new WooApiError(message, status, code);
}
