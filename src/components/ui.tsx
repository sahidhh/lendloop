"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(" ");
}

export function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const btnBase =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100";
const btnSizes = { sm: "h-9 px-3 text-sm", md: "h-10 px-4 text-sm", lg: "h-12 px-5 text-[15px]" };
const btnVariants = {
  primary: "bg-btn text-btn-ink hover:bg-btn-hover",
  secondary: "border border-line bg-raised text-text hover:border-field",
  ghost: "text-text-2 hover:bg-raised hover:text-text",
  danger: "text-danger hover:bg-raised",
  // On a manila slip: ink on paper, in both modes.
  slip: "bg-slip-ink text-slip hover:bg-slip-ink/85",
  slipQuiet: "border border-slip-ink/40 text-slip-ink hover:bg-slip-edge/60",
};

export function buttonClass(
  variant: keyof typeof btnVariants = "secondary",
  size: keyof typeof btnSizes = "sm",
): string {
  return cx(btnBase, btnSizes[size], btnVariants[variant]);
}

export const inputClass =
  "block h-10 w-full rounded-lg border border-field bg-card px-3 text-sm text-text placeholder:text-muted transition-colors duration-150 ease-out focus-visible:border-text-2";

export const textareaClass =
  "block min-h-20 w-full resize-y rounded-lg border border-field bg-card px-3 py-2 text-sm text-text placeholder:text-muted transition-colors duration-150 ease-out focus-visible:border-text-2";

export function Field({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-2 block text-sm font-medium">
        {label}
        {hint && <span className="ml-2 font-normal opacity-75">{hint}</span>}
      </label>
      {children}
    </div>
  );
}

const dots = {
  ok: "bg-[var(--dot-ok)]",
  warn: "bg-[var(--dot-warn)]",
  bad: "bg-[var(--dot-bad)]",
  info: "bg-[var(--dot-info)]",
  idle: "bg-[var(--dot-idle)]",
};
export type Tone = keyof typeof dots;

// Status is a word with a small coloured dot. The word carries the meaning; the dot helps scanning.
export function Status({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px] whitespace-nowrap text-text-2">
      <span aria-hidden="true" className={cx("size-2 shrink-0 rounded-full", dots[tone])} />
      {children}
    </span>
  );
}

export function TrustedMark() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-raised px-2 py-0.5 text-xs whitespace-nowrap text-text-2">
      <CheckIcon />
      Trusted Lender
    </span>
  );
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="mt-2 text-sm font-medium text-danger">
      {error}
    </p>
  ) : null;
}

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cx("rounded-2xl border border-line bg-card", className)}>{children}</div>
  );
}

export function SectionHead({
  id,
  title,
  description,
  aside,
}: {
  id?: string;
  title: string;
  description?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="min-w-0">
        <h2 id={id} className="text-xl font-medium">
          {title}
        </h2>
        {description && <p className="mt-1 max-w-[64ch] text-sm text-muted">{description}</p>}
      </div>
      {aside}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-line px-6 py-12 text-center">
      <TagGlyph className="mb-4 h-10 w-7 -rotate-6" />
      <p className="text-[15px] font-medium">{title}</p>
      {body && <p className="mt-1 max-w-[48ch] text-sm text-muted">{body}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function SkeletonList({ rows = 3, label = "Loading…" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <Panel className="divide-y divide-line">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex gap-4 p-5" aria-hidden="true">
            <div className="h-7 w-5 rounded bg-raised" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-1/3 rounded bg-raised" />
              <div className="h-3 w-1/2 rounded bg-raised" />
            </div>
          </div>
        ))}
      </Panel>
    </div>
  );
}

// Two-step destructive button: the first click asks, the second click acts.
export function ConfirmButton({
  label,
  prompt,
  confirmLabel,
  pending,
  onConfirm,
}: {
  label: string;
  prompt: string;
  confirmLabel: string;
  pending?: boolean;
  onConfirm: () => Promise<unknown>;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={buttonClass("danger")}>
        {label}
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2" role="group" aria-label={prompt}>
      <span className="text-sm text-text-2">{prompt}</span>
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          await onConfirm();
          setAsking(false);
        }}
        className={cx(buttonClass("secondary"), "text-danger")}
      >
        {pending ? "Working…" : confirmLabel}
      </button>
      <button type="button" onClick={() => setAsking(false)} className={buttonClass("ghost")}>
        Keep
      </button>
    </span>
  );
}

export function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 8.5 6.5 11.5 12.5 5" />
    </svg>
  );
}

export function BellIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3L4 11Z" />
      <path d="M6.5 14a1.5 1.5 0 0 0 3 0" />
    </svg>
  );
}

// The signature: a manila hang tag with a reinforced punched hole.
export function TagGlyph({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 28" className={cx("shrink-0", className)}>
      <path
        d="M5 1h10l4 4v21a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V5l4-4Z"
        className="fill-tag stroke-tag-edge"
        strokeWidth="1.5"
      />
      <circle cx="10" cy="6" r="2.5" className="fill-card stroke-tag-edge" strokeWidth="1.5" />
    </svg>
  );
}

export function Wordmark({ href = "/" }: { href?: string }) {
  return (
    <Link
      href={href}
      translate="no"
      className="inline-flex items-center gap-2 rounded-md text-lg font-medium"
    >
      <svg aria-hidden="true" viewBox="0 0 20 28" className="h-6 w-[18px] -rotate-12">
        <path
          d="M5 1h10l4 4v21a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V5l4-4Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <circle cx="10" cy="6" r="2.25" fill="none" stroke="currentColor" strokeWidth="1.75" />
      </svg>
      LendLoop
    </Link>
  );
}
