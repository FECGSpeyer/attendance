// Checks of the Telegram account link (link.ts): taking over another account,
// expired and reused tokens, old userId links and the webhook secret.
// Run: node --experimental-strip-types --test supabase/functions/attendix-bot/link.test.ts
//  or: deno test supabase/functions/attendix-bot/link.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  hashLinkToken,
  issueLinkToken,
  LINK_TOKEN_KEEP_MS,
  LINK_TOKEN_TTL_MS,
  linkedAccountText,
  linkInvalidText,
  linkTelegramChat,
  LINK_TOKEN_MAX_PER_WINDOW,
  LINK_TOKEN_WINDOW_MS,
  isUnlinkCommand,
  maskEmail,
  parseStartPayload,
  sameText,
  unlinkedText,
  unlinkTelegramChat,
  webhookAuthorized,
} from "./link.ts";
import type { LinkTokenStore } from "./link.ts";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const NO_SETTINGS = "33333333-3333-4333-8333-333333333333";
const ADMIN_CHAT = 1001;
const ATTACKER_CHAT = 6666;
const BOT = "attendix_bot";

type TokenRow = { token_hash: string; user_id: string; created_at: string; expires_at: string; used_at: string | null };

/**
 * In-memory telegram_link_tokens + notifications with the semantics of the
 * queries in index.ts and of the RPC telegram_link_token_issue.
 */
function memoryStore() {
  const tokens: TokenRow[] = [];
  const notifications = new Map<string, { telegram_chat_id: string; language: string | null }>([
    [ADMIN, { telegram_chat_id: String(ADMIN_CHAT), language: "de" }],
    [MEMBER, { telegram_chat_id: "", language: "en" }],
  ]);
  const store: LinkTokenStore = {
    async issueToken({ userId, tokenHash, ttlMs, max, windowMs, now }) {
      const at = now.toISOString();
      const since = new Date(now.getTime() - windowMs).toISOString();
      if (tokens.filter((r) => r.user_id === userId && r.created_at > since).length >= max) return null;
      for (const r of tokens) if (r.user_id === userId && r.used_at === null && r.expires_at > at) r.expires_at = at;
      const expires = new Date(now.getTime() + ttlMs).toISOString();
      tokens.push({ token_hash: tokenHash, user_id: userId, created_at: at, expires_at: expires, used_at: null });
      const cutoff = new Date(now.getTime() - LINK_TOKEN_KEEP_MS).toISOString();
      for (let i = tokens.length - 1; i >= 0; i--) if (tokens[i].expires_at < cutoff) tokens.splice(i, 1);
      return expires;
    },
    async consumeToken(tokenHash, now) {
      const row = tokens.find((r) => r.token_hash === tokenHash && r.used_at === null && r.expires_at > now);
      if (!row) return null;
      row.used_at = now;
      return row.user_id;
    },
    async setChatId(userId, chatId) {
      const row = notifications.get(userId);
      if (!row) return { found: false, language: null };
      row.telegram_chat_id = chatId;
      return { found: true, language: row.language };
    },
    async clearChat(chatId) {
      let count = 0;
      for (const row of notifications.values()) {
        if (row.telegram_chat_id === chatId) { row.telegram_chat_id = ""; count++; }
      }
      return count;
    },
  };
  return { store, tokens, notifications };
}

async function issued(store: LinkTokenStore, userId: string, now: Date = new Date()) {
  const result = await issueLinkToken(store, userId, BOT, now);
  assert.equal(result.ok, true);
  return result as { ok: true; url: string; expiresAt: string };
}

const startOf = (url: string) => `/start ${new URL(url).searchParams.get("start")}`;

test("the link carries a one-time token, never the account id", async () => {
  const { store, tokens } = memoryStore();
  const now = new Date("2026-12-14T10:00:00Z");
  const { url, expiresAt } = await issued(store, MEMBER, now);
  const token = new URL(url).searchParams.get("start")!;
  assert.match(url, /^https:\/\/t\.me\/attendix_bot\?start=l[A-Za-z0-9_-]{43}$/);
  assert.ok(!url.includes(MEMBER));
  assert.ok(token.length <= 64, "Telegram allows at most 64 characters");
  assert.equal(expiresAt, new Date(now.getTime() + LINK_TOKEN_TTL_MS).toISOString());
  // Only the hash is stored.
  assert.equal(tokens.length, 1);
  assert.equal(tokens[0].token_hash, await hashLinkToken(token));
  assert.notEqual(tokens[0].token_hash, token);
  assert.equal(tokens[0].user_id, MEMBER);
});

test("a token links exactly the account it was made for", async () => {
  const { store, notifications } = memoryStore();
  const now = new Date("2026-12-14T10:00:00Z");
  const { url } = await issued(store, MEMBER, now);
  const result = await linkTelegramChat(store, startOf(url), 4242, new Date(now.getTime() + 60_000));
  assert.deepEqual(result, { outcome: "linked", language: "en", userId: MEMBER });
  assert.equal(notifications.get(MEMBER)!.telegram_chat_id, "4242");
  assert.equal(notifications.get(ADMIN)!.telegram_chat_id, String(ADMIN_CHAT));
});

test("hijack: /start <admin's userId> no longer moves the admin's Telegram", async () => {
  const { store, notifications } = memoryStore();
  for (const text of [`/start ${ADMIN}`, `/start ${ADMIN.toUpperCase()}`, `/start@attendix_bot ${ADMIN}`]) {
    const result = await linkTelegramChat(store, text, ATTACKER_CHAT);
    assert.equal(result.outcome, "invalid", text);
  }
  assert.equal(notifications.get(ADMIN)!.telegram_chat_id, String(ADMIN_CHAT));
});

test("hijack: a member's own token never links the admin", async () => {
  const { store, notifications } = memoryStore();
  const { url } = await issued(store, MEMBER);
  await linkTelegramChat(store, startOf(url), ATTACKER_CHAT);
  assert.equal(notifications.get(ADMIN)!.telegram_chat_id, String(ADMIN_CHAT));
  assert.equal(notifications.get(MEMBER)!.telegram_chat_id, String(ATTACKER_CHAT));
});

test("hijack: made-up or altered tokens are refused", async () => {
  const { store, notifications } = memoryStore();
  const { url } = await issued(store, ADMIN);
  const real = new URL(url).searchParams.get("start")!;
  const altered = real.slice(0, -1) + (real.endsWith("A") ? "B" : "A");
  for (const text of [`/start ${altered}`, `/start l${"A".repeat(43)}`, `/start ${real}x`, `/start ${real.slice(1)}`]) {
    assert.equal((await linkTelegramChat(store, text, ATTACKER_CHAT)).outcome, "invalid", text);
  }
  assert.equal(notifications.get(ADMIN)!.telegram_chat_id, String(ADMIN_CHAT));
});

test("an expired token is refused", async () => {
  const { store, notifications } = memoryStore();
  const now = new Date("2026-12-14T10:00:00Z");
  const { url } = await issued(store, MEMBER, now);
  const later = new Date(now.getTime() + LINK_TOKEN_TTL_MS);
  assert.equal((await linkTelegramChat(store, startOf(url), 4242, later)).outcome, "invalid");
  assert.equal(notifications.get(MEMBER)!.telegram_chat_id, "");
});

test("a used token cannot be used again (not even by another chat)", async () => {
  const { store, notifications } = memoryStore();
  const { url } = await issued(store, MEMBER);
  assert.equal((await linkTelegramChat(store, startOf(url), 4242)).outcome, "linked");
  assert.equal((await linkTelegramChat(store, startOf(url), ATTACKER_CHAT)).outcome, "invalid");
  assert.equal((await linkTelegramChat(store, startOf(url), 4242)).outcome, "invalid");
  assert.equal(notifications.get(MEMBER)!.telegram_chat_id, "4242");
});

test("a new link ends the account's open one; old rows are cleaned up", async () => {
  const { store, tokens } = memoryStore();
  const now = new Date("2026-12-14T10:00:00Z");
  const first = await issued(store, MEMBER, now);
  const second = await issued(store, MEMBER, now);
  assert.equal((await linkTelegramChat(store, startOf(first.url), 4242, now)).outcome, "invalid");
  assert.equal((await linkTelegramChat(store, startOf(second.url), 4242, now)).outcome, "linked");
  // Rows stay until LINK_TOKEN_KEEP_MS after they expired, then go.
  const muchLater = new Date(now.getTime() + LINK_TOKEN_TTL_MS + LINK_TOKEN_KEEP_MS + 1000);
  await issued(store, ADMIN, muchLater);
  assert.deepEqual(tokens.map((r) => r.user_id), [ADMIN]);
});

test("rate limit: at most LINK_TOKEN_MAX_PER_WINDOW links per account and window", async () => {
  const { store } = memoryStore();
  const now = new Date("2026-12-14T10:00:00Z");
  for (let i = 0; i < LINK_TOKEN_MAX_PER_WINDOW; i++) await issued(store, MEMBER, new Date(now.getTime() + i * 1000));
  const refused = await issueLinkToken(store, MEMBER, BOT, new Date(now.getTime() + 10_000));
  assert.deepEqual(refused, { ok: false, error: "rate_limited" });
  // Other accounts are not affected.
  await issued(store, ADMIN, new Date(now.getTime() + 10_000));
  // After the window it works again.
  await issued(store, MEMBER, new Date(now.getTime() + LINK_TOKEN_WINDOW_MS + 1000));
});

test("forwarded link: /trennen in the chat undoes it without access to the other account", async () => {
  const { store, notifications } = memoryStore();
  // The attacker forwards a link of their own account (MEMBER) to the victim's chat.
  const { url } = await issued(store, MEMBER);
  const victimChat = 7777;
  assert.equal((await linkTelegramChat(store, startOf(url), victimChat)).outcome, "linked");
  assert.equal(notifications.get(MEMBER)!.telegram_chat_id, String(victimChat));
  for (const text of ["/trennen", "/trennen@attendix_bot", "/unlink", "/stop", " /TRENNEN "]) assert.ok(isUnlinkCommand(text), text);
  assert.ok(!isUnlinkCommand("/trennen jetzt"));
  assert.ok(!isUnlinkCommand("/start"));
  assert.equal(await unlinkTelegramChat(store, victimChat), 1);
  assert.equal(notifications.get(MEMBER)!.telegram_chat_id, "");
  // Other chats stay linked; a second /trennen finds nothing.
  assert.equal(notifications.get(ADMIN)!.telegram_chat_id, String(ADMIN_CHAT));
  assert.equal(await unlinkTelegramChat(store, victimChat), 0);
  assert.ok(unlinkedText("de", 1).includes("einem Attendix-Konto"));
  assert.ok(unlinkedText("de", 2).includes("2 Attendix-Konten"));
  assert.ok(unlinkedText("en", 0).includes("not connected"));
  assert.ok(linkedAccountText("de", "an***@example.org").includes("/trennen"));
});

test("sameText compares in constant time, also for different lengths", () => {
  assert.equal(sameText("abc", "abc"), true);
  assert.equal(sameText("abc", "abd"), false);
  assert.equal(sameText("abc", "abcd"), false);
  assert.equal(sameText("", ""), true);
  assert.equal(sameText("abc\u0000", "abc"), false);
});

test("an account without notification settings gets notFound, nobody else is linked", async () => {
  const { store, notifications } = memoryStore();
  const { url } = await issued(store, NO_SETTINGS);
  assert.equal((await linkTelegramChat(store, startOf(url), 4242)).outcome, "notFound");
  assert.equal(notifications.get(ADMIN)!.telegram_chat_id, String(ADMIN_CHAT));
  assert.equal(notifications.get(MEMBER)!.telegram_chat_id, "");
});

test("start parameters", () => {
  assert.deepEqual(parseStartPayload("/start"), { kind: "none" });
  assert.deepEqual(parseStartPayload("/start@attendix_bot"), { kind: "none" });
  assert.deepEqual(parseStartPayload(`/start ${ADMIN}`), { kind: "invalid" });
  assert.deepEqual(parseStartPayload("/start a b"), { kind: "invalid" });
  assert.deepEqual(parseStartPayload("/startl" + "A".repeat(43)), { kind: "invalid" });
  const token = "l" + "A".repeat(43);
  assert.deepEqual(parseStartPayload(`/start ${token}`), { kind: "token", token });
  assert.ok(linkInvalidText("de").includes("„Verbinden“"));
  assert.ok(linkInvalidText("en").includes("“Connect”"));
  assert.equal(linkInvalidText("ru"), linkInvalidText("de"));
});

test("webhook: updates need the configured secret", () => {
  assert.equal(webhookAuthorized("s3cret-value", "s3cret-value"), true);
  assert.equal(webhookAuthorized("s3cret-value", "s3cret-valuX"), false);
  assert.equal(webhookAuthorized("s3cret-value", null), false);
  assert.equal(webhookAuthorized("s3cret-value", ""), false);
  // Not configured: refuse instead of accepting everything.
  assert.equal(webhookAuthorized(undefined, null), false);
  assert.equal(webhookAuthorized("", ""), false);
  assert.equal(webhookAuthorized(undefined, "anything"), false);
});

test("index.ts: the queries keep the guarantees the memory store assumes", () => {
  const source = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
  const consume = source.slice(source.indexOf("async consumeToken"), source.indexOf("async setChatId"));
  assert.match(consume, /\.update\(\{ used_at: now \}\)/);
  assert.match(consume, /\.eq\('token_hash', tokenHash\)/);
  assert.match(consume, /\.is\('used_at', null\)/);
  assert.match(consume, /\.gt\('expires_at', now\)/);
  const setChat = source.slice(source.indexOf("async setChatId"), source.indexOf("async clearChat"));
  assert.match(setChat, /\.eq\('id', userId\)/);
  // The chat is only ever stored through the token flow; /trennen only clears.
  assert.equal(source.match(/telegram_chat_id: chatId/g)?.length, 1);
  assert.equal(source.match(/telegram_chat_id:/g)?.length, 2);
  const clear = source.slice(source.indexOf("async clearChat"), source.indexOf("async function handleUnlink"));
  assert.match(clear, /telegram_chat_id: ''/);
  assert.match(clear, /\.eq\('telegram_chat_id', chatId\)/);
  assert.ok(!/UUID_RE/.test(source), "no userId links any more");
  assert.match(source, /webhookAuthorized\(webhookSecret, req\.headers\.get\('X-Telegram-Bot-Api-Secret-Token'\)\)/);
  // link_token needs the signed-in user (JWT), the account comes from there.
  const start = source.indexOf("async function handleLinkToken");
  const handler = source.slice(start, source.indexOf("\n}\n", start));
  assert.match(handler, /userIdFromJwt\(req\)/);
  assert.match(handler, /issueLinkToken\(linkStore, userId, BOT_USERNAME\)/);
  assert.match(handler, /429/);
});

// The SQL lives in FECGSpeyer/attendix (supabase/sql/telegram_link_tokens.sql); in a
// checkout without it (FECGSpeyer/attendance) this check is skipped.
const LINK_SQL = new URL("../../sql/telegram_link_tokens.sql", import.meta.url);

test("SQL: the RPC behind issueToken has the parameters index.ts sends and locks per account", {
  skip: !existsSync(LINK_SQL) && "telegram_link_tokens.sql is not in this repo",
}, () => {
  const source = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
  const sql = readFileSync(LINK_SQL, "utf8");
  const issue = source.slice(source.indexOf("async issueToken"), source.indexOf("async consumeToken"));
  assert.match(issue, /rpc\('telegram_link_token_issue'/);
  for (const param of ["p_user_id", "p_token_hash", "p_ttl_seconds", "p_max", "p_window_seconds"]) {
    assert.match(issue, new RegExp(`${param}:`), param);
    assert.match(sql, new RegExp(`${param} `), param);
  }
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /revoke all on function public\.telegram_link_token_issue[^;]*from public, anon, authenticated;/);
  assert.match(sql, /grant execute on function public\.telegram_link_token_issue[^;]*to service_role;/);
  assert.match(sql, /if current_user in \('service_role', 'postgres', 'supabase_admin'\) then/);
  assert.match(sql, /create table if not exists public\.telegram_card_link_uses/);
});

test("the bot names the linked account, masked", () => {
  assert.equal(maskEmail("anna@example.org"), "an***@example.org");
  assert.equal(maskEmail("a@example.org"), "a***@example.org");
  assert.equal(maskEmail(null), null);
  assert.equal(maskEmail("no-mail"), null);
  assert.ok(linkedAccountText("de", "an***@example.org").startsWith("Konto: an***@example.org."));
  assert.ok(linkedAccountText("en", "an***@example.org").startsWith("Account: an***@example.org."));
  // "$&" and "$'" in an address are kept literally (no replacement patterns).
  assert.ok(linkedAccountText("de", "a$&b***@example.org").startsWith("Konto: a$&b***@example.org."));
  assert.ok(linkedAccountText("de", "a$'***@example.org").startsWith("Konto: a$'***@example.org."));
});

test("roles: only leaders post cards, only conductors see the counts", () => {
  const card = readFileSync(new URL("./card.ts", import.meta.url), "utf8");
  const index = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
  // canMutateAttendanceDetail in the app: admin, responsible, voiceLeaderHelper.
  assert.match(card, /export const CARD_POST_ROLES = \[1, 5, 9\];/);
  // Role.isConductor: admin, viewer, responsible (Helfer may be limited to their group).
  assert.match(card, /export const COUNT_ROLES = \[1, 3, 5\];/);
  assert.ok(!/MANAGER_ROLES/.test(card + index));
  const start = index.indexOf("async function handleCardLink");
  const handler = index.slice(start, index.indexOf("\n}\n", start));
  assert.match(handler, /!CARD_POST_ROLES\.includes\(Number\(tu\.role\)\)/);
  assert.match(handler, /\.eq\('tenantId', att\.tenantId\)/);
});

test("app calls need a Bearer token; Mini App reasons are trimmed and limited", () => {
  const index = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
  const miniapp = readFileSync(new URL("./miniapp.ts", import.meta.url), "utf8");
  const start = index.indexOf("async function userIdFromJwt");
  const fn = index.slice(start, index.indexOf("\n}\n", start));
  assert.match(fn, /\/\^Bearer\\s\+\(\\S\+\)\$\/i\.exec/);
  assert.match(fn, /if \(!m\) \{ return null; \}/);
  assert.match(index, /const reason = Array\.from\(String\(body\.reason \?\? ''\)\.trim\(\)\)\.slice\(0, REASON_MAX\)\.join\(''\);/);
  assert.match(index, /applySelfStatus\(supabase, loaded, p\.personId, wanted, reason,/);
  assert.match(miniapp, /var reason = Array\.from\(\(state\.reason \|\| ''\)\.trim\(\)\)\.slice\(0, 300\)\.join\(''\);/);
  assert.match(miniapp, /reason: reason \}/);
  const config = readFileSync(new URL("./config.toml", import.meta.url), "utf8");
  assert.match(config, /\[functions\.attendix-bot\]\s+verify_jwt\s*=\s*false/);
});
