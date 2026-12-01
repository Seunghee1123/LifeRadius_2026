import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const JAVASCRIPT_KEY_NAME = 'KAKAO_JAVASCRIPT_KEY';
const INVALID_CONFIGURATION = 'Kakao JavaScript key configuration is invalid.';
const UNREADABLE_CONFIGURATION = 'Unable to read the Kakao JavaScript key configuration.';

function invalidConfiguration(): never {
  // Do not attach a cause: native parser/file errors can contain private data.
  throw new Error(INVALID_CONFIGURATION);
}

function normalizeJavascriptKey(value: string | undefined): string {
  if (value === undefined) return '';
  // Reject multiline values before trim, including values pasted with newlines.
  if (/[\r\n]/.test(value)) return invalidConfiguration();
  const token = value.trim();
  if (!token) return '';
  const placeholder = token.toLowerCase().replace(/[\s_<>\[\]{}-]+/g, '');
  if (
    /^(?:your)?(?:kakao)?(?:javascript|js)?(?:app)?key(?:here)?$/.test(placeholder)
    || /^(?:replace(?:me|this)?|changeme|placeholder|example|insertkeyhere|pastekeyhere|todo|여기에키를입력하세요|키를입력하세요)$/.test(placeholder)
  ) return '';
  // Kakao JavaScript keys are client-visible tokens. Avoid an undocumented
  // fixed length while rejecting URLs, quotes, whitespace and server snippets.
  if (!/^[A-Za-z0-9]+$/.test(token) || token.length > 512) {
    return invalidConfiguration();
  }
  return token;
}

function parseJavascriptValue(rawValue: string): string {
  const value = rawValue.trim();
  if (!value || value.startsWith('#')) return '';
  const quote = value[0];
  if (quote === '"' || quote === "'") {
    const closingIndex = value.indexOf(quote, 1);
    if (closingIndex === -1) return invalidConfiguration();
    const suffix = value.slice(closingIndex + 1).trim();
    if (suffix && !suffix.startsWith('#')) return invalidConfiguration();
    return normalizeJavascriptKey(value.slice(1, closingIndex));
  }
  return normalizeJavascriptKey(value.split('#', 1)[0]);
}

/**
 * Read just the browser-visible JavaScript key from a local configuration file.
 * REST, Admin and all unknown entries are ignored; they are never returned.
 * A duplicate JavaScript entry is ambiguous, even if one value is empty.
 */
export function parseApiKeyFile(text: string): string {
  let found = false;
  let key = '';
  for (const rawLine of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    const entry = line.match(/^(?:export\s+)?KAKAO_JAVASCRIPT_KEY\b(.*)$/);
    if (!entry) continue;
    if (found) return invalidConfiguration();
    found = true;
    const assignment = entry[1].match(/^\s*=\s*(.*)$/);
    if (!assignment) return invalidConfiguration();
    key = parseJavascriptValue(assignment[1]);
  }
  return key;
}

/**
 * Precedence: KAKAO_JAVASCRIPT_KEY, VITE_KAKAO_JAVASCRIPT_KEY, apikey.txt.
 * Empty/placeholder entries fall through. A missing file means no SDK key.
 * This is only the intentionally browser-visible JavaScript app key: never
 * expose a REST API key or Admin key through Vite's client configuration.
 */
export function readKakaoJavascriptKey(
  projectRoot: string,
  env: Record<string, string | undefined> = process.env,
): string {
  for (const name of [JAVASCRIPT_KEY_NAME, 'VITE_KAKAO_JAVASCRIPT_KEY']) {
    const key = normalizeJavascriptKey(env[name]);
    if (key) return key;
  }

  let text: string;
  try {
    text = readFileSync(join(projectRoot, 'apikey.txt'), 'utf8');
  } catch (error: unknown) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return '';
    }
    throw new Error(UNREADABLE_CONFIGURATION);
  }
  return parseApiKeyFile(text);
}
