"use client";

import Link from "next/link";
import { Suspense } from "react";
import { SignInButton, Show, UserButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

export default function Home() {
  const tools = useQuery(api.tools.listPublic);

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-semibold">LendLoop</h1>
          <p className="mt-1 text-zinc-600">
            Borrow what you need. Lend what you don&apos;t.
          </p>
        </div>
        <Suspense>
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button className="rounded-md bg-zinc-900 px-4 py-2 text-white">
                Sign in to lend or borrow
              </button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            <div className="flex items-center gap-3">
              <Link href="/app" className="rounded-md bg-zinc-900 px-4 py-2 text-white">
                Open LendLoop
              </Link>
              <UserButton />
            </div>
          </Show>
        </Suspense>
      </header>

      <section className="mt-10">
        <h2 className="text-lg font-medium">Available now</h2>
        {tools === undefined ? (
          <p className="mt-3 text-zinc-500">Loading…</p>
        ) : tools.length === 0 ? (
          <p className="mt-3 text-zinc-500">No tools listed yet.</p>
        ) : (
          <ul className="mt-3 divide-y rounded-md border">
            {tools.map((t) => (
              <li key={t._id} className="flex justify-between px-4 py-3">
                <span>{t.name}</span>
                <span className="text-sm text-zinc-500">{t.category}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
