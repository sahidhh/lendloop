// Builds the n8n workflow JSON files from readable Code-node sources.
// Run: node n8n/build.mjs   (output: n8n/workflows/*.json)
import { writeFileSync } from "node:fs";

const ERROR_WF = "LLerrorHandler01";
const settings = { executionOrder: "v1", errorWorkflow: ERROR_WF };
const code = (name, js, pos, extra = {}) => ({
  name, type: "n8n-nodes-base.code", typeVersion: 2, position: pos,
  parameters: { mode: "runOnceForAllItems", jsCode: js.trim() }, ...extra,
});
const ifTrue = (name, expr, pos) => ({
  name, type: "n8n-nodes-base.if", typeVersion: 2, position: pos,
  parameters: {
    conditions: {
      options: { caseSensitive: true, leftValue: "", typeValidation: "strict" },
      conditions: [{ id: name, leftValue: `={{ ${expr} }}`, rightValue: true,
        operator: { type: "boolean", operation: "true", singleValue: true } }],
      combinator: "and",
    },
    options: {},
  },
});
const respond = (name, code, body, pos) => ({
  name, type: "n8n-nodes-base.respondToWebhook", typeVersion: 1.1, position: pos,
  parameters: { respondWith: "json", responseBody: body, options: { responseCode: code } },
});
const link = (...pairs) => {
  const c = {};
  for (const [from, to, out = 0] of pairs) {
    c[from] ??= { main: [] };
    while (c[from].main.length <= out) c[from].main.push([]);
    c[from].main[out].push({ node: to, type: "main", index: 0 });
  }
  return c;
};

// Shared HMAC helper, pasted into each Code node that signs or verifies.
const HMAC = `
const crypto = require('crypto');
const hmac = (secret, ts, body) =>
  crypto.createHmac('sha256', secret).update(ts + '.' + body).digest('hex');
`;

// ---------- 1. Loan events: Convex -> n8n ----------
const verify = code("Verify signature", HMAC + `
// Raw bytes as Convex signed them (webhook option "Raw Body").
const raw = (await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8');
const h = $input.first().json.headers;
const ts = h['x-lendloop-timestamp'] || '';
const sig = (h['x-lendloop-signature'] || '').replace(/^sha256=/, '');
const secret = $env.CONVEX_TO_N8N_SECRET;
let reason = null;
if (!secret) reason = 'secret not configured';
else if (!ts || !sig) reason = 'missing signature headers';
else if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) reason = 'stale timestamp';
else {
  const expected = Buffer.from(hmac(secret, ts, raw), 'hex');
  const got = Buffer.from(sig, 'hex');
  if (got.length !== expected.length || !crypto.timingSafeEqual(got, expected)) reason = 'bad signature';
}
if (reason) {
  console.log('[lendloop] rejected loan event: ' + reason);
  return [{ json: { valid: false } }];
}
return [{ json: { valid: true, event: JSON.parse(raw) } }];
`, [440, 300]);

const seen = code("Seen before?", `
// Idempotency: Convex retries until it gets a 2xx, so the same eventId can
// arrive twice. Ids are remembered only after the notification went out.
const store = $getWorkflowStaticData('global');
const ids = store.seenEventIds || [];
const e = $input.first().json.event;
return [{ json: { event: e, duplicate: ids.includes(e.eventId) } }];
`, [880, 200]);

const notify = code("Notify recipient (mock)", `
// Mock channel: logs the message. Swap this node for Email/Slack/Discord.
const e = $input.first().json.event;
const text = {
  'loan.requested': \`\${e.otherPartyName} asked to borrow your \${e.toolName} (\${e.startDate} to \${e.endDate}).\`,
  'loan.approved': \`\${e.otherPartyName} approved your request for the \${e.toolName}.\`,
  'loan.declined': \`\${e.otherPartyName} declined your request for the \${e.toolName}.\`,
  'loan.returned': \`\${e.otherPartyName} marked the \${e.toolName} as returned.\`,
}[e.event];
if (!text) throw new Error('unknown event ' + e.event);
console.log(\`[lendloop] notify \${e.recipient.email}: \${text}\`);
return [{ json: { eventId: e.eventId, to: e.recipient.email, text } }];
`, [1320, 100], { onError: "continueErrorOutput" });

const remember = code("Remember eventId", `
const store = $getWorkflowStaticData('global');
const ids = store.seenEventIds || [];
ids.push($input.first().json.eventId);
store.seenEventIds = ids.slice(-1000);
return [{ json: { ok: true } }];
`, [1540, 100]);

const loanEvents = {
  id: "LLloanEvents0001",
  name: "LendLoop: loan event notification",
  active: false,
  settings,
  nodes: [
    { name: "Loan event webhook", type: "n8n-nodes-base.webhook", typeVersion: 2, position: [220, 300],
      webhookId: "lendloop-loan-event",
      parameters: { httpMethod: "POST", path: "lendloop/loan-event", responseMode: "responseNode",
        options: { rawBody: true } } },
    verify,
    ifTrue("Signature valid?", "$json.valid", [660, 300]),
    seen,
    ifTrue("Duplicate?", "$json.duplicate", [1100, 200]),
    notify,
    remember,
    respond("Reply 200", 200, '={"ok":true}', [1760, 100]),
    respond("Reply 200 duplicate", 200, '={"ok":true,"duplicate":true}', [1320, 300]),
    respond("Reply 401", 401, '={"error":"unauthorized"}', [880, 420]),
    // A failed send must never look like success: 500 makes Convex retry.
    respond("Reply 500", 500, '={"error":"notification failed"}', [1540, 260]),
  ],
  connections: link(
    ["Loan event webhook", "Verify signature"],
    ["Verify signature", "Signature valid?"],
    ["Signature valid?", "Seen before?", 0],
    ["Signature valid?", "Reply 401", 1],
    ["Seen before?", "Duplicate?"],
    ["Duplicate?", "Reply 200 duplicate", 0],
    ["Duplicate?", "Notify recipient (mock)", 1],
    ["Notify recipient (mock)", "Remember eventId", 0],
    ["Notify recipient (mock)", "Reply 500", 1],
    ["Remember eventId", "Reply 200"],
  ),
};

// ---------- 2. Overdue reminders: n8n -> Convex ----------
const signedHttp = (name, method, path, pos) => ({
  name, type: "n8n-nodes-base.httpRequest", typeVersion: 4.2, position: pos,
  retryOnFail: true, maxTries: 3, waitBetweenTries: 5000,
  parameters: {
    method,
    url: `={{ $env.CONVEX_SITE_URL }}${path}`,
    sendHeaders: true,
    headerParameters: { parameters: [
      { name: "x-lendloop-timestamp", value: "={{ $json.ts }}" },
      { name: "x-lendloop-signature", value: "={{ 'sha256=' + $json.sig }}" },
    ] },
    ...(method === "POST"
      ? { sendBody: true, contentType: "raw", rawContentType: "application/json", body: "={{ $json.body }}" }
      : {}),
    options: {},
  },
});

const reminders = {
  id: "LLoverdueRemind1",
  name: "LendLoop: daily overdue reminders",
  active: false,
  settings,
  nodes: [
    { name: "Every day 09:00", type: "n8n-nodes-base.scheduleTrigger", typeVersion: 1.2, position: [220, 300],
      parameters: { rule: { interval: [{ triggerAtHour: 9 }] } } },
    { name: "Run now (manual)", type: "n8n-nodes-base.manualTrigger", typeVersion: 1, position: [220, 480], parameters: {} },
    code("Sign GET", HMAC + `
const ts = String(Math.floor(Date.now() / 1000));
return [{ json: { ts, sig: hmac($env.N8N_TO_CONVEX_SECRET, ts, '') } }];
`, [440, 300]),
    signedHttp("Fetch overdue loans", "GET", "/n8n/overdue", [660, 300]),
    { name: "One item per loan", type: "n8n-nodes-base.splitOut", typeVersion: 1, position: [880, 300],
      parameters: { fieldToSplitOut: "loans", options: {} } },
    code("Send reminder (mock)", `
// One failed send must not stop the others: each loan gets its own status.
return $input.all().map(({ json: l }) => {
  let status = 'sent';
  try {
    console.log(\`[lendloop] remind \${l.borrower.email}: please return the \${l.toolName} (due \${l.endDate}).\`);
  } catch (err) {
    status = 'failed';
  }
  return { json: { loanId: l.loanId, reminderKey: l.reminderKey, status } };
});
`, [1100, 300]),
    code("Sign write-back", HMAC + `
return $input.all().map(({ json }) => {
  const body = JSON.stringify({ loanId: json.loanId, reminderKey: json.reminderKey, status: json.status });
  const ts = String(Math.floor(Date.now() / 1000));
  return { json: { body, ts, sig: hmac($env.N8N_TO_CONVEX_SECRET, ts, body) } };
});
`, [1320, 300]),
    signedHttp("Write reminder status", "POST", "/n8n/reminder-status", [1540, 300]),
  ],
  connections: link(
    ["Every day 09:00", "Sign GET"],
    ["Run now (manual)", "Sign GET"],
    ["Sign GET", "Fetch overdue loans"],
    ["Fetch overdue loans", "One item per loan"],
    ["One item per loan", "Send reminder (mock)"],
    ["Send reminder (mock)", "Sign write-back"],
    ["Sign write-back", "Write reminder status"],
  ),
};

// ---------- 3. Error workflow ----------
const errors = {
  id: ERROR_WF,
  name: "LendLoop: error handler",
  active: false,
  settings: { executionOrder: "v1" },
  nodes: [
    { name: "On workflow error", type: "n8n-nodes-base.errorTrigger", typeVersion: 1, position: [220, 300], parameters: {} },
    code("Log failure", `
// Swap for Slack/email in production. Failed runs are never silent.
const { workflow, execution } = $input.first().json;
console.log(\`[lendloop] FAILED \${workflow.name} at node "\${execution.lastNodeExecuted}": \${execution.error?.message} (\${execution.url ?? execution.id})\`);
return [{ json: { logged: true } }];
`, [440, 300]),
  ],
  connections: link(["On workflow error", "Log failure"]),
};

for (const [file, wf] of [["loan-events", loanEvents], ["overdue-reminders", reminders], ["error-handler", errors]]) {
  writeFileSync(new URL(`./workflows/${file}.json`, import.meta.url), JSON.stringify(wf, null, 2) + "\n");
}
console.log("wrote 3 workflows");
