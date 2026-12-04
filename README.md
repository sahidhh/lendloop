# LendLoop

Borrow what you need. Lend what you don't.

A neighborhood tool-lending board: neighbors list tools, ask to borrow them for a date range, and get notifications and overdue reminders through n8n.

Stack: Next.js 16 (App Router), Clerk, Convex, n8n, TypeScript.

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>Next.js + Clerk] -- Clerk JWT --> C[(Convex<br/>queries, mutations,<br/>RBAC)]
  C -- "outbox row (same transaction)" --> O[(outbox)]
  O -- "scheduled action<br/>HMAC-signed POST, retries" --> W1[n8n: loan event<br/>notification]
  S[n8n: daily 09:00] -- "HMAC-signed GET /n8n/overdue" --> H[Convex HTTP actions]
  S -- "HMAC-signed POST /n8n/reminder-status" --> H
  H --> R[(reminders)]
  W1 -. on failure .-> E[n8n: error handler]
  S -. on failure .-> E
```

| Piece | Where |
|---|---|
| Data model | `convex/schema.ts`: users, tools, loans, outbox, reminders |
| Authorization | `convex/lib/auth.ts` (`requireUser`, `requireAdmin`), used by every function |
| Tools and loans | `convex/tools.ts`, `convex/loans.ts` |
| Outbox and delivery to n8n | `convex/outbox.ts` |
| Endpoints for n8n | `convex/http.ts`, `convex/reminders.ts` |
| HMAC | `convex/lib/hmac.ts` (Convex side), shared helper in `n8n/build.mjs` (n8n side) |
| UI | `src/app/page.tsx` (public pegboard), `src/app/app/page.tsx` (signed in), `src/components/` (identicon avatar, account bar, shared UI), `src/app/icon.svg` (favicon, light/dark) |
| Workflows | `n8n/workflows/*.json`, generated from `n8n/build.mjs` |

### Roles

- `user`: creates, edits and deletes only their own listings; requests to borrow other people's tools; approves or declines requests on their own tools; marks their own loans as returned.
- `admin`: everything a user can do, plus remove any listing, see all loans and users, mark a lender as Trusted Lender, and retry failed n8n deliveries.

Every rule is enforced in Convex functions. The UI only hides buttons. Proxy (`src/proxy.ts`) does an early redirect for `/app`, but it is not the security boundary.

Roles live in the Convex `users` table, not in Clerk metadata. The only way to grant admin is a CLI-only internal mutation (see setup), so no browser call can raise a role.

## Automation

### 1. Loan event notification (Convex -> n8n)

When a request is created, approved, declined or returned, the same Convex mutation writes the loan change and an `outbox` row. Both commit, or neither does (transactional outbox). A scheduled action then sends the event to n8n.

- **Signed:** `x-lendloop-signature: sha256=HMAC_SHA256(secret, "<timestamp>.<raw body>")` and `x-lendloop-timestamp`. n8n verifies with a constant-time compare and rejects timestamps older than 5 minutes (replay window).
- **Retries:** if n8n is down or answers anything other than `{"ok":true}`, the event stays `pending` and is retried after 1 min, 5 min, 25 min and 2 h. After 5 failed attempts it is marked `failed`. Admins see failed deliveries in the Admin tab and can retry them.
- **Idempotent:** the payload carries `eventId` (the outbox row id). n8n remembers delivered ids (workflow static data, last 1,000) and answers a repeat with `{"ok":true,"duplicate":true}`, without notifying twice. The id is stored only after the notification succeeds, so a failed send can be retried.
- **Never silent:** if the notification step fails, n8n answers HTTP 500 (so Convex retries) and the error workflow logs the failure.

The notification channel is a logged mock: the "Notify recipient (mock)" Code node writes the message to the n8n log. Swap that one node for Email, Slack or Discord.

### 2. Daily overdue reminders (n8n -> Convex)

A schedule trigger (09:00 daily, plus a "Run now" manual trigger) does this:

1. `GET /n8n/overdue`, signed. Convex returns approved loans past their end date that have no reminder sent today.
2. Sends one reminder per borrower (mock, logged).
3. `POST /n8n/reminder-status`, signed, with `{loanId, reminderKey, status}`.

`reminderKey` is `<loanId>:<date>`. Convex keeps one row per key, so a retried write-back changes nothing (`{"duplicate":true}`) and a second run on the same day sends no second reminder. The HTTP nodes retry 3 times, 5 s apart. Each reminder gets its own status, so one failure does not stop the others.

### 3. Error handler

Both workflows set "LendLoop: error handler" as their error workflow. It logs the workflow, the failing node, the message and the execution link.

## Security and data minimization

- **Secrets:** two separate secrets, one per direction (`CONVEX_TO_N8N_SECRET`, `N8N_TO_CONVEX_SECRET`). They live in Convex environment variables and in n8n's environment (`n8n/.env`, git-ignored). The workflow JSON reads `$env`, and `git grep` for secrets in `n8n/workflows` finds nothing.
- **Public page:** returns only tool name and category, with no owner and no description (`tools.listPublic`).
- **Payload to n8n:** only the recipient's name and email, the other party's display name, the tool name, the dates and the event. No user ids, no tool description, no email of the other party.
- **Overdue list:** only the borrower's name and email, the tool name and the due date.
- **Clerk session token:** carries `name` and `email` as custom claims, so Convex can store a display name and the address n8n needs without keeping a Clerk secret key on the Convex side.
- **Errors:** Convex returns readable messages (`ConvexError`) for expected failures. The HTTP endpoints answer a bare `401` and log the reason only on the server.
- **Validation:** field lengths, date format and order, no borrowing your own tool, no overlapping approved loans, one open request per borrower per tool.

## Local setup

Requirements: Node 20.9+, a Clerk account. Docker is optional (for n8n).

```bash
npm install
cp .env.example .env.local
```

**1. Clerk.** Create an application with email sign-in. Put the publishable and secret keys in `.env.local`. Then:

- Integrations -> Convex -> Activate. Copy the Frontend API URL.
- Sessions -> Customize session token, add:

```json
{ "name": "{{user.full_name}}", "email": "{{user.primary_email_address}}" }
```

**2. Convex.** Run `npx convex dev` and pick a local deployment. It writes `NEXT_PUBLIC_CONVEX_URL` to `.env.local`. In a second terminal:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
npx convex env set CONVEX_TO_N8N_SECRET <secret 1>
npx convex env set N8N_TO_CONVEX_SECRET <secret 2>
npx convex env set N8N_LOAN_EVENT_URL http://127.0.0.1:5678/webhook/lendloop/loan-event
```

**3. n8n.** `cp n8n/.env.example n8n/.env` and fill in the same two secrets. Then either:

- Docker: `docker compose up`. It imports and publishes the three workflows on start.
- Without Docker: `npx n8n import:workflow --separate --input=n8n/workflows`, then `npx n8n publish:workflow --id=<id>` for `LLerrorHandler01`, `LLloanEvents0001` and `LLoverdueRemind1`, then load `n8n/.env` into your shell and run `npx n8n start`.

**4. App.** `npm run dev`, open http://localhost:3000 and sign in.

**5. Make yourself admin** (sign in once first):

```bash
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

### Try the automations

```bash
npm run test:webhook   # signed, replayed, tampered, stale, wrong-secret calls to the n8n webhook
npm run seed:overdue   # creates an approved loan that ended yesterday
```

Then open the "LendLoop: daily overdue reminders" workflow in n8n and click "Execute workflow" (or wait for 09:00). The loan shows "Reminder sent just now" in the app. To see a retry, stop n8n, request a tool, and start n8n again: the event arrives on the next retry.

### Verified

Tested locally (Windows, n8n 2.35.7 via npx, Convex local backend):

- Role denials: deleting another user's tool, approving your own request, admin-only views.
- Webhook: signed -> 200; same event again -> duplicate, no second notification; tampered body, stale timestamp, wrong secret -> 401.
- n8n down when a request was made: attempts failed with "connection refused", stayed `pending`, and the event was delivered once n8n was back.
- Notification step failing -> 500 + error workflow log, event stays `pending`.
- Overdue run -> reminder + write-back; second run -> no loans; replayed write-back -> duplicate.

## What I would change for production

- **Notification channel:** a real email provider node, with its own retry and a bounce/opt-out check.
- **Event dedupe store:** n8n static data is fine for one instance. With queue mode or several workers, keep delivered ids in Redis or Postgres with a unique key.
- **Dead letters:** alert (Slack/PagerDuty) when an outbox row reaches `failed`, not only the admin tab.
- **Key rotation:** accept two secrets during a rotation window (current + previous).
- **Timezones:** "overdue" uses the server's UTC date. Store the community's timezone and compute due dates in it.
- **Removed listings:** removing a tool deletes its loans. Production should soft-delete to keep loan history and an audit log of admin actions.
- **Rate limits** on mutations and on the public list, and pagination once listings grow.
- **Dependencies:** `npm audit` reports a high-severity `ws` advisory through the Convex client (pong-flood DoS). Track the upstream fix before deploying.
