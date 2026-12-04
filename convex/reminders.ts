import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { today } from "./tools";

// Approved loans past their end date with no reminder recorded today.
export const overdue = internalQuery({
  args: {},
  handler: async (ctx) => {
    const day = today();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", day))
      .collect();
    const out = [];
    for (const loan of loans) {
      const reminderKey = `${loan._id}:${day}`;
      const done = await ctx.db
        .query("reminders")
        .withIndex("by_key", (q) => q.eq("reminderKey", reminderKey))
        .unique();
      if (done?.status === "sent") continue;
      const [tool, borrower] = await Promise.all([
        ctx.db.get(loan.toolId),
        ctx.db.get(loan.borrowerId),
      ]);
      if (!tool || !borrower) continue;
      out.push({
        loanId: loan._id,
        reminderKey,
        borrower: { name: borrower.name, email: borrower.email },
        toolName: tool.name,
        endDate: loan.endDate,
      });
    }
    return out;
  },
});

// Idempotent: the same reminderKey always maps to one row. A retry of a
// "sent" write-back changes nothing; "failed" can later become "sent".
export const record = internalMutation({
  args: {
    loanId: v.string(),
    reminderKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
  },
  handler: async (ctx, args) => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    if (!loanId || !args.reminderKey.startsWith(`${loanId}:`)) {
      return { ok: false as const, reason: "unknown loan" };
    }
    const existing = await ctx.db
      .query("reminders")
      .withIndex("by_key", (q) => q.eq("reminderKey", args.reminderKey))
      .unique();
    if (existing) {
      if (existing.status === "sent") return { ok: true as const, duplicate: true };
      await ctx.db.patch(existing._id, { status: args.status, at: Date.now() });
      return { ok: true as const, duplicate: false };
    }
    await ctx.db.insert("reminders", {
      loanId,
      reminderKey: args.reminderKey,
      status: args.status,
      at: Date.now(),
    });
    return { ok: true as const, duplicate: false };
  },
});
