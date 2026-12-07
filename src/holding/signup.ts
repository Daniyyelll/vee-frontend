/**
 * The launch list: `POST /wp-json/vee/v1/launch-signups` (Vee Core). Guests have
 * no session and no nonce; the server guards the route itself (holding page on,
 * honeypot, rate limit, validation) and answers the same for a new and a known
 * address, so the list cannot be probed.
 */

const GENERIC = "We couldn’t add you just now. Please try again in a moment.";

/** Refusals Vee Core words itself; any other text (5xx, PHP) is never shown. */
const OWN_MESSAGES = new Set([
  "vee_invalid_email",
  "vee_consent_required",
  "vee_rate_limited",
  "vee_signups_closed",
]);

export class SignupError extends Error {}

export async function joinLaunchList(
  email: string,
  consent: boolean,
  website: string,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch("/wp-json/vee/v1/launch-signups", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, consent, website }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new SignupError(GENERIC);
  }
  if (response.ok) return;
  let body: { code?: unknown; message?: unknown } = {};
  try {
    body = await response.json();
  } catch {
    // not JSON: the generic message below
  }
  throw new SignupError(
    typeof body.code === "string" &&
      OWN_MESSAGES.has(body.code) &&
      typeof body.message === "string"
      ? body.message
      : GENERIC,
  );
}
