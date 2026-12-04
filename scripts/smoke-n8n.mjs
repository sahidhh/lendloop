// Smoke test for the loan-event webhook: signed, replayed, tampered, stale.
// Run: node scripts/smoke-n8n.mjs   (reads n8n/.env, n8n must be running)
import { readFileSync } from "node:fs";
import { createHmac, randomUUID } from "node:crypto";

const env = Object.fromEntries(
  readFileSync(new URL("../n8n/.env", import.meta.url), "utf8")
    .split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const url = process.env.N8N_LOAN_EVENT_URL ?? "http://127.0.0.1:5678/webhook/lendloop/loan-event";
const secret = env.CONVEX_TO_N8N_SECRET;

const body = JSON.stringify({
  eventId: `smoke-${randomUUID()}`, event: "loan.approved", occurredAt: new Date().toISOString(),
  recipient: { name: "Smoke Test", email: "smoke@example.com" }, otherPartyName: "Lender",
  toolName: "Ladder", startDate: "2026-12-10", endDate: "2026-12-11",
});
const post = async (label, { ts = String(Math.floor(Date.now() / 1000)), payload = body, key = secret } = {}) => {
  const sig = createHmac("sha256", key).update(`${ts}.${payload}`).digest("hex");
  const res = await fetch(url, { method: "POST", body: payload, headers: {
    "content-type": "application/json", "x-lendloop-timestamp": ts, "x-lendloop-signature": `sha256=${sig}` } });
  console.log(`${label.padEnd(22)} -> ${res.status} ${await res.text()}`);
  return res.status;
};

const results = [
  (await post("signed")) === 200,
  (await post("same event again")) === 200,
];
// Tampered: sign the original body, send a different one.
const ts = String(Math.floor(Date.now() / 1000));
const sig = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
const tampered = await fetch(url, { method: "POST", body: body.replace("Ladder", "Laptop"), headers: {
  "content-type": "application/json", "x-lendloop-timestamp": ts, "x-lendloop-signature": `sha256=${sig}` } });
console.log(`${"tampered body".padEnd(22)} -> ${tampered.status} ${await tampered.text()}`);
const stale = await post("10 min old timestamp", { ts: String(Math.floor(Date.now() / 1000) - 600) });
const wrongKey = await post("wrong secret", { key: "not-the-secret" });
const ok = results[0] && results[1] && tampered.status === 401 && stale === 401 && wrongKey === 401;
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
