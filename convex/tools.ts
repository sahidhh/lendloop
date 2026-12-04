import { mutation, query, type QueryCtx } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { category } from "./schema";
import { currentUser, requireUser } from "./lib/auth";

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

// A tool is "on loan" when an approved loan covers today.
async function onLoan(ctx: QueryCtx, toolId: Id<"tools">): Promise<boolean> {
  const day = today();
  const loans = await ctx.db
    .query("loans")
    .withIndex("by_tool", (q) => q.eq("toolId", toolId))
    .collect();
  return loans.some(
    (l) => l.status === "approved" && l.startDate <= day && day <= l.endDate,
  );
}

// Public page: name and category only. No owner, no description.
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").collect();
    const out = [];
    for (const t of tools) {
      if (!(await onLoan(ctx, t._id))) {
        out.push({ _id: t._id, name: t.name, category: t.category });
      }
    }
    return out;
  },
});

export const list = query({
  args: { category: v.optional(category) },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .collect()
      : await ctx.db.query("tools").collect();
    const out = [];
    for (const t of tools) {
      const owner = await ctx.db.get(t.ownerId);
      out.push({
        ...t,
        ownerName: owner?.name ?? "Unknown",
        ownerTrusted: owner?.trustedLender ?? false,
        mine: t.ownerId === me._id,
        available: !(await onLoan(ctx, t._id)),
      });
    }
    return out;
  },
});

export const myListings = query({
  args: {},
  handler: async (ctx) => {
    const me = await currentUser(ctx);
    if (!me) return [];
    return await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .collect();
  },
});

const toolFields = {
  name: v.string(),
  category,
  condition: v.string(),
  description: v.string(),
};

function clean(fields: {
  name: string;
  condition: string;
  description: string;
}) {
  const name = fields.name.trim();
  if (!name || name.length > 80) throw new ConvexError("Name: 1-80 characters.");
  if (fields.condition.trim().length > 40)
    throw new ConvexError("Condition: at most 40 characters.");
  if (fields.description.length > 500)
    throw new ConvexError("Description: at most 500 characters.");
  return {
    name,
    condition: fields.condition.trim(),
    description: fields.description.trim(),
  };
}

export const create = mutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    return await ctx.db.insert("tools", {
      ...args,
      ...clean(args),
      ownerId: me._id,
    });
  },
});

async function ownedTool(
  ctx: QueryCtx,
  me: Doc<"users">,
  toolId: Id<"tools">,
  allowAdmin: boolean,
) {
  const tool = await ctx.db.get(toolId);
  if (!tool) throw new ConvexError("Tool not found.");
  const isOwner = tool.ownerId === me._id;
  if (!isOwner && !(allowAdmin && me.role === "admin")) {
    throw new ConvexError("You can only change your own listings.");
  }
  return tool;
}

// Owners only. Admins cannot edit other people's listings, only remove them.
export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...fields }) => {
    const me = await requireUser(ctx);
    await ownedTool(ctx, me, toolId, false);
    await ctx.db.patch(toolId, { ...fields, ...clean(fields) });
  },
});

// Owner or admin. Removes the tool and its loan records.
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const me = await requireUser(ctx);
    await ownedTool(ctx, me, toolId, true);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", toolId))
      .collect();
    for (const l of loans) await ctx.db.delete(l._id);
    await ctx.db.delete(toolId);
  },
});
