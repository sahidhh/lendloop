import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v, type Infer } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { loanEvent } from "./schema";
import { requireAdmin } from "./lib/auth";
import { sign } from "./lib/hmac";

type LoanEvent = Infer<typeof loanEvent>;

// Retry delays after attempt 1, 2, 3, 4. Attempt 5 failing marks the event "failed".
const BACKOFF_MS = [60_000, 5 * 60_000, 25 * 60_000, 2 * 60 * 60_000];
const TIMEOUT_MS = 10_000;

// Call inside the same mutation that changes the loan: both commit or neither does.
export async function enqueue(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  event: LoanEvent,
): Promise<Id<"outbox">> {
  const [tool, lender, borrower] = await Promise.all([
    ctx.db.get(loan.toolId),
    ctx.db.get(loan.lenderId),
    ctx.db.get(loan.borrowerId),
  ]);
  if (!tool || !lender || !borrower) throw new Error("Loan references are missing.");

  // Data minimization: only what the notification needs. No user ids, no
  // descriptions, and only the recipient's email.
  const toLender = event === "loan.requested";
  const recipient = toLender ? lender : borrower;
  const other = toLender ? borrower : lender;

  const id = await ctx.db.insert("outbox", {
    loanId: loan._id,
    event,
    payload: "",
    status: "pending",
    attempts: 0,
  });
  const payload = JSON.stringify({
    eventId: id,
    event,
    occurredAt: new Date().toISOString(),
    recipient: { name: recipient.name, email: recipient.email },
    otherPartyName: other.name,
    toolName: tool.name,
    startDate: loan.startDate,
    endDate: loan.endDate,
  });
  await ctx.db.patch(id, { payload });
  await ctx.scheduler.runAfter(0, internal.outbox.deliver, { id });
  return id;
}

export const get = internalQuery({
  args: { id: v.id("outbox") },
  handler: (ctx, { id }) => ctx.db.get(id),
});

export const deliver = internalAction({
  args: { id: v.id("outbox") },
  handler: async (ctx, { id }) => {
    const row = await ctx.runQuery(internal.outbox.get, { id });
    if (!row || row.status !== "pending") return;

    const url = process.env.N8N_LOAN_EVENT_URL;
    const secret = process.env.CONVEX_TO_N8N_SECRET;
    let error: string;
    if (!url || !secret) {
      error = "N8N_LOAN_EVENT_URL or CONVEX_TO_N8N_SECRET is not set";
    } else {
      const timestamp = String(Math.floor(Date.now() / 1000));
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-lendloop-timestamp": timestamp,
            "x-lendloop-signature": `sha256=${await sign(secret, timestamp, row.payload)}`,
          },
          body: row.payload,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        // Only an explicit {"ok":true} counts: an empty 200 from a crashed
        // workflow must not mark the event as sent.
        const reply = await res.text();
        let ok = false;
        try {
          ok = res.ok && JSON.parse(reply)?.ok === true;
        } catch {
          ok = false;
        }
        if (ok) {
          await ctx.runMutation(internal.outbox.markSent, { id });
          return;
        }
        error = `n8n answered HTTP ${res.status} ${reply.slice(0, 120)}`;
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
    }
    await ctx.runMutation(internal.outbox.markAttemptFailed, { id, error });
  },
});

export const markSent = internalMutation({
  args: { id: v.id("outbox") },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (!row || row.status !== "pending") return;
    await ctx.db.patch(id, {
      status: "sent",
      attempts: row.attempts + 1,
      sentAt: Date.now(),
      lastError: undefined,
    });
  },
});

export const markAttemptFailed = internalMutation({
  args: { id: v.id("outbox"), error: v.string() },
  handler: async (ctx, { id, error }) => {
    const row = await ctx.db.get(id);
    if (!row || row.status !== "pending") return;
    const attempts = row.attempts + 1;
    const delay = BACKOFF_MS[attempts - 1];
    if (delay === undefined) {
      await ctx.db.patch(id, { status: "failed", attempts, lastError: error });
      console.error(`outbox ${id} failed after ${attempts} attempts: ${error}`);
      return;
    }
    await ctx.db.patch(id, { attempts, lastError: error });
    await ctx.scheduler.runAfter(delay, internal.outbox.deliver, { id });
  },
});

// Admin: failed deliveries stay visible until someone retries them.
export const failed = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.db
      .query("outbox")
      .withIndex("by_status", (q) => q.eq("status", "failed"))
      .collect();
  },
});

export const retry = mutation({
  args: { id: v.id("outbox") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.status !== "failed") return;
    await ctx.db.patch(id, { status: "pending", attempts: 0 });
    await ctx.scheduler.runAfter(0, internal.outbox.deliver, { id });
  },
});
