import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseApiKeyFile, readKakaoJavascriptKey } from './api-keys.ts';

// Test-only tokens. These are not actual application credentials.
const fileToken = 'AbCd1234FileFixture';
const envToken = 'AbCd1234EnvironmentFixture';
const viteToken = 'AbCd1234ViteFixture';
const privateFixture = 'PrivateServerFixtureNotForBrowser';
const safeInvalidMessage = 'Kakao JavaScript key configuration is invalid.';

function withProject(run: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'kakao-key-test-'));
  try { run(root); } finally { rmSync(root, { recursive: true, force: true }); }
}

test('parses BOM, whitespace, quoted values and comments without collecting other keys', () => {
  const source = `\uFEFF# configuration\n KAKAO_REST_API_KEY=${privateFixture}\n KAKAO_ADMIN_KEY=${privateFixture}\n  KAKAO_JAVASCRIPT_KEY = "${fileToken}" # browser key\n`;
  assert.equal(parseApiKeyFile(source), fileToken);
  assert.equal(parseApiKeyFile(`export KAKAO_JAVASCRIPT_KEY='${fileToken}' # comment`), fileToken);
  assert.equal(parseApiKeyFile(`KAKAO_JAVASCRIPT_KEY=${fileToken} # comment`), fileToken);
});

test('empty values and conventional placeholders represent an unconfigured key', () => {
  for (const value of ['', '""', "''", 'YOUR_KAKAO_JAVASCRIPT_KEY', '<YOUR_KAKAO_JAVASCRIPT_KEY>', 'replace_me', 'CHANGE_ME', '여기에_키를_입력하세요']) {
    assert.equal(parseApiKeyFile(`KAKAO_JAVASCRIPT_KEY=${value}`), '');
  }
  assert.equal(parseApiKeyFile('# comment\n\n// another comment'), '');
});

test('REST, Admin, Vite-prefixed and similarly named file entries are never exported', () => {
  const source = `KAKAO_REST_API_KEY=${privateFixture}\nKAKAO_ADMIN_KEY=${privateFixture}\nVITE_KAKAO_JAVASCRIPT_KEY=${privateFixture}\nKAKAO_JAVASCRIPT_KEY_OTHER=${privateFixture}`;
  assert.equal(parseApiKeyFile(source), '');
});

test('duplicate JavaScript entries fail with a generic sanitized error', () => {
  assert.throws(() => parseApiKeyFile(`KAKAO_JAVASCRIPT_KEY=${fileToken}\nKAKAO_JAVASCRIPT_KEY=${envToken}`), { message: safeInvalidMessage });
  assert.throws(() => parseApiKeyFile(`KAKAO_JAVASCRIPT_KEY=\nKAKAO_JAVASCRIPT_KEY=${fileToken}`), { message: safeInvalidMessage });
});

test('malformed JavaScript assignments, URLs and mixed tokens fail safely', () => {
  for (const source of [
    `KAKAO_JAVASCRIPT_KEY ${fileToken}`,
    `KAKAO_JAVASCRIPT_KEY="${fileToken}`,
    `KAKAO_JAVASCRIPT_KEY="${fileToken}" trailing`,
    `KAKAO_JAVASCRIPT_KEY=https://example.com/${privateFixture}`,
    `KAKAO_JAVASCRIPT_KEY=${fileToken} ${privateFixture}`,
    `KAKAO_JAVASCRIPT_KEY="${fileToken}#${privateFixture}"`,
  ]) {
    assert.throws(() => parseApiKeyFile(source), { message: safeInvalidMessage });
  }
});

test('missing file and private-key-only environment produce an empty key', () => {
  withProject((root) => {
    assert.equal(readKakaoJavascriptKey(root, {}), '');
    assert.equal(readKakaoJavascriptKey(root, { KAKAO_REST_API_KEY: privateFixture, KAKAO_ADMIN_KEY: privateFixture }), '');
  });
});

test('environment precedence bypasses file access and ignores lower priority entries', () => {
  withProject((root) => {
    // A directory here makes file reads fail, proving a valid env value skips I/O.
    mkdirSync(join(root, 'apikey.txt'));
    assert.equal(readKakaoJavascriptKey(root, { KAKAO_JAVASCRIPT_KEY: envToken, VITE_KAKAO_JAVASCRIPT_KEY: viteToken }), envToken);
    assert.equal(readKakaoJavascriptKey(root, { VITE_KAKAO_JAVASCRIPT_KEY: viteToken }), viteToken);
  });
});

test('blank or placeholder environment entries fall through to the next source', () => {
  withProject((root) => {
    writeFileSync(join(root, 'apikey.txt'), `KAKAO_JAVASCRIPT_KEY=${fileToken}`);
    assert.equal(readKakaoJavascriptKey(root, { KAKAO_JAVASCRIPT_KEY: ' ', VITE_KAKAO_JAVASCRIPT_KEY: viteToken }), viteToken);
    assert.equal(readKakaoJavascriptKey(root, { KAKAO_JAVASCRIPT_KEY: 'YOUR_KAKAO_JAVASCRIPT_KEY', VITE_KAKAO_JAVASCRIPT_KEY: '' }), fileToken);
    assert.equal(readKakaoJavascriptKey(root, {}), fileToken);
  });
});

test('invalid and multiline environment values never fall through silently', () => {
  withProject((root) => {
    for (const value of [`${envToken}\n`, `https://example.com/${privateFixture}`, `${envToken}\r${privateFixture}`]) {
      assert.throws(() => readKakaoJavascriptKey(root, { KAKAO_JAVASCRIPT_KEY: value, VITE_KAKAO_JAVASCRIPT_KEY: viteToken }), { message: safeInvalidMessage });
    }
  });
});

test('unreadable file raises only a generic message without a path or native error cause', () => {
  withProject((root) => {
    mkdirSync(join(root, 'apikey.txt'));
    assert.throws(() => readKakaoJavascriptKey(root, {}), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, 'Unable to read the Kakao JavaScript key configuration.');
      assert.equal('cause' in error, false);
      assert.equal(error.message.includes(root), false);
      assert.equal(error.message.includes(privateFixture), false);
      return true;
    });
  });
});
