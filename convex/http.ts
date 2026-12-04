import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { verify } from "./lib/hmac";

// Endpoints for n8n. Every request is signed with N8N_TO_CONVEX_SECRET:
// header x-lendloop-signature = sha256=HMAC("<x-lendloop-timestamp>.<raw body>").
const http = httpRouter();

async function checked(req: Request): Promise<{ body: string } | Response> {
  const body = await req.text();
  const reason = await verify(
    process.env.N8N_TO_CONVEX_SECRET,
    req.headers.get("x-lendloop-timestamp"),
    req.headers.get("x-lendloop-signature"),
    body,
  );
  if (reason) {
    console.warn(`rejected ${req.method} ${new URL(req.url).pathname}: ${reason}`);
    return new Response("unauthorized", { status: 401 });
  }
  return { body };
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });

http.route({
  path: "/n8n/overdue",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const r = await checked(req);
    if (r instanceof Response) return r;
    return json({ loans: await ctx.runQuery(internal.reminders.overdue, {}) });
  }),
});

http.route({
  path: "/n8n/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const r = await checked(req);
    if (r instanceof Response) return r;
    let input: { loanId?: unknown; reminderKey?: unknown; status?: unknown };
    try {
      input = JSON.parse(r.body);
    } catch {
      return json({ error: "body must be JSON" }, 400);
    }
    const { loanId, reminderKey, status } = input;
    if (
      typeof loanId !== "string" ||
      typeof reminderKey !== "string" ||
      (status !== "sent" && status !== "failed")
    ) {
      return json({ error: "need loanId, reminderKey, status sent|failed" }, 400);
    }
    const result = await ctx.runMutation(internal.reminders.record, {
      loanId,
      reminderKey,
      status,
    });
    return json(result, result.ok ? 200 : 404);
  }),
});

export default http;
