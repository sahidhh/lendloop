// HMAC-SHA256 over "<unix seconds>.<raw body>", hex encoded.
// Same format in both directions (Convex -> n8n and n8n -> Convex).

export const MAX_SKEW_SECONDS = 300;

async function key(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

export async function sign(secret: string, timestamp: string, body: string) {
  const mac = await crypto.subtle.sign(
    "HMAC",
    await key(secret),
    new TextEncoder().encode(`${timestamp}.${body}`),
  );
  return [...new Uint8Array(mac)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Returns null when valid, else the reason (logged, never sent to the caller).
export async function verify(
  secret: string | undefined,
  timestamp: string | null,
  signature: string | null,
  body: string,
): Promise<string | null> {
  if (!secret) return "secret not configured";
  if (!timestamp || !signature) return "missing signature headers";
  const ts = Number(timestamp);
  if (!Number.isInteger(ts)) return "bad timestamp";
  if (Math.abs(Date.now() / 1000 - ts) > MAX_SKEW_SECONDS) return "stale timestamp";
  const expected = await sign(secret, timestamp, body);
  return equal(expected, signature.replace(/^sha256=/, "")) ? null : "bad signature";
}
