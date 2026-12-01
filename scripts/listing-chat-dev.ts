import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import type { Connect, Plugin } from 'vite';
import { listingChat } from '../server/listing-chat.ts';

function localKey(root: string) {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  for (const file of [resolve(root, 'api.key'), resolve(root, '../api.key')]) {
    if (!existsSync(file)) continue;
    const value = readFileSync(file, 'utf8').match(/\bsk-or-v1-[a-zA-Z0-9_-]{20,}\b/)?.[0];
    if (value) return value;
  }
}

export function listingChatDev(root: string): Plugin {
  const middleware: Connect.NextHandleFunction = async (req, res, next) => {
    if (req.url?.split('?')[0] !== '/api/listing-chat') return next();
    try {
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (typeof value === 'string') headers.set(name, value);
      }
      const init: RequestInit & { duplex?: 'half' } = { method: req.method, headers };
      if (req.method === 'POST') {
        init.body = Readable.toWeb(req) as ReadableStream<Uint8Array>;
        init.duplex = 'half';
      }
      const request = new Request(`http://${req.headers.host || 'localhost'}${req.url}`, init);
      const response = await listingChat(request, localKey(root));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    } catch {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end('{"error":"unavailable"}');
    }
  };
  return {
    name: 'listing-chat-server',
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}
