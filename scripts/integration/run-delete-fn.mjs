// Runs the exact supabase/functions/delete-account/index.ts under Node with a tiny Deno shim.
import { register } from 'node:module';
import http from 'node:http';
register('./esm-sh-hooks.mjs', import.meta.url);
const env = { SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_SERVICE_ROLE_KEY: process.env.SR };
globalThis.Deno = {
  env: { get: (k) => env[k] },
  serve: (handler) => {
    http.createServer(async (req, res) => {
      const chunks = []; for await (const c of req) chunks.push(c);
      const r = await handler(new Request('http://localhost' + req.url, { method: req.method, headers: req.headers, body: ['GET','HEAD','OPTIONS'].includes(req.method) ? undefined : Buffer.concat(chunks) }));
      res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
    }).listen(8787, () => console.log('fn on 8787'));
  },
};
await import(new URL('../../supabase/functions/delete-account/index.ts', import.meta.url).href);
