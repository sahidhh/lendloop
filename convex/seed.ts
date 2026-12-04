import { internalMutation } from "./_generated/server";
import { ConvexError } from "convex/values";

// Demo data for the overdue-reminder workflow. CLI only:
//   npx convex run seed:overdueLoan
// Creates an approved loan that ended yesterday, between the first two users
// who own / do not own a tool.
export const overdueLoan = internalMutation({
  args: {},
  handler: async (ctx) => {
    const tool = await ctx.db.query("tools").first();
    if (!tool) throw new ConvexError("List a tool first.");
    const borrower = (await ctx.db.query("users").collect()).find(
      (u) => u._id !== tool.ownerId,
    );
    if (!borrower) throw new ConvexError("Sign in with a second user first.");
    const day = (offset: number) =>
      new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    return await ctx.db.insert("loans", {
      toolId: tool._id,
      lenderId: tool.ownerId,
      borrowerId: borrower._id,
      startDate: day(-5),
      endDate: day(-1),
      status: "approved",
    });
  },
});
