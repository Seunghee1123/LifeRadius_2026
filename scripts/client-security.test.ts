import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, resolveConfig } from 'vite';
import { assertSafeContent, clientSecurity, isPrivatePath, readPrivateValues } from './client-security.ts';

const browserFixture = 'PublicKakaoJavascriptFixture';
const privateFixture = 'PrivateServerCredentialFixture';

async function withProject(run: (root: string) => Promise<void> | void): Promise<void> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'client-security-')));
  try {
    writeFileSync(join(root, 'index.html'), '<script type="module" src="/main.js"></script>');
    writeFileSync(join(root, 'main.js'), 'window.example = true;');
    await run(root);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test('actual project disables automatic client environment exposure', async () => {
  const config = await resolveConfig({
    configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)), logLevel: 'silent',
  }, 'build');
  assert.deepEqual(config.envPrefix, []);
  assert.deepEqual(Object.keys(config.env).sort(), ['BASE_URL', 'DEV', 'MODE', 'PROD']);
});

test('private routes include encoded paths, queries removed by middleware, and backups', () => {
  for (const path of ['/apikey.txt', '/apikey.txt.bak', '/.env.production', '/.git/config', '/cert.pem.bak', '/%2561pikey.txt', '/@fs/project/apikey.txt']) {
    assert.equal(isPrivatePath(path), true);
  }
  assert.equal(isPrivatePath('/assets/KakaoHousingMap.js'), false);
});

test('local private values are collected without treating the browser key as private', async () => {
  await withProject(root => {
    writeFileSync(join(root, 'apikey.txt'), `KAKAO_JAVASCRIPT_KEY=${browserFixture}\nKAKAO_ADMIN_KEY=${privateFixture}`);
    writeFileSync(join(root, '.env.local'), `OTHER_CLIENT_SECRET="${privateFixture}" # local only`);
    assert.deepEqual(readPrivateValues(root, {}), [privateFixture]);
    assert.throws(() => clientSecurity(root, privateFixture), /matches a server credential/);
  });
});

test('credential errors omit plaintext and URL-encoded secret values', () => {
  const value = `${privateFixture}/+`;
  for (const text of [value, encodeURIComponent(value), 'sk' + '-proj-' + 'SyntheticFixture'.repeat(3)]) {
    assert.throws(() => assertSafeContent(text, [value]), error => {
      assert.ok(error instanceof Error);
      assert.equal(error.message.includes(privateFixture), false);
      assert.equal('cause' in error, false);
      return true;
    });
  }
});

test('real build keeps its explicit public map key but excludes environment secrets', async () => {
  await withProject(async root => {
    writeFileSync(join(root, '.env.production'), `VITE_PRIVATE_SECRET=${privateFixture}`);
    writeFileSync(join(root, 'main.js'), 'window.mapKey = __MAP_KEY__; window.secret = import.meta.env.VITE_PRIVATE_SECRET;');
    const result = await build({
      root, configFile: false, logLevel: 'silent', envPrefix: [],
      plugins: [clientSecurity(root, browserFixture)], define: { __MAP_KEY__: JSON.stringify(browserFixture) },
    });
    assert.ok(!Array.isArray(result) && 'output' in result);
    const emitted = result.output.map(asset => asset.type === 'chunk' ? asset.code : String(asset.source)).join('\n');
    assert.equal(emitted.includes(browserFixture), true);
    assert.equal(emitted.includes(privateFixture), false);
  });
});

test('real build blocks copied private files, embedded source keys and emitted secrets', async () => {
  for (const scenario of ['public-file', 'source-key', 'emitted-secret']) {
    await withProject(async root => {
      writeFileSync(join(root, 'apikey.txt'), `KAKAO_ADMIN_KEY=${privateFixture}`);
      if (scenario === 'public-file') {
        mkdirSync(join(root, 'public'));
        writeFileSync(join(root, 'public', 'apikey.txt.bak'), privateFixture);
      } else if (scenario === 'source-key') {
        writeFileSync(join(root, 'main.js'), `window.accidentalKey = '${browserFixture}';`);
      }
      await assert.rejects(build({
        root, configFile: false, logLevel: 'silent', envPrefix: [],
        plugins: [clientSecurity(root, browserFixture), {
          name: 'synthetic-emission',
          generateBundle() {
            if (scenario === 'emitted-secret') this.emitFile({ type: 'asset', fileName: 'unexpected.txt', source: privateFixture });
          },
        }],
      }), error => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /Client safety check blocked/);
        assert.equal(error.message.includes(privateFixture), false);
        assert.equal(error.message.includes(browserFixture), false);
        return true;
      });
    });
  }
});
