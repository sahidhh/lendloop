"use client";

import Link from "next/link";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { UserButton } from "@clerk/nextjs";
import {
  Authenticated,
  AuthLoading,
  Unauthenticated,
  useMutation,
  useQuery,
} from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { CATEGORIES } from "../../../convex/schema";

type Category = (typeof CATEGORIES)[number];
type Tab = "tools" | "listings" | "requests" | "incoming" | "admin";

function errorText(e: unknown): string {
  if (e instanceof ConvexError) return String(e.data);
  return "Something went wrong. Try again.";
}

// Wraps a mutation call: shows the server's error message, never a stack trace.
function useAction() {
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    }
  };
  return { error, run };
}

function ErrorLine({ error }: { error: string | null }) {
  return error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null;
}

export default function AppPage() {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-8">
      <AuthLoading>
        <p className="text-zinc-500">Loading…</p>
      </AuthLoading>
      <Unauthenticated>
        <p>
          You are signed out. <Link href="/" className="underline">Back to LendLoop</Link>
        </p>
      </Unauthenticated>
      <Authenticated>
        <SignedInApp />
      </Authenticated>
    </main>
  );
}

function SignedInApp() {
  const store = useMutation(api.users.store);
  const me = useQuery(api.users.me);
  const [tab, setTab] = useState<Tab>("tools");

  useEffect(() => {
    void store();
  }, [store]);

  if (!me) return <p className="text-zinc-500">Setting up your account…</p>;

  const tabs: [Tab, string][] = [
    ["tools", "All tools"],
    ["listings", "My listings"],
    ["requests", "My requests"],
    ["incoming", "Incoming requests"],
  ];
  if (me.role === "admin") tabs.push(["admin", "Admin"]);

  return (
    <>
      <header className="flex items-center justify-between">
        <Link href="/" className="text-2xl font-semibold">LendLoop</Link>
        <div className="flex items-center gap-3 text-sm text-zinc-600">
          {me.name}
          {me.role === "admin" && <Badge>admin</Badge>}
          {me.trustedLender && <Badge>Trusted Lender</Badge>}
          <Suspense>
            <UserButton />
          </Suspense>
        </div>
      </header>
      <nav className="mt-6 flex gap-1 border-b">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`px-3 py-2 text-sm ${tab === id ? "border-b-2 border-zinc-900 font-medium" : "text-zinc-500"}`}
          >
            {label}
          </button>
        ))}
      </nav>
      <section className="mt-6">
        {tab === "tools" && <AllTools isAdmin={me.role === "admin"} />}
        {tab === "listings" && <MyListings />}
        {tab === "requests" && <MyRequests />}
        {tab === "incoming" && <Incoming />}
        {tab === "admin" && me.role === "admin" && <Admin />}
      </section>
    </>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">
      {children}
    </span>
  );
}

function AllTools({ isAdmin }: { isAdmin: boolean }) {
  const [category, setCategory] = useState<Category | "">("");
  const tools = useQuery(api.tools.list, category ? { category } : {});
  const remove = useMutation(api.tools.remove);
  const { error, run } = useAction();

  return (
    <div>
      <select
        value={category}
        onChange={(e) => setCategory(e.target.value as Category | "")}
        className="rounded-md border px-2 py-1 text-sm"
      >
        <option value="">All categories</option>
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
      <ErrorLine error={error} />
      {tools === undefined ? (
        <p className="mt-4 text-zinc-500">Loading…</p>
      ) : tools.length === 0 ? (
        <p className="mt-4 text-zinc-500">No tools in this category.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {tools.map((t) => (
            <li key={t._id} className="rounded-md border p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium">
                    {t.name}{" "}
                    <span className="text-sm font-normal text-zinc-500">
                      · {t.category} · {t.condition}
                    </span>
                  </p>
                  <p className="text-sm text-zinc-600">{t.description}</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Lent by {t.mine ? "you" : t.ownerName}
                    {t.ownerTrusted && " · Trusted Lender"}
                  </p>
                </div>
                <span className={`text-sm ${t.available ? "text-emerald-700" : "text-amber-700"}`}>
                  {t.available ? "Available" : "On loan"}
                </span>
              </div>
              {!t.mine && <BorrowForm toolId={t._id} />}
              {isAdmin && !t.mine && (
                <button
                  onClick={() => run(() => remove({ toolId: t._id }))}
                  className="mt-2 text-sm text-red-600"
                >
                  Remove listing (admin)
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BorrowForm({ toolId }: { toolId: Id<"tools"> }) {
  const request = useMutation(api.loans.request);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [sent, setSent] = useState(false);
  const { error, run } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await run(() => request({ toolId, startDate: start, endDate: end }))) {
      setSent(true);
    }
  }

  if (sent) return <p className="mt-3 text-sm text-emerald-700">Request sent.</p>;
  return (
    <form onSubmit={submit} className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      <input type="date" required value={start} onChange={(e) => setStart(e.target.value)} className="rounded border px-2 py-1" />
      <span>to</span>
      <input type="date" required value={end} onChange={(e) => setEnd(e.target.value)} className="rounded border px-2 py-1" />
      <button className="rounded-md bg-zinc-900 px-3 py-1 text-white">Request to borrow</button>
      <ErrorLine error={error} />
    </form>
  );
}

function ToolForm({
  initial,
  onDone,
}: {
  initial?: Doc<"tools">;
  onDone?: () => void;
}) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState<Category>(initial?.category ?? "power tools");
  const [condition, setCondition] = useState(initial?.condition ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const { error, run } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const fields = { name, category, condition, description };
    const ok = await run(() =>
      initial ? update({ toolId: initial._id, ...fields }) : create(fields),
    );
    if (ok) {
      if (!initial) {
        setName("");
        setCondition("");
        setDescription("");
      }
      onDone?.();
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-2 rounded-md border p-4 text-sm sm:grid-cols-2">
      <input required placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded border px-2 py-1" />
      <select value={category} onChange={(e) => setCategory(e.target.value as Category)} className="rounded border px-2 py-1">
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
      <input placeholder="Condition (e.g. like new)" value={condition} onChange={(e) => setCondition(e.target.value)} className="rounded border px-2 py-1" />
      <input placeholder="Short description" value={description} onChange={(e) => setDescription(e.target.value)} className="rounded border px-2 py-1" />
      <div className="sm:col-span-2">
        <button className="rounded-md bg-zinc-900 px-3 py-1 text-white">
          {initial ? "Save" : "List tool"}
        </button>
        {onDone && initial && (
          <button type="button" onClick={onDone} className="ml-2 text-zinc-500">Cancel</button>
        )}
        <ErrorLine error={error} />
      </div>
    </form>
  );
}

function MyListings() {
  const tools = useQuery(api.tools.myListings);
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState<Id<"tools"> | null>(null);
  const { error, run } = useAction();

  return (
    <div className="space-y-4">
      <ToolForm />
      <ErrorLine error={error} />
      {tools?.length === 0 && <p className="text-zinc-500">You have not listed any tools yet.</p>}
      <ul className="space-y-3">
        {tools?.map((t) =>
          editing === t._id ? (
            <li key={t._id}>
              <ToolForm initial={t} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={t._id} className="flex items-center justify-between rounded-md border p-4">
              <span>
                {t.name} <span className="text-sm text-zinc-500">· {t.category}</span>
              </span>
              <span className="flex gap-3 text-sm">
                <button onClick={() => setEditing(t._id)}>Edit</button>
                <button onClick={() => run(() => remove({ toolId: t._id }))} className="text-red-600">
                  Delete
                </button>
              </span>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

type Activity = {
  notification: { event: string; status: "pending" | "sent" | "failed"; at: number } | null;
  reminder: { status: "sent" | "failed"; at: number } | null;
};
type LoanRow = Doc<"loans"> & {
  toolName: string;
  lenderName: string;
  borrowerName: string;
  activity: Activity;
};

function ago(ms: number): string {
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

function ActivityLine({ a }: { a: Activity }) {
  const parts: string[] = [];
  if (a.notification) {
    const what = a.notification.event.replace("loan.", "");
    parts.push(
      a.notification.status === "sent"
        ? `"${what}" notification sent ${ago(a.notification.at)}`
        : a.notification.status === "pending"
          ? `"${what}" notification queued`
          : `"${what}" notification failed`,
    );
  }
  if (a.reminder) {
    parts.push(
      a.reminder.status === "sent"
        ? `Reminder sent ${ago(a.reminder.at)}`
        : `Reminder failed ${ago(a.reminder.at)}`,
    );
  }
  if (parts.length === 0) return null;
  return <p className="mt-1 text-xs text-zinc-500">{parts.join(" · ")}</p>;
}

function LoanList({
  loans,
  empty,
  actions,
}: {
  loans: LoanRow[] | undefined;
  empty: string;
  actions?: (l: LoanRow) => React.ReactNode;
}) {
  if (loans === undefined) return <p className="text-zinc-500">Loading…</p>;
  if (loans.length === 0) return <p className="text-zinc-500">{empty}</p>;
  return (
    <ul className="space-y-3">
      {loans.map((l) => (
        <li key={l._id} className="flex items-center justify-between rounded-md border p-4 text-sm">
          <span>
            <span className="font-medium">{l.toolName}</span> · {l.borrowerName} borrows from {l.lenderName} ·{" "}
            {l.startDate} to {l.endDate}
            <ActivityLine a={l.activity} />
          </span>
          <span className="flex items-center gap-3">
            <span className="rounded bg-zinc-100 px-2 py-0.5 text-zinc-800">{l.status}</span>
            {actions?.(l)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function MyRequests() {
  const loans = useQuery(api.loans.myRequests);
  return <LoanList loans={loans} empty="You have not asked to borrow anything yet." />;
}

function Incoming() {
  const loans = useQuery(api.loans.incoming);
  const decide = useMutation(api.loans.decide);
  const returned = useMutation(api.loans.markReturned);
  const { error, run } = useAction();
  return (
    <div>
      <ErrorLine error={error} />
      <LoanList
        loans={loans}
        empty="Nobody has asked to borrow your tools yet."
        actions={(l) =>
          l.status === "requested" ? (
            <>
              <button onClick={() => run(() => decide({ loanId: l._id, approve: true }))} className="text-emerald-700">Approve</button>
              <button onClick={() => run(() => decide({ loanId: l._id, approve: false }))} className="text-red-600">Decline</button>
            </>
          ) : l.status === "approved" ? (
            <button onClick={() => run(() => returned({ loanId: l._id }))}>Mark returned</button>
          ) : null
        }
      />
    </div>
  );
}

function Admin() {
  const loans = useQuery(api.loans.all);
  const users = useQuery(api.users.list);
  const setTrusted = useMutation(api.users.setTrustedLender);
  const { error, run } = useAction();
  return (
    <div className="space-y-8">
      <div>
        <h2 className="mb-3 font-medium">Users</h2>
        <ErrorLine error={error} />
        <ul className="space-y-2 text-sm">
          {users?.map((u) => (
            <li key={u._id} className="flex items-center justify-between rounded-md border px-4 py-2">
              <span>
                {u.name} <span className="text-zinc-500">· {u.email} · {u.role}</span>
              </span>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={u.trustedLender}
                  onChange={(e) => run(() => setTrusted({ userId: u._id, trusted: e.target.checked }))}
                />
                Trusted Lender
              </label>
            </li>
          ))}
        </ul>
      </div>
      <FailedDeliveries />
      <div>
        <h2 className="mb-3 font-medium">All loans</h2>
        <LoanList loans={loans} empty="No loans yet." />
      </div>
    </div>
  );
}

function FailedDeliveries() {
  const failed = useQuery(api.outbox.failed);
  const retry = useMutation(api.outbox.retry);
  const { error, run } = useAction();
  if (!failed || failed.length === 0) return null;
  return (
    <div>
      <h2 className="mb-3 font-medium text-red-700">Failed n8n deliveries</h2>
      <ErrorLine error={error} />
      <ul className="space-y-2 text-sm">
        {failed.map((f) => (
          <li key={f._id} className="flex items-center justify-between rounded-md border border-red-300 px-4 py-2">
            <span>
              {f.event} · {f.attempts} attempts · {f.lastError}
            </span>
            <button onClick={() => run(() => retry({ id: f._id }))}>Retry</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
