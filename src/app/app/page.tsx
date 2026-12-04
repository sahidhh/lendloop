"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AccountBar } from "@/components/AccountBar";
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
import {
  BellIcon,
  ConfirmButton,
  EmptyState,
  ErrorLine,
  Field,
  Panel,
  SectionHead,
  SkeletonList,
  Status,
  TagGlyph,
  TrustedMark,
  Wordmark,
  buttonClass,
  cap,
  cx,
  inputClass,
  textareaClass,
  type Tone,
} from "@/components/ui";

type Category = (typeof CATEGORIES)[number];
type Tab = "tools" | "listings" | "requests" | "incoming" | "admin";
const TAB_IDS: Tab[] = ["tools", "listings", "requests", "incoming", "admin"];

function errorText(e: unknown): string {
  if (e instanceof ConvexError) return String(e.data);
  return "Something went wrong. Try again.";
}

// Wraps a mutation call: shows the server's error message, never a stack trace.
function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    setPending(true);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setPending(false);
    }
  };
  return { error, pending, run };
}

// The tab lives in the URL hash so a view can be linked and survives reload.
function tabFromHash(): Tab {
  if (typeof window === "undefined") return "tools";
  const h = window.location.hash.slice(1);
  return (TAB_IDS as string[]).includes(h) ? (h as Tab) : "tools";
}

// Earliest start date the server accepts. The server compares against its UTC
// day, so take the later of the local and UTC day.
function earliestStart(): string {
  const d = new Date();
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const utc = d.toISOString().slice(0, 10);
  return local > utc ? local : utc;
}

export default function AppPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-[1200px] px-6 pb-16 lg:px-8">
      <AuthLoading>
        <div className="pt-12">
          <SkeletonList label="Loading…" />
        </div>
      </AuthLoading>
      <Unauthenticated>
        <div className="pt-16">
          <EmptyState
            title="You are signed out"
            body="Sign in on the LendLoop home page to borrow or lend tools"
            action={
              <Link href="/" className={buttonClass("primary", "md")}>
                Back to LendLoop
              </Link>
            }
          />
        </div>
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
  const incoming = useQuery(api.loans.incoming);
  const [tab, setTab] = useState<Tab>(tabFromHash);

  useEffect(() => {
    void store();
  }, [store]);

  if (!me) {
    return (
      <div className="pt-12">
        <SkeletonList label="Setting up your account…" />
      </div>
    );
  }

  const waiting = incoming?.filter((l) => l.status === "requested").length ?? 0;
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: "tools", label: "All tools" },
    { id: "listings", label: "My listings" },
    { id: "requests", label: "My requests" },
    { id: "incoming", label: "Incoming requests", count: waiting },
  ];
  if (me.role === "admin") tabs.push({ id: "admin", label: "Admin" });
  const active = tabs.some((t) => t.id === tab) ? tab : "tools";

  function select(id: Tab) {
    setTab(id);
    window.history.replaceState(null, "", `#${id}`);
  }

  return (
    <>
      <header className="flex h-16 items-center justify-between gap-4">
        <Wordmark />
        <AccountBar name={me.name} isAdmin={me.role === "admin"} trusted={me.trustedLender} />
      </header>

      <Tabs tabs={tabs} active={active} onSelect={select} />

      <div
        role="tabpanel"
        id="tabpanel"
        aria-labelledby={`tab-${active}`}
        tabIndex={0}
        className="mt-8 rounded-lg focus-visible:outline-offset-8"
      >
        {active === "tools" && <AllTools isAdmin={me.role === "admin"} goTo={select} />}
        {active === "listings" && <MyListings />}
        {active === "requests" && <MyRequests goTo={select} />}
        {active === "incoming" && <Incoming goTo={select} />}
        {active === "admin" && me.role === "admin" && <Admin />}
      </div>
    </>
  );
}

function Tabs({
  tabs,
  active,
  onSelect,
}: {
  tabs: { id: Tab; label: string; count?: number }[];
  active: Tab;
  onSelect: (id: Tab) => void;
}) {
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  function onKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const last = tabs.length - 1;
    const next =
      e.key === "ArrowRight" ? (i === last ? 0 : i + 1)
      : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : -1;
    if (next < 0) return;
    e.preventDefault();
    const id = tabs[next].id;
    onSelect(id);
    refs.current[id]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label="LendLoop views"
      className="tabstrip -mx-6 flex gap-1 px-6 lg:mx-0 lg:px-0"
    >
      {tabs.map((t, i) => {
        const selected = t.id === active;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={selected}
            aria-controls="tabpanel"
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx(
              "relative flex h-11 shrink-0 items-center gap-2 px-3 text-sm whitespace-nowrap transition-colors duration-150 ease-out focus-visible:outline-offset-[-4px]",
              selected
                ? "font-medium text-text after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-accent"
                : "text-muted hover:text-text",
            )}
          >
            {t.label}
            {t.count ? (
              <span className="rounded-md bg-accent px-1.5 font-mono text-xs leading-5 text-accent-ink tabular-nums">
                {t.count}
                <span className="sr-only"> waiting</span>
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function AllTools({ isAdmin, goTo }: { isAdmin: boolean; goTo: (t: Tab) => void }) {
  const [category, setCategory] = useState<Category | "">("");
  const tools = useQuery(api.tools.list, category ? { category } : {});
  const remove = useMutation(api.tools.remove);
  const { error, pending, run } = useAction();
  const [openFor, setOpenFor] = useState<Id<"tools"> | null>(null);
  const [sent, setSent] = useState<Id<"tools">[]>([]);

  const options: [Category | "", string][] = [
    ["", "All"],
    ...CATEGORIES.map((c): [Category, string] => [c, cap(c)]),
  ];
  const available = tools?.filter((t) => t.available).length ?? 0;

  return (
    <section aria-labelledby="tools-title">
      <SectionHead
        id="tools-title"
        title="All tools"
        description="Pick a tool and the dates you need it. The owner approves or declines your request."
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <fieldset>
          <legend className="sr-only">Category</legend>
          <div className="flex flex-wrap gap-1 rounded-xl bg-raised p-1">
            {options.map(([value, label]) => {
              const on = category === value;
              return (
                <label
                  key={value || "all"}
                  className={cx(
                    "inline-flex h-8 cursor-pointer items-center rounded-lg px-3 text-sm transition-colors duration-150 ease-out has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-focus",
                    on ? "bg-card font-medium text-text shadow-xs" : "text-text-2 hover:text-text",
                  )}
                >
                  <input
                    type="radio"
                    name="category"
                    value={value}
                    checked={on}
                    onChange={() => setCategory(value)}
                    className="sr-only"
                  />
                  {label}
                </label>
              );
            })}
          </div>
        </fieldset>
        <p aria-live="polite" className="font-mono text-xs text-muted tabular-nums">
          {tools &&
            tools.length > 0 &&
            `${tools.length} ${tools.length === 1 ? "tool" : "tools"}, ${available} free today`}
        </p>
      </div>
      <ErrorLine error={error} />

      {tools === undefined ? (
        <SkeletonList />
      ) : tools.length === 0 ? (
        category ? (
          <EmptyState
            title={`No ${category} tools on the board`}
            body="Try another category, or list one of your own"
            action={
              <button onClick={() => setCategory("")} className={buttonClass("secondary", "md")}>
                Show all categories
              </button>
            }
          />
        ) : (
          <EmptyState
            title="The board is empty"
            body="Be the first on your street to list a tool you can lend"
            action={
              <button onClick={() => goTo("listings")} className={buttonClass("primary", "md")}>
                List a tool
              </button>
            }
          />
        )
      ) : (
        <Panel>
          <ul className="divide-y divide-line">
            {tools.map((t) => {
              const open = openFor === t._id;
              const wasSent = sent.includes(t._id);
              return (
                <li key={t._id} className="p-5">
                  <div className="flex gap-4">
                    <TagGlyph className="mt-0.5 h-7 w-5" />
                    <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                          <h3 className="text-[15px] font-medium break-words">{t.name}</h3>
                          <Status tone={t.available ? "ok" : "warn"}>
                            {t.available ? "Available" : "On loan"}
                          </Status>
                        </div>
                        <p className="mt-1 flex flex-wrap gap-x-4 text-[13px] text-muted">
                          <span>{cap(t.category)}</span>
                          {t.condition && <span>Condition: {t.condition}</span>}
                        </p>
                        {t.description && (
                          <p className="mt-2 max-w-[64ch] text-sm break-words text-text-2">{t.description}</p>
                        )}
                        <p className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted">
                          Lent by {t.mine ? "you" : t.ownerName}
                          {t.ownerTrusted && <TrustedMark />}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {t.mine ? (
                          <span className="text-[13px] text-muted">Your listing</span>
                        ) : (
                          !wasSent && (
                            <button
                              type="button"
                              aria-expanded={open}
                              aria-controls={`borrow-${t._id}`}
                              onClick={() => setOpenFor(open ? null : t._id)}
                              className={buttonClass("secondary")}
                            >
                              {open ? "Close" : "Request to borrow"}
                            </button>
                          )
                        )}
                        {isAdmin && !t.mine && (
                          <ConfirmButton
                            label="Remove listing"
                            prompt={`Remove ${t.name}?`}
                            confirmLabel="Remove"
                            pending={pending}
                            onConfirm={() => run(() => remove({ toolId: t._id }))}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                  {open && (
                    <BorrowForm
                      id={`borrow-${t._id}`}
                      toolId={t._id}
                      toolName={t.name}
                      onSent={() => {
                        setSent((s) => [...s, t._id]);
                        setOpenFor(null);
                      }}
                      onCancel={() => setOpenFor(null)}
                    />
                  )}
                  {wasSent && (
                    <p role="status" className="mt-3 ml-9 flex flex-wrap items-center gap-1 text-sm text-text-2">
                      Request sent. Track it in
                      <button
                        type="button"
                        onClick={() => goTo("requests")}
                        className="rounded font-medium text-accent underline underline-offset-2"
                      >
                        My requests
                      </button>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </section>
  );
}

function BorrowForm({
  id,
  toolId,
  toolName,
  onSent,
  onCancel,
}: {
  id: string;
  toolId: Id<"tools">;
  toolName: string;
  onSent: () => void;
  onCancel: () => void;
}) {
  const request = useMutation(api.loans.request);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const { error, pending, run } = useAction();
  const first = useRef<HTMLInputElement>(null);
  const [min] = useState(earliestStart);

  useEffect(() => {
    first.current?.focus();
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await run(() => request({ toolId, startDate: start, endDate: end }))) {
      onSent();
    }
  }

  return (
    <form
      id={id}
      onSubmit={submit}
      aria-label={`Borrow ${toolName}`}
      className="mt-4 rounded-xl bg-raised p-4 sm:ml-9"
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <Field label="From" htmlFor={`${id}-start`}>
          <input
            ref={first}
            id={`${id}-start`}
            name="startDate"
            type="date"
            required
            min={min}
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className={cx(inputClass, "font-mono")}
          />
        </Field>
        <Field label="Until" hint="last day" htmlFor={`${id}-end`}>
          <input
            id={`${id}-end`}
            name="endDate"
            type="date"
            required
            min={start || min}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            className={cx(inputClass, "font-mono")}
          />
        </Field>
        <div className="flex gap-2">
          <button type="submit" disabled={pending} className={buttonClass("primary", "md")}>
            {pending ? "Sending…" : "Send request"}
          </button>
          <button type="button" onClick={onCancel} className={buttonClass("ghost", "md")}>
            Cancel
          </button>
        </div>
      </div>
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
  const [listed, setListed] = useState(false);
  const { error, pending, run } = useAction();
  const p = initial ? `edit-${initial._id}` : "new-tool";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setListed(false);
    const fields = { name, category, condition, description };
    const ok = await run(() =>
      initial ? update({ toolId: initial._id, ...fields }) : create(fields),
    );
    if (ok) {
      if (!initial) {
        setName("");
        setCondition("");
        setDescription("");
        setListed(true);
      }
      onDone?.();
    }
  }

  return (
    <form
      onSubmit={submit}
      aria-label={initial ? `Edit ${initial.name}` : "List a tool"}
      className="grid gap-4 sm:grid-cols-3"
    >
      <Field label="Name" htmlFor={`${p}-name`}>
        <input
          id={`${p}-name`}
          name="name"
          required
          autoComplete="off"
          placeholder="Cordless drill"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="Category" htmlFor={`${p}-category`}>
        <select
          id={`${p}-category`}
          name="category"
          value={category}
          onChange={(e) => setCategory(e.target.value as Category)}
          className={inputClass}
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {cap(c)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Condition" htmlFor={`${p}-condition`}>
        <input
          id={`${p}-condition`}
          name="condition"
          autoComplete="off"
          placeholder="Like new"
          value={condition}
          onChange={(e) => setCondition(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="Short description" htmlFor={`${p}-description`} className="sm:col-span-3">
        <textarea
          id={`${p}-description`}
          name="description"
          rows={2}
          placeholder="18 V, two batteries and a charger"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={textareaClass}
        />
      </Field>
      <div className="sm:col-span-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={pending} className={buttonClass("primary", "md")}>
            {pending ? "Saving…" : initial ? "Save changes" : "List tool"}
          </button>
          {onDone && initial && (
            <button type="button" onClick={onDone} className={buttonClass("ghost", "md")}>
              Cancel
            </button>
          )}
          {listed && (
            <p role="status" className="ml-2 text-sm text-text-2">
              Listed. Neighbors see it in All tools now.
            </p>
          )}
        </div>
        <ErrorLine error={error} />
      </div>
    </form>
  );
}

function MyListings() {
  const tools = useQuery(api.tools.myListings);
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState<Id<"tools"> | null>(null);
  const { error, pending, run } = useAction();

  return (
    <div className="space-y-12">
      <section aria-labelledby="new-tool-title">
        <SectionHead
          id="new-tool-title"
          title="List a tool"
          description="Neighbors see the name and category on the public board, and your name after they sign in"
        />
        <Panel className="p-6">
          <ToolForm />
        </Panel>
      </section>

      <section aria-labelledby="listings-title">
        <SectionHead id="listings-title" title="My listings" />
        <ErrorLine error={error} />
        {tools === undefined ? (
          <SkeletonList rows={2} />
        ) : tools.length === 0 ? (
          <EmptyState
            title="You have not listed any tools yet"
            body="Use the form above to hang up your first one"
          />
        ) : (
          <Panel>
            <ul className="divide-y divide-line">
              {tools.map((t) =>
                editing === t._id ? (
                  <li key={t._id} className="p-6">
                    <h3 className="mb-4 text-[15px] font-medium">Edit {t.name}</h3>
                    <ToolForm initial={t} onDone={() => setEditing(null)} />
                  </li>
                ) : (
                  <li key={t._id} className="flex gap-4 p-5">
                    <TagGlyph className="mt-0.5 h-7 w-5" />
                    <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <h3 className="text-[15px] font-medium break-words">{t.name}</h3>
                        <p className="mt-1 flex flex-wrap gap-x-4 text-[13px] text-muted">
                          <span>{cap(t.category)}</span>
                          {t.condition && <span>Condition: {t.condition}</span>}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button type="button" onClick={() => setEditing(t._id)} className={buttonClass("secondary")}>
                          Edit
                        </button>
                        <ConfirmButton
                          label="Delete"
                          prompt={`Delete ${t.name}?`}
                          confirmLabel="Delete"
                          pending={pending}
                          onConfirm={() => run(() => remove({ toolId: t._id }))}
                        />
                      </div>
                    </div>
                  </li>
                ),
              )}
            </ul>
          </Panel>
        )}
      </section>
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

const STATUS: Record<Doc<"loans">["status"], { label: string; tone: Tone }> = {
  requested: { label: "Requested", tone: "info" },
  approved: { label: "Approved", tone: "ok" },
  declined: { label: "Declined", tone: "bad" },
  returned: { label: "Returned", tone: "idle" },
};

const dayFormat = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function parseDay(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function DateRange({ start, end, className }: { start: string; end: string; className?: string }) {
  return (
    <p className={cx("font-mono tabular-nums", className)}>
      <time dateTime={start}>{dayFormat.formatRange(parseDay(start), parseDay(end))}</time>
    </p>
  );
}

function ago(ms: number): string {
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

function ActivityLine({ a, onSlip = false }: { a: Activity; onSlip?: boolean }) {
  const parts: { text: string; failed: boolean }[] = [];
  if (a.notification) {
    const what = a.notification.event.replace("loan.", "");
    parts.push({
      text:
        a.notification.status === "sent"
          ? `“${what}” notification sent ${ago(a.notification.at)}`
          : a.notification.status === "pending"
            ? `“${what}” notification queued`
            : `“${what}” notification failed`,
      failed: a.notification.status === "failed",
    });
  }
  if (a.reminder) {
    parts.push({
      text:
        a.reminder.status === "sent"
          ? `Reminder sent ${ago(a.reminder.at)}`
          : `Reminder failed ${ago(a.reminder.at)}`,
      failed: a.reminder.status === "failed",
    });
  }
  if (parts.length === 0) return null;
  return (
    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {parts.map((p) => (
        <span
          key={p.text}
          className={cx(
            "inline-flex items-center gap-2",
            p.failed ? (onSlip ? "text-slip-bad" : "text-danger") : onSlip ? "text-slip-ink-2" : "text-muted",
          )}
        >
          <BellIcon />
          {p.text}
        </span>
      ))}
    </p>
  );
}

function LoanList({
  loans,
  empty,
  actions,
}: {
  loans: LoanRow[] | undefined;
  empty: ReactNode;
  actions?: (l: LoanRow) => ReactNode;
}) {
  if (loans === undefined) return <SkeletonList rows={2} />;
  if (loans.length === 0) return <>{empty}</>;
  return (
    <Panel>
      <ul className="divide-y divide-line">
        {loans.map((l) => {
          const s = STATUS[l.status];
          const action = actions?.(l);
          return (
            <li key={l._id} className="flex gap-4 p-5">
              <TagGlyph className="mt-0.5 h-7 w-5" />
              <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <h3 className="text-[15px] font-medium break-words">{l.toolName}</h3>
                    <Status tone={s.tone}>{s.label}</Status>
                  </div>
                  <p className="mt-1 text-sm text-text-2">
                    {l.borrowerName} borrows from {l.lenderName}
                  </p>
                  <DateRange start={l.startDate} end={l.endDate} className="mt-1 text-[13px] text-muted" />
                  <ActivityLine a={l.activity} />
                </div>
                {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function MyRequests({ goTo }: { goTo: (t: Tab) => void }) {
  const loans = useQuery(api.loans.myRequests);
  return (
    <section>
      <SectionHead
        title="My requests"
        description="Tools you asked to borrow. The status changes when the owner answers."
      />
      <LoanList
        loans={loans}
        empty={
          <EmptyState
            title="You have not asked to borrow anything yet"
            body="Find a tool in All tools and pick your dates"
            action={
              <button onClick={() => goTo("tools")} className={buttonClass("primary", "md")}>
                Browse all tools
              </button>
            }
          />
        }
      />
    </section>
  );
}

function Incoming({ goTo }: { goTo: (t: Tab) => void }) {
  const loans = useQuery(api.loans.incoming);
  const decide = useMutation(api.loans.decide);
  const returned = useMutation(api.loans.markReturned);
  const { error, pending, run } = useAction();

  const waiting = loans?.filter((l) => l.status === "requested");
  const rest = loans?.filter((l) => l.status !== "requested");

  return (
    <section>
      <SectionHead
        title="Incoming requests"
        description="Neighbors who want to borrow your tools. Approve or decline, then mark the loan returned when the tool is back."
      />
      <ErrorLine error={error} />
      {loans === undefined ? (
        <SkeletonList rows={2} />
      ) : loans.length === 0 ? (
        <EmptyState
          title="Nobody has asked to borrow your tools yet"
          body="Requests show here as soon as a neighbor sends one"
          action={
            <button onClick={() => goTo("listings")} className={buttonClass("secondary", "md")}>
              List another tool
            </button>
          }
        />
      ) : (
        <div className="space-y-12">
          {waiting && waiting.length > 0 && (
            <div>
              <h3 className="mb-4 text-[15px] font-medium">Waiting for your answer</h3>
              {/* Each open request is a manila borrow slip: the one rich moment in the app. */}
              <ul className="flex flex-wrap gap-4">
                {waiting.map((l) => (
                  <li key={l._id} className="slip relative w-full rounded-xl p-5 pl-12 sm:w-auto sm:max-w-md sm:min-w-80">
                    <span
                      aria-hidden="true"
                      className="absolute top-6 left-5 size-3 rounded-full bg-page shadow-[0_0_0_3px_var(--slip-edge)]"
                    />
                    <h4 className="text-lg leading-snug font-medium break-words">{l.toolName}</h4>
                    <p className="mt-1 text-sm text-slip-ink-2">{l.borrowerName} asks to borrow it</p>
                    <DateRange start={l.startDate} end={l.endDate} className="mt-4 text-base text-slip-ink" />
                    <ActivityLine a={l.activity} onSlip />
                    <div className="mt-5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => run(() => decide({ loanId: l._id, approve: true }))}
                        className={buttonClass("slip")}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => run(() => decide({ loanId: l._id, approve: false }))}
                        className={buttonClass("slipQuiet")}
                      >
                        Decline
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {rest && rest.length > 0 && (
            <div>
              <h3 className="mb-4 text-[15px] font-medium">Answered</h3>
              <LoanList
                loans={rest}
                empty={null}
                actions={(l) =>
                  l.status === "approved" ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => run(() => returned({ loanId: l._id }))}
                      className={buttonClass("secondary")}
                    >
                      Mark returned
                    </button>
                  ) : null
                }
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Admin() {
  const loans = useQuery(api.loans.all);
  const users = useQuery(api.users.list);
  const setTrusted = useMutation(api.users.setTrustedLender);
  const { error, run } = useAction();
  return (
    <div className="space-y-12">
      <section>
        <SectionHead
          title="Users"
          description="Trusted Lender adds a mark next to the user's tools"
        />
        <ErrorLine error={error} />
        {users === undefined ? (
          <SkeletonList rows={2} />
        ) : users.length === 0 ? (
          <EmptyState title="No users yet" />
        ) : (
          <Panel className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-[13px] text-muted">
                  <th scope="col" className="px-5 py-3 font-normal">Name</th>
                  <th scope="col" className="px-5 py-3 font-normal">Email</th>
                  <th scope="col" className="px-5 py-3 font-normal">Role</th>
                  <th scope="col" className="px-5 py-3 font-normal">Trusted Lender</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {users.map((u) => (
                  <tr key={u._id} className="transition-colors duration-150 hover:bg-raised">
                    <td className="px-5 py-2 font-medium break-words">{u.name}</td>
                    <td className="px-5 py-2 font-mono text-[13px] break-all text-text-2">{u.email}</td>
                    <td className="px-5 py-2 text-text-2">{cap(u.role)}</td>
                    <td className="px-5 py-1">
                      <label className="inline-flex h-11 cursor-pointer items-center gap-2 text-text-2">
                        <input
                          type="checkbox"
                          checked={u.trustedLender}
                          onChange={(e) => run(() => setTrusted({ userId: u._id, trusted: e.target.checked }))}
                          className="size-4 cursor-pointer accent-accent"
                        />
                        <span className="sr-only">Trusted Lender: {u.name}</span>
                        <span aria-hidden="true">{u.trustedLender ? "Yes" : "No"}</span>
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}
      </section>

      <FailedDeliveries />

      <section>
        <SectionHead title="All loans" description="Every loan on the board, with its latest notification" />
        <LoanList loans={loans} empty={<EmptyState title="No loans yet" />} />
      </section>
    </div>
  );
}

function FailedDeliveries() {
  const failed = useQuery(api.outbox.failed);
  const retry = useMutation(api.outbox.retry);
  const { error, pending, run } = useAction();
  return (
    <section>
      <SectionHead
        title="Failed n8n deliveries"
        description="Notifications that n8n did not accept. Retry sends them again."
      />
      <ErrorLine error={error} />
      {failed === undefined ? (
        <SkeletonList rows={1} />
      ) : failed.length === 0 ? (
        <EmptyState title="No failed deliveries" body="Every notification reached n8n" />
      ) : (
        <Panel>
          <ul className="divide-y divide-line">
            {failed.map((f) => (
              <li
                key={f._id}
                className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <h3 className="font-mono text-sm">{f.event}</h3>
                    <Status tone="bad">
                      {f.attempts} {f.attempts === 1 ? "attempt" : "attempts"}
                    </Status>
                  </div>
                  {f.lastError && (
                    <p className="mt-1 text-sm break-words text-danger">{f.lastError}</p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => retry({ id: f._id }))}
                  className={buttonClass("secondary")}
                >
                  {pending ? "Retrying…" : "Retry"}
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </section>
  );
}
