// Checks of the "send card" link (telegram.ts): it expires and its signature
// covers the expiry; index.ts uses it only once (telegram_card_link_uses).
// Run: node --experimental-strip-types --test supabase/functions/attendix-bot/card_link.test.ts
//  or: deno test supabase/functions/attendix-bot/card_link.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CARD_LINK_TTL_MS, cardLinkPayload, verifyCardStart } from "./telegram.ts";

const TOKEN = "123456:test-bot-token";
const NOW = new Date("2026-12-14T10:00:00Z");

test("a fresh link posts the card of its Termin", async () => {
  const payload = await cardLinkPayload(TOKEN, 4711, NOW);
  assert.match(payload, /^c4711_[0-9a-z]{1,8}_[A-Za-z0-9_-]{16}$/);
  assert.ok(payload.length <= 64, "Telegram allows at most 64 characters");
  const later = new Date(NOW.getTime() + CARD_LINK_TTL_MS - 60_000);
  for (const text of [`/start ${payload}`, `/start@attendix_bot ${payload}`]) {
    const result = await verifyCardStart(TOKEN, text, later);
    assert.ok(result && result.ok, text);
    assert.equal(result.attendanceId, 4711);
    assert.equal(result.signature, payload.split("_")[2]);
  }
  // The longest id still fits.
  assert.ok((await cardLinkPayload(TOKEN, 999_999_999_999_999, NOW)).length <= 64);
});

test("an expired link is refused", async () => {
  const payload = await cardLinkPayload(TOKEN, 4711, NOW);
  const expired = new Date(NOW.getTime() + CARD_LINK_TTL_MS + 1000);
  assert.deepEqual(await verifyCardStart(TOKEN, `/start ${payload}`, expired), { ok: false });
});

test("changing the Termin, the expiry or the signature breaks the link", async () => {
  const payload = await cardLinkPayload(TOKEN, 4711, NOW);
  const [, expires, sig] = payload.split("_");
  const longer = (parseInt(expires, 36) + 365 * 24 * 3600).toString(36);
  const flipped = sig.slice(0, -1) + (sig.endsWith("A") ? "B" : "A");
  for (const changed of [`c4712_${expires}_${sig}`, `c4711_${longer}_${sig}`, `c4711_${expires}_${flipped}`]) {
    assert.deepEqual(await verifyCardStart(TOKEN, `/start ${changed}`, NOW), { ok: false }, changed);
  }
  // Another bot token (another server) never accepts it.
  assert.deepEqual(await verifyCardStart("999:other", `/start ${payload}`, NOW), { ok: false });
});

test("old links without expiry and other texts are no card command", async () => {
  assert.equal(await verifyCardStart(TOKEN, "/start c4711_AAAAAAAAAAAAAAAA", NOW), null);
  assert.equal(await verifyCardStart(TOKEN, "/start", NOW), null);
  assert.equal(await verifyCardStart(TOKEN, `/start l${"A".repeat(43)}`, NOW), null);
});

test("index.ts: a card link is used once, before the card is posted", () => {
  const source = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
  const post = source.slice(source.indexOf("async function postCard"), source.indexOf("async function cardByKey"));
  const use = post.indexOf("useCardLink(start.signature, start.attendanceId)");
  assert.ok(use > 0, "postCard uses the link");
  assert.ok(use < post.indexOf("'sendMessage'"), "before the card is sent");
  assert.match(post, /OLD_CARD_START_RE\.test\(text\)/);
  // Promise<boolean>: true = the message was handled, a bare `return;` would
  // make the caller answer a second time.
  assert.ok(!/return;/.test(post), "postCard never returns without a value");
  const once = source.slice(source.indexOf("async function useCardLink"), source.indexOf("async function postCard"));
  assert.match(once, /from\('telegram_card_link_uses'\)\.insert\(/);
  assert.match(once, /'23505'/);
  // card_link: same answer for "no such Termin" and "not your Termin".
  const link = source.slice(source.indexOf("async function handleCardLink"), source.indexOf("// Mini App"));
  assert.ok(!link.includes("403"));
  assert.match(link, /cardLinkPayload\(token, att\.id\)/);
});
