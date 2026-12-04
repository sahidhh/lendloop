import { mutation, query, type QueryCtx } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { currentUser, requireAdmin, requireUser } from "./lib/auth";
import { today } from "./tools";
import { enqueue } from "./outbox";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function overlaps(a: { startDate: string; endDate: string }, b: typeof a) {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

async function approvedClash(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  range: { startDate: string; endDate: string },
  ignore?: Id<"loans">,
) {
  const loans = await ctx.db
    .query("loans")
    .withIndex("by_tool", (q) => q.eq("toolId", toolId))
    .collect();
  return loans.some(
    (l) => l._id !== ignore && l.status === "approved" && overlaps(l, range),
  );
}

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool) throw new ConvexError("Tool not found.");
    if (tool.ownerId === me._id)
      throw new ConvexError("You cannot borrow your own tool.");
    if (!DATE.test(startDate) || !DATE.test(endDate))
      throw new ConvexError("Dates must be YYYY-MM-DD.");
    if (startDate > endDate)
      throw new ConvexError("Start date must be on or before the end date.");
    if (startDate < today()) throw new ConvexError("Start date is in the past.");
    if (await approvedClash(ctx, toolId, { startDate, endDate }))
      throw new ConvexError("The tool is already lent for those dates.");

    const mine = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .collect();
    if (mine.some((l) => l.toolId === toolId && l.status === "requested"))
      throw new ConvexError("You already have an open request for this tool.");

    const loanId = await ctx.db.insert("loans", {
      toolId,
      lenderId: tool.ownerId,
      borrowerId: me._id,
      startDate,
      endDate,
      status: "requested",
    });
    await enqueue(ctx, (await ctx.db.get(loanId))!, "loan.requested");
    return loanId;
  },
});

async function lenderLoan(
  ctx: QueryCtx,
  me: Doc<"users">,
  loanId: Id<"loans">,
): Promise<Doc<"loans">> {
  const loan = await ctx.db.get(loanId);
  if (!loan) throw new ConvexError("Loan not found.");
  if (loan.lenderId !== me._id)
    throw new ConvexError("Only the lender can do this.");
  return loan;
}

export const decide = mutation({
  args: { loanId: v.id("loans"), approve: v.boolean() },
  handler: async (ctx, { loanId, approve }) => {
    const me = await requireUser(ctx);
    const loan = await lenderLoan(ctx, me, loanId);
    if (loan.status !== "requested")
      throw new ConvexError(`This request is already ${loan.status}.`);
    if (approve && (await approvedClash(ctx, loan.toolId, loan, loan._id)))
      throw new ConvexError("You already approved another loan for these dates.");
    await ctx.db.patch(loanId, { status: approve ? "approved" : "declined" });
    await enqueue(ctx, loan, approve ? "loan.approved" : "loan.declined");
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await lenderLoan(ctx, me, loanId);
    if (loan.status !== "approved")
      throw new ConvexError("Only an approved loan can be marked returned.");
    await ctx.db.patch(loanId, { status: "returned" });
    await enqueue(ctx, loan, "loan.returned");
  },
});

async function withNames(ctx: QueryCtx, loans: Doc<"loans">[]) {
  const out = [];
  for (const l of loans) {
    const [tool, lender, borrower] = await Promise.all([
      ctx.db.get(l.toolId),
      ctx.db.get(l.lenderId),
      ctx.db.get(l.borrowerId),
    ]);
    const [lastEvent, lastReminder] = await Promise.all([
      ctx.db.query("outbox").withIndex("by_loan", (q) => q.eq("loanId", l._id)).order("desc").first(),
      ctx.db.query("reminders").withIndex("by_loan", (q) => q.eq("loanId", l._id)).order("desc").first(),
    ]);
    out.push({
      ...l,
      activity: {
        notification: lastEvent
          ? { event: lastEvent.event, status: lastEvent.status, at: lastEvent.sentAt ?? lastEvent._creationTime }
          : null,
        reminder: lastReminder ? { status: lastReminder.status, at: lastReminder.at } : null,
      },
      toolName: tool?.name ?? "(removed)",
      lenderName: lender?.name ?? "Unknown",
      borrowerName: borrower?.name ?? "Unknown",
    });
  }
  return out;
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUser(ctx);
    if (!me) return [];
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .collect();
    return await withNames(ctx, loans);
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUser(ctx);
    if (!me) return [];
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", me._id))
      .order("desc")
      .collect();
    return await withNames(ctx, loans);
  },
});

export const all = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").collect();
    return await withNames(ctx, loans);
  },
});
