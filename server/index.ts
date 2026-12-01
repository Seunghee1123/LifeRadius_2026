import { listingChat } from './listing-chat.ts';

// App assets are deployed alongside this Worker under dist/client.
declare const __APP_HTML__: string;
interface Env {
  OPENROUTER_API_KEY?: string;
  ASSETS?: { fetch: (request: Request) => Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env) {
    const path = new URL(request.url).pathname;
    if (path === '/api/listing-chat') return listingChat(request, env.OPENROUTER_API_KEY);
    if ((path === '/' || path === '/index.html') && (request.method === 'GET' || request.method === 'HEAD'))
      return new Response(request.method === 'HEAD' ? null : __APP_HTML__, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
      });
    if (!path.startsWith('/api/') && env.ASSETS && (request.method === 'GET' || request.method === 'HEAD'))
      return env.ASSETS.fetch(request);
    return new Response('Not Found', { status: 404 });
  },
};
