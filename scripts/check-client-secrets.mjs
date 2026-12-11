#!/usr/bin/env node
// Fails the build when a server secret would end up in the app bundle.
//
// Everything in src/environments/environment*.ts is bundled into main.js and
// can be read by anyone who downloads the app (web, Android, iOS, OTA). Only
// public client values belong there (apiUrl, anon apiKey, …). Server secrets
// such as OpenAI keys or the Supabase service-role key belong into the Edge
// Function secrets on the VPS instead (e.g. OPEN_AI_KEY for synonyms-gpt).
//
// Usage: node scripts/check-client-secrets.mjs [file-or-dir …]
// Without arguments it checks src/environments/ and, if present, www/.
// Found values are never printed, only file, line and kind.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXTENSIONS = new Set(['.ts', '.js', '.mjs', '.json', '.html', '.txt']);

function isServiceRoleJwt(token) {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return payload?.role === 'service_role';
  } catch {
    return false;
  }
}

const RULES = [
  { kind: 'OpenAI-API-Key', re: /(?<![A-Za-z0-9_-])sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g },
  { kind: 'Anthropic-API-Key', re: /(?<![A-Za-z0-9_-])sk-ant-[A-Za-z0-9_-]{20,}/g },
  { kind: 'Stripe-Secret-Key', re: /(?<![A-Za-z0-9_-])[sr]k_live_[A-Za-z0-9]{20,}/g },
  { kind: 'Private Key (PEM)', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:\s|\\n)*[A-Za-z0-9+/]{64,}/g },
  { kind: 'Supabase-Service-Role-Key', re: /eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, check: isServiceRoleJwt },
];

export function findSecrets(text) {
  const hits = [];
  for (const rule of RULES) {
    for (const m of text.matchAll(rule.re)) {
      if (rule.check && !rule.check(m[0])) continue;
      const line = text.slice(0, m.index).split('\n').length;
      hits.push({ kind: rule.kind, line });
    }
  }
  return hits;
}

function* walk(target) {
  if (!fs.existsSync(target)) return;
  const stat = fs.statSync(target);
  if (stat.isFile()) {
    yield target;
    return;
  }
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      yield* walk(full);
    } else if (EXTENSIONS.has(path.extname(entry.name))) {
      yield full;
    }
  }
}

function main() {
  const args = process.argv.slice(2);
  const targets = (args.length ? args : ['src/environments', 'www']).map((t) => path.resolve(ROOT, t));
  let found = 0;
  for (const target of targets) {
    for (const file of walk(target)) {
      for (const hit of findSecrets(fs.readFileSync(file, 'utf8'))) {
        found++;
        console.error(`✖ ${hit.kind} in ${path.relative(ROOT, file)}:${hit.line}`);
      }
    }
  }
  if (found) {
    console.error(
      `\n${found} Server-Geheimnis(se) würden in der App landen. Aus der Datei entfernen ` +
        '(bei Builds aus CI/Vercel: aus ENV_FILE) und den Schlüssel beim Anbieter neu erzeugen.',
    );
    process.exit(1);
  }
  console.log('✔ Keine Server-Geheimnisse im Client gefunden.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
