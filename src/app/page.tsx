"use client";

import Link from "next/link";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { SignInButton, Show } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Wordmark, buttonClass, cap } from "@/components/ui";
import { AccountBar } from "@/components/AccountBar";

// Tags never hang perfectly straight. Fixed tilts, so the board looks the same on every render.
const TILTS = ["-2.5deg", "1.5deg", "-1deg", "2.5deg", "-1.5deg", "1deg"];

function Hang({ index, children }: { index: number; children: ReactNode }) {
  return (
    <li className="hang" style={{ "--tilt": TILTS[index % TILTS.length] } as CSSProperties}>
      <div className="tag">
        <div className="tag-face flex min-h-28 flex-col">
          <span className="tag-hole" aria-hidden="true" />
          {children}
        </div>
      </div>
    </li>
  );
}

// Same cluster as /app. users.me returns null until the account row exists,
// so the name falls back to the Clerk profile.
function SignedInHeader() {
  const me = useQuery(api.users.me);
  return (
    <AccountBar
      name={me?.name}
      isAdmin={me?.role === "admin"}
      trusted={me?.trustedLender}
      action={
        <Link href="/app" className={buttonClass("secondary")}>
          Open LendLoop
        </Link>
      }
    />
  );
}

export default function Home() {
  const tools = useQuery(api.tools.listPublic);

  return (
    <div className="mx-auto w-full max-w-[1280px] px-6 lg:px-8">
      <header className="flex h-16 items-center justify-between">
        <Wordmark />
        <Suspense>
          <Show when="signed-in">
            <SignedInHeader />
          </Show>
        </Suspense>
      </header>

      <main
        id="main"
        className="grid items-center gap-12 py-12 lg:min-h-[calc(100svh-64px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-16"
      >
        <section aria-labelledby="hero-title">
          <h1
            id="hero-title"
            className="text-[40px] leading-[1.05] font-medium tracking-[-0.02em] sm:text-[56px] sm:tracking-[-0.03em] lg:text-[64px]"
          >
            Borrow what you need. Lend what you don&apos;t.
          </h1>
          <p className="mt-6 max-w-[36rem] text-lg leading-[1.6] text-text-2">
            The tools on your street, on one board. Ask to borrow one for the dates you need, or
            hang up a tool you can spare.
          </p>
          <div className="mt-8 min-h-12">
            <Suspense>
              <Show when="signed-out">
                <SignInButton mode="modal">
                  <button className={buttonClass("primary", "lg")}>Sign in to lend or borrow</button>
                </SignInButton>
              </Show>
              <Show when="signed-in">
                <Link href="/app" className={buttonClass("primary", "lg")}>
                  Open LendLoop
                </Link>
              </Show>
            </Suspense>
          </div>
          <p className="mt-4 text-sm text-muted">Owner names and dates show after you sign in</p>
        </section>

        <section aria-labelledby="board-title">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id="board-title" className="text-[15px] font-medium">
              Available now
            </h2>
            {tools && tools.length > 0 && (
              <p className="font-mono text-xs text-muted tabular-nums">
                {tools.length} {tools.length === 1 ? "tool" : "tools"}
              </p>
            )}
          </div>

          <div className="pegboard rounded-2xl px-6 pt-6 pb-8 sm:px-8 lg:min-h-80">
            {tools === undefined ? (
              <div role="status" aria-busy="true">
                <span className="sr-only">Loading tools…</span>
                <ul aria-hidden="true" className="grid grid-cols-2 gap-x-4 gap-y-6 opacity-60 sm:grid-cols-3">
                  {[0, 1, 2].map((i) => (
                    <Hang key={i} index={i}>
                      <span className="mt-auto block h-3 w-3/4 rounded-sm bg-tag-edge" />
                      <span className="mt-2 block h-2.5 w-1/2 rounded-sm bg-tag-edge" />
                    </Hang>
                  ))}
                </ul>
              </div>
            ) : tools.length === 0 ? (
              <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
                <Hang index={0}>
                  <p className="text-[15px] leading-snug font-medium">Nothing on the board yet</p>
                  <p className="mt-2 font-mono text-xs text-tag-ink-2">Sign in and hang up the first tool</p>
                </Hang>
              </ul>
            ) : (
              <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
                {tools.map((t, i) => (
                  <Hang key={t._id} index={i}>
                    <p className="text-[15px] leading-snug font-medium break-words">{t.name}</p>
                    <p className="mt-auto pt-3 font-mono text-xs text-tag-ink-2">{cap(t.category)}</p>
                  </Hang>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
