/** Scans the built bundle (dist/) and the full git history for secret patterns and non-anon Supabase JWTs. Prints only pattern names, never values. Run after `npm run build`. */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const PATTERNS = [
  ['private key block', /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/],
  ['supabase secret key', /sb_secret_[A-Za-z0-9_-]{10,}/],
  ['AWS key', /AKIA[0-9A-Z]{16}/],
  ['GitHub token', /gh[pousr]_[A-Za-z0-9]{30,}/],
  ['Stripe live key', /sk_live_[A-Za-z0-9]{10,}/],
  ['OpenAI/Anthropic key', /sk-(?:ant-)?[A-Za-z0-9_-]{30,}/],
  ['VAPID private assignment', /VAPID_PRIVATE_KEY\s*[=:]\s*["']?[A-Za-z0-9_-]{40,}/],
  ['Web3Forms access key', /access_key["']?\s*[:=]\s*["'][0-9a-f-]{36}["']/],
];
const jwtRoles = (text) => [...text.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g)].map((m) => { try { return JSON.parse(Buffer.from(m[0].split('.')[1], 'base64url')).role || 'none'; } catch { return 'unparsable'; } });
const report = (label, text) => {
  const hits = PATTERNS.filter(([, re]) => re.test(text)).map(([n]) => n);
  const roles = jwtRoles(text).filter((r) => r !== 'anon');
  return { label, hits, nonAnonJwtRoles: [...new Set(roles)] };
};
// 1. built bundle
const files = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(js|mjs|html|css|json|webmanifest|txt|map)$/.test(e.name)) files.push(p); } };
walk('dist');
const bundle = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const d = report(`dist (${files.length} files)`, bundle);
console.log(JSON.stringify(d));
// 2. git history, all branches, all patches
const hist = execSync('git log --all -p --no-color', { maxBuffer: 1024 * 1024 * 1024 }).toString();
const r = report(`git history (${execSync('git rev-list --all --count').toString().trim()} commits)`, hist);
console.log(JSON.stringify(r));
// where, if any
for (const [n, re] of PATTERNS) if (re.test(hist)) { const m = hist.match(re)[0]; const i = hist.indexOf(m); const commitIdx = hist.lastIndexOf('\ncommit ', i); console.log('  hit', n, 'in commit', hist.slice(commitIdx + 8, commitIdx + 16)); }
// fail CI on any finding
if (d.hits.length || d.nonAnonJwtRoles.length || r.hits.length || r.nonAnonJwtRoles.length) {
  console.error('Secret scan FAILED');
  process.exitCode = 1;
}
