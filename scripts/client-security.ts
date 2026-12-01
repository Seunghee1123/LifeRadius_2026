import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite';

const PUBLIC_KEY_NAMES = new Set(['KAKAO_JAVASCRIPT_KEY', 'VITE_KAKAO_JAVASCRIPT_KEY']);
const SECRET_NAME = /(?:^|_)(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|DATABASE_URL)(?:$|_)/i;
const LOCAL_DIRECTORIES = new Set(['.git', 'node_modules', 'dist', '.cache', '.vite', '.openai-local', '__pycache__']);
const SECRET_SIGNATURE = /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----|\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AIza[A-Za-z0-9_-]{30,}|AKIA[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{15,})\b/;

/** Match private configuration and backup names, including encoded HTTP paths. */
export function isPrivatePath(path: string): boolean {
  let decoded = path.replace(/\\/g, '/');
  try {
    for (let i = 0; i < 3; i++) {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
  } catch { return true; }
  return decoded.replace(/\\/g, '/').split('/').some(part =>
    /^(?:\.git|\.env|\.npmrc|\.yarnrc\.yml|apikey)(?:$|[._~\-])/i.test(part)
    || /\.(?:pem|key|crt|p12|pfx|cer|der)(?:$|[.~])/i.test(part),
  );
}

function assignments(text: string): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if (value.startsWith('"') || value.startsWith("'")) {
      const end = value.indexOf(value[0], 1);
      value = end < 0 ? value.slice(1) : value.slice(1, end);
    } else value = value.split(/\s+#/, 1)[0].trim();
    entries.push([match[1], value]);
  }
  return entries;
}

/** Kept in build memory only. Never log the returned values. */
export function readPrivateValues(root: string, env: Record<string, string | undefined> = process.env): string[] {
  const entries = Object.entries(env);
  for (const name of readdirSync(root)) {
    if (name !== 'apikey.txt' && !/^\.env(?:$|\.)/.test(name)) continue;
    try { entries.push(...assignments(readFileSync(join(root, name), 'utf8'))); }
    catch { throw new Error('Client safety check could not read local configuration.'); }
  }
  return [...new Set(entries.filter(([name, value]) =>
    !PUBLIC_KEY_NAMES.has(name) && SECRET_NAME.test(name) && value && value.length >= 8,
  ).map(([, value]) => value as string))];
}

export function assertSafeContent(content: string | Uint8Array, forbiddenValues: readonly string[]): void {
  const text = typeof content === 'string' ? content : Buffer.from(content).toString('utf8');
  if (SECRET_SIGNATURE.test(text) || forbiddenValues.some(value => value && [
    value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1),
  ].some(token => text.includes(token)))) {
    // Do not include the matching value, file contents, or a native error cause.
    throw new Error('Client safety check blocked a credential in shareable files.');
  }
}

function assertSafeTree(root: string, values: readonly string[], source = false): void {
  if (!existsSync(root)) return;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (source && (LOCAL_DIRECTORIES.has(entry.name) || entry.name.endsWith('.tsbuildinfo'))) continue;
    const example = source && ['apikey.example.txt', '.env.example'].includes(entry.name);
    if (isPrivatePath(entry.name) && !example) {
      if (source) continue; // Local credentials are separately excluded from Git and delivery ZIPs.
      throw new Error('Client safety check blocked a private configuration file.');
    }
    if (entry.isSymbolicLink()) throw new Error('Client safety check blocked a symbolic link.');
    const path = join(root, entry.name);
    if (entry.isDirectory()) assertSafeTree(path, values, source);
    else if (entry.isFile()) assertSafeContent(readFileSync(path), values);
  }
}

function assertSafeSources(root: string, values: readonly string[]): void {
  const git = spawnSync('git', ['-C', root, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (git.status !== 0) return assertSafeTree(root, values, true);
  for (const name of git.stdout.split('\0').filter(Boolean)) {
    const path = join(root, name);
    if (!existsSync(path)) continue;
    const example = ['apikey.example.txt', '.env.example'].includes(name);
    if (isPrivatePath(name) && !example) throw new Error('Client safety check blocked a private configuration file in source.');
    if (lstatSync(path).isSymbolicLink()) throw new Error('Client safety check blocked a symbolic link.');
    assertSafeContent(name, values);
    assertSafeContent(readFileSync(path), values);
  }
}

/** One explicit public SDK key; all other credentials stay out of source/output. */
export function clientSecurity(root: string, javascriptKey: string): Plugin {
  const privateValues = readPrivateValues(root);
  if (javascriptKey && privateValues.includes(javascriptKey)) {
    throw new Error('The map key matches a server credential. Use a Kakao JavaScript key.');
  }
  let config: ResolvedConfig;
  const protect = (server: Pick<ViteDevServer, 'middlewares'>) => {
    server.middlewares.use((request, response, next) => {
      if (!isPrivatePath((request.url || '').split('?', 1)[0])) return next();
      response.statusCode = 403;
      response.setHeader('Content-Type', 'text/plain; charset=utf-8');
      response.setHeader('Cache-Control', 'no-store');
      response.end('Forbidden');
    });
  };
  return {
    name: 'protect-client-credentials',
    configResolved(resolved) { config = resolved; },
    configureServer: protect,
    configurePreviewServer: protect,
    buildStart() {
      if (config.command !== 'build') return;
      assertSafeSources(root, [...privateValues, ...(javascriptKey ? [javascriptKey] : [])]);
      if (config.publicDir) assertSafeTree(config.publicDir, privateValues);
    },
    generateBundle(_options, bundle) {
      for (const asset of Object.values(bundle)) {
        if (isPrivatePath(asset.fileName)) throw new Error('Client safety check blocked a private configuration file.');
        assertSafeContent(asset.fileName, privateValues);
        assertSafeContent(asset.type === 'chunk' ? asset.code : asset.source, privateValues);
      }
    },
    writeBundle: {
      order: 'post',
      sequential: true,
      handler() { assertSafeTree(resolve(root, config.build.outDir), privateValues); },
    },
  };
}
