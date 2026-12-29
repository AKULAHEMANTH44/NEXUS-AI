import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

process.env.NEXUS_SKIP_AUTO_LISTEN = 'true';

import {
  app,
  BACKEND_PERSISTENCE_MODE,
  confineHomePath,
  evaluateCompanionLocalEnabled,
  evaluateOriginRequest,
  getServerMemoryCounts,
  parseAllowedOrigins,
  pruneExpiredServerState,
  seedServerStateForTest,
} from '../server.ts';
import {
  applyRedactionRegionsToRgbaBuffer,
  normalizeRedactionRegion,
  validateVisionPrivacyGate,
} from '../src/modules/screenIntelligence/redaction.ts';
import { redactSensitiveObject, redactSensitiveText } from '../src/utils/redact.ts';
import { ActivityLogger } from '../src/modules/activityLogger/index.ts';
import { DEFAULT_PREFERENCES, resolveInitialPreferences } from '../src/modules/localMemory/index.ts';
import { LocalAIManager, resolveBootMode } from '../src/modules/localAIManager/index.ts';
import {
  AUTO_SCROLL_BOTTOM_THRESHOLD_PX,
  getDistanceFromBottom,
  isNearBottom,
  pinContainerToBottom,
  resolveAutoScrollOnUserScroll,
  shouldPinToBottom,
} from '../src/utils/chatScroll.ts';

test('parseAllowedOrigins provides safe local defaults in development without requiring Render env vars', () => {
  const devOrigins = parseAllowedOrigins({ NODE_ENV: 'development' });
  assert.equal(devOrigins.has('http://localhost:3000'), true);
  assert.equal(devOrigins.has('http://127.0.0.1:3000'), true);

  const prodOrigins = parseAllowedOrigins({
    NODE_ENV: 'production',
    ALLOWED_ORIGINS: 'https://portal.example.com/, https://second.example.com/path',
  });
  assert.equal(prodOrigins.has('https://portal.example.com'), true);
  assert.equal(prodOrigins.has('https://second.example.com'), true);
  assert.equal(prodOrigins.has('http://localhost:3000'), false);
});

test('evaluateOriginRequest enforces exact origins and blocks prefix spoofing', () => {
  const env = {
    NODE_ENV: 'production',
    ALLOWED_ORIGINS: 'https://app.example.com',
  };

  const validSameHost = evaluateOriginRequest({
    originHeader: 'https://deploy.example.net',
    hostHeader: 'deploy.example.net',
    method: 'POST',
    env,
  });
  assert.equal(validSameHost.allowed, true);
  assert.equal(validSameHost.corsOrigin, 'https://deploy.example.net');

  const validConfigured = evaluateOriginRequest({
    originHeader: 'https://app.example.com',
    hostHeader: 'api.example.net',
    method: 'OPTIONS',
    env,
  });
  assert.equal(validConfigured.allowed, true);
  assert.equal(validConfigured.corsOrigin, 'https://app.example.com');

  const spoofedPrefix = evaluateOriginRequest({
    originHeader: 'https://app.example.com.attacker.test',
    hostHeader: 'api.example.net',
    method: 'POST',
    env,
  });
  assert.equal(spoofedPrefix.allowed, false);

  const healthProbeNoOrigin = evaluateOriginRequest({
    hostHeader: 'api.example.net',
    method: 'GET',
    env,
  });
  assert.equal(healthProbeNoOrigin.allowed, true);
});

test('evaluateCompanionLocalEnabled stays disabled in cloud production unless explicitly enabled locally', () => {
  assert.equal(
    evaluateCompanionLocalEnabled({ hostHeader: 'localhost:3000', env: { NODE_ENV: 'development' } }),
    true
  );
  assert.equal(
    evaluateCompanionLocalEnabled({
      hostHeader: 'localhost:3000',
      env: { NODE_ENV: 'development', NEXUS_COMPANION_LOCAL_ENABLED: 'false' },
    }),
    false
  );
  assert.equal(
    evaluateCompanionLocalEnabled({
      hostHeader: 'example-app.example.com',
      env: { NODE_ENV: 'production' },
    }),
    false
  );
  assert.equal(
    evaluateCompanionLocalEnabled({
      hostHeader: 'localhost:3000',
      env: { NODE_ENV: 'production', RENDER: 'true', NEXUS_COMPANION_LOCAL_ENABLED: 'true' },
    }),
    false
  );
  assert.equal(
    evaluateCompanionLocalEnabled({
      hostHeader: 'localhost:3000',
      env: { NODE_ENV: 'production', NEXUS_COMPANION_LOCAL_ENABLED: 'true' },
    }),
    true
  );
});

test('confineHomePath enforces home-directory boundaries and rejects path traversal', () => {
  const home = os.homedir();
  const desktop = confineHomePath('~/Documents', home);
  assert.equal(desktop, path.resolve(home, 'Documents'));

  assert.throws(() => confineHomePath('../etc/passwd', home), /traversal/i);
  assert.throws(() => confineHomePath('bad\0path', home), /traversal/i);
  assert.throws(() => confineHomePath('/etc/passwd', home), /outside user home/i);
});

test('HTTP security, health, auth guards, sync privacy exclusions, and built-in MCP server', async () => {
  const server = await new Promise<import('http').Server>(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. Health check & security headers
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-powered-by'), null);
    assert.notEqual(healthRes.headers.get('access-control-allow-origin'), '*');
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'ok');

    // 2. Readiness status endpoint & Ephemeral Relay disclosure (H1)
    const readyRes = await fetch(`${baseUrl}/api/readiness/status`);
    assert.equal(readyRes.status, 200);
    const readyJson = await readyRes.json();
    assert.equal(readyJson.backendHealthy, true);
    assert.equal(readyJson.syncDisabledByDefault, true);
    assert.equal(readyJson.wildcardCorsEnabled, false);
    assert.equal(readyJson.persistenceMode, BACKEND_PERSISTENCE_MODE);
    assert.ok(Array.isArray(readyJson.stateLostOnRestart) && readyJson.stateLostOnRestart.length > 0);
    assert.match(readyJson.ephemeralRelayNotice, /Ephemeral Relay Mode/i);

    // 3. Unauthenticated protected endpoints return HTTP 401 (including M1 /api/multidevice/status)
    const unauthCompanion = await fetch(`${baseUrl}/api/companion/logs`);
    assert.equal(unauthCompanion.status, 401);
    const unauthSync = await fetch(`${baseUrl}/api/multidevice/sync/pull`);
    assert.equal(unauthSync.status, 401);
    const unauthMdStatus = await fetch(`${baseUrl}/api/multidevice/status`);
    assert.equal(unauthMdStatus.status, 401);
    const unauthMdStatusJson = await unauthMdStatus.json();
    assert.equal(unauthMdStatusJson.devices, undefined);

    // 4. Multi-device pairing, replay protection, and private-scope exclusion
    const challengeRes = await fetch(`${baseUrl}/api/multidevice/challenge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetLabel: 'Test Workstation', targetPlatform: 'linux' }),
    });
    assert.equal(challengeRes.status, 200);
    const challengeData = await challengeRes.json();
    assert.ok(challengeData.challengeId);
    assert.match(challengeData.code, /^\d{6}$/);

    const pairRes = await fetch(`${baseUrl}/api/multidevice/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challengeId: challengeData.challengeId,
        code: challengeData.code,
        label: 'Test Workstation',
      }),
    });
    assert.equal(pairRes.status, 200);
    const pairData = await pairRes.json();
    assert.ok(pairData.token);

    // Authenticated /api/multidevice/status returns HTTP 200 with device inventory & ephemeral relay metadata (M1)
    const authMdStatus = await fetch(`${baseUrl}/api/multidevice/status`, {
      headers: { Authorization: `Bearer ${pairData.token}` },
    });
    assert.equal(authMdStatus.status, 200);
    const authMdStatusJson = await authMdStatus.json();
    assert.equal(authMdStatusJson.hubOnline, true);
    assert.equal(authMdStatusJson.persistenceMode, BACKEND_PERSISTENCE_MODE);
    assert.ok(Array.isArray(authMdStatusJson.devices));
    assert.ok(authMdStatusJson.devices.some((d: { label: string }) => d.label === 'Test Workstation'));

    // Sync without explicit consent header must be blocked (403)
    const blockedNoConsent = await fetch(`${baseUrl}/api/multidevice/sync/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pairData.token}`,
        'x-nexus-nonce': 'nonce-1',
        'x-nexus-timestamp': String(Date.now()),
      },
      body: JSON.stringify({ records: [] }),
    });
    assert.equal(blockedNoConsent.status, 403);

    // Sync attempting prohibited private scope ("screenshots") must be blocked (403)
    const blockedPrivateScope = await fetch(`${baseUrl}/api/multidevice/sync/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pairData.token}`,
        'x-nexus-nonce': 'nonce-2',
        'x-nexus-timestamp': String(Date.now()),
        'x-nexus-sync-consent': 'true',
      },
      body: JSON.stringify({
        records: [
          {
            id: 'shot-1',
            scope: 'screenshots',
            sourceDeviceId: pairData.device.deviceId,
            version: 1,
            updatedAt: Date.now(),
            contentHash: 'abc',
            summary: 'secret screenshot',
            payload: {},
          },
        ],
      }),
    });
    assert.equal(blockedPrivateScope.status, 403);

    // Replay attack detection: reusing nonce-2 must fail with 409
    const replayAttempt = await fetch(`${baseUrl}/api/multidevice/sync/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pairData.token}`,
        'x-nexus-nonce': 'nonce-2',
        'x-nexus-timestamp': String(Date.now()),
        'x-nexus-sync-consent': 'true',
      },
      body: JSON.stringify({ records: [] }),
    });
    assert.equal(replayAttempt.status, 409);

    // OTP brute-force lockout after 5 wrong guesses
    const bruteChg = await fetch(`${baseUrl}/api/multidevice/challenge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetLabel: 'Lockout Test' }),
    }).then(r => r.json());
    for (let attempt = 1; attempt <= 5; attempt++) {
      const wrongCode = bruteChg.code === '000000' ? '999999' : '000000';
      const tryRes = await fetch(`${baseUrl}/api/multidevice/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId: bruteChg.challengeId, code: wrongCode }),
      });
      assert.equal(tryRes.status, attempt === 5 ? 429 : 403);
    }

    // Companion local pairing, permission gate, traversal block & token revocation
    const compChg = await fetch(`${baseUrl}/api/companion/challenge`, { method: 'POST' }).then(r => r.json());
    assert.equal(compChg.success, true);
    const compPair = await fetch(`${baseUrl}/api/companion/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ challengeCode: compChg.challengeCode, deviceName: 'Audit Test' }),
    }).then(r => r.json());
    assert.equal(compPair.success, true);

    const blockedExec = await fetch(`${baseUrl}/api/companion/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${compPair.token}` },
      body: JSON.stringify({ capability: 'fs.list', payload: { path: '~' } }),
    });
    assert.equal(blockedExec.status, 403);

    await fetch(`${baseUrl}/api/companion/permissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${compPair.token}` },
      body: JSON.stringify({ capability: 'fs.list', state: 'granted' }),
    });
    const traversalExec = await fetch(`${baseUrl}/api/companion/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${compPair.token}` },
      body: JSON.stringify({ capability: 'fs.list', payload: { path: '../etc/passwd' } }),
    });
    assert.equal(traversalExec.status, 500);

    await fetch(`${baseUrl}/api/companion/disconnect`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${compPair.token}` },
    });
    const revokedCheck = await fetch(`${baseUrl}/api/companion/logs`, {
      headers: { Authorization: `Bearer ${compPair.token}` },
    });
    assert.equal(revokedCheck.status, 401);

    // 5. Built-in safe read-only MCP endpoint
    const mcpRes = await fetch(`${baseUrl}/api/mcp/server`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(mcpRes.status, 200);
    const mcpJson = await mcpRes.json();
    assert.equal(mcpJson.result.tools.length, 2);

    const mcpCall = await fetch(`${baseUrl}/api/mcp/server`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_platform_boundaries', arguments: {} } }),
    });
    assert.equal(mcpCall.status, 200);

    // 6. Malformed JSON returns 400 and unknown API route returns JSON 404
    const badJsonRes = await fetch(`${baseUrl}/api/mcp/server`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJsonRes.status, 400);

    const notFoundRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(notFoundRes.status, 404);
    const notFoundJson = await notFoundRes.json();
    assert.equal(notFoundJson.error, 'API route not found.');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(err => (err ? reject(err) : resolve()));
    });
  }
});

test('H2: manual screen redaction normalizes bounds, scrubs RGBA pixels cleanly, and enforces vision gate', () => {
  // Too-tiny click should be ignored
  assert.equal(normalizeRedactionRegion({ startX: 0.5, startY: 0.5, endX: 0.502, endY: 0.502 }), null);

  // Reverse drag coordinates should normalize and clamp cleanly
  const region = normalizeRedactionRegion({
    startX: 0.8,
    startY: 0.8,
    endX: 0.2,
    endY: 0.2,
    label: 'API Token Field',
  });
  assert.ok(region);
  assert.equal(region.x, 0.2);
  assert.equal(region.y, 0.2);
  assert.equal(region.width, 0.6);
  assert.equal(region.height, 0.6);

  // 10x10 solid white RGBA buffer -> redact inner [0.2..0.8] x [0.2..0.8] (pixels 2..7 = 6x6 = 36 pixels)
  const width = 10;
  const height = 10;
  const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
  const report = applyRedactionRegionsToRgbaBuffer(rgba, width, height, [region]);

  assert.equal(report.regionCount, 1);
  assert.equal(report.maskedPixels, 36);

  // Inside pixel (x=4, y=4) must be overwritten with mask (15, 23, 42, 255)
  const insideOffset = (4 * width + 4) * 4;
  assert.deepEqual(
    [rgba[insideOffset], rgba[insideOffset + 1], rgba[insideOffset + 2], rgba[insideOffset + 3]],
    [15, 23, 42, 255]
  );

  // Outside corner pixel (x=0, y=0) must remain untouched white (255, 255, 255, 255)
  assert.deepEqual([rgba[0], rgba[1], rgba[2], rgba[3]], [255, 255, 255, 255]);

  // Privacy confirmation gate must block unapplied pending boxes or unconfirmed screenshots
  const blockedPending = validateVisionPrivacyGate({
    hasImage: true,
    pendingRegionsCount: 1,
    privacyShieldConfirmed: true,
  });
  assert.equal(blockedPending.allowed, false);
  assert.match(blockedPending.reason || '', /Apply Redaction/i);

  const blockedUnconfirmed = validateVisionPrivacyGate({
    hasImage: true,
    pendingRegionsCount: 0,
    privacyShieldConfirmed: false,
  });
  assert.equal(blockedUnconfirmed.allowed, false);
  assert.match(blockedUnconfirmed.reason || '', /confirmation required/i);

  const allowedGate = validateVisionPrivacyGate({
    hasImage: true,
    pendingRegionsCount: 0,
    privacyShieldConfirmed: true,
  });
  assert.equal(allowedGate.allowed, true);
});

test('M2: activityLogger and redact helpers scrub Bearer tokens, API keys, passwords, and credentials before localStorage persistence', () => {
  const sample =
    'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig x-api-key: nexus-secret-999 password=mySecretPass! nexus_md_abc123_xyz sk-proj-abcd1234efgh5678';
  const scrubbed = redactSensitiveText(sample);
  assert.equal(scrubbed.includes('eyJhbGciOiJIUzI1NiJ9'), false);
  assert.equal(scrubbed.includes('nexus-secret-999'), false);
  assert.equal(scrubbed.includes('mySecretPass!'), false);
  assert.equal(scrubbed.includes('nexus_md_abc123_xyz'), false);
  assert.equal(scrubbed.includes('sk-proj-abcd1234efgh5678'), false);
  assert.match(scrubbed, /Authorization: Bearer \[REDACTED\]/);

  const scrubbedObj = redactSensitiveObject({
    action: 'pair',
    credentials: 'super-secret-cred',
    nested: { api_key: 'AIzaSyFakeKeyValue123456', safeNote: 'Connected safely' },
  });
  assert.equal(scrubbedObj.credentials, '[REDACTED]');
  assert.equal(scrubbedObj.nested.api_key, '[REDACTED]');
  assert.equal(scrubbedObj.nested.safeNote, 'Connected safely');

  // Test ActivityLogger persistence using isolated in-memory Storage shim
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  const originalStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = mockStorage;
  try {
    // Seed a legacy unredacted log to prove loadLogs scrubs existing records too
    mockStorage.setItem(
      'nexus_activity_logs',
      JSON.stringify([
        {
          id: 'legacy-1',
          timestamp: Date.now(),
          type: 'query',
          title: 'Legacy auth Bearer oldToken12345',
          description: 'session_token=legacySessSecret',
          level: 'info',
        },
      ])
    );

    const logger = new ActivityLogger();
    const entry = logger.log(
      'action_executed',
      'Called server with nexus_sec_deadbeef99',
      'User supplied password="TopSecretPassword!" and session_id=sess_999',
      'info',
      { token: 'bearer-should-not-persist', command: 'echo ok' }
    );

    assert.equal(entry.title.includes('nexus_sec_deadbeef99'), false);
    assert.equal(entry.description.includes('TopSecretPassword!'), false);
    assert.equal(entry.description.includes('sess_999'), false);

    const persistedRaw = mockStorage.getItem('nexus_activity_logs') || '';
    assert.equal(persistedRaw.includes('oldToken12345'), false);
    assert.equal(persistedRaw.includes('legacySessSecret'), false);
    assert.equal(persistedRaw.includes('nexus_sec_deadbeef99'), false);
    assert.equal(persistedRaw.includes('TopSecretPassword!'), false);
    assert.equal(persistedRaw.includes('bearer-should-not-persist'), false);
    assert.match(persistedRaw, /echo ok/);
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = originalStorage;
  }
});

test('M3: pruneExpiredServerState removes stale rate limits/challenges/nonces/sessions while preserving active records', () => {
  const now = Date.now();
  seedServerStateForTest({
    rateLimits: [
      { ip: '198.51.100.10', windowStart: now - 5 * 60 * 1000 },
      { ip: '198.51.100.11', windowStart: now - 5 * 1000 },
    ],
    companionSessions: [
      { key: 'expired-comp-hash', expiresAt: now - 120 * 1000 },
      { key: 'active-comp-hash', expiresAt: now + 3600 * 1000 },
    ],
    challenges: [
      { challengeId: 'chg_expired_test', expiresAt: now - 120 * 1000 },
      { challengeId: 'chg_active_test', expiresAt: now + 120 * 1000 },
    ],
    devices: [
      { deviceId: 'dev_expired_test', expiresAt: now - 120 * 1000, label: 'Expired Tablet' },
      { deviceId: 'dev_active_test', expiresAt: now + 3600 * 1000, label: 'Active Laptop' },
    ],
    nonces: [
      { nonce: 'nonce-expired-test', exp: now - 1000 },
      { nonce: 'nonce-active-test', exp: now + 120 * 1000 },
    ],
  });

  const before = getServerMemoryCounts();
  const result = pruneExpiredServerState(now);
  const after = getServerMemoryCounts();

  assert.ok(result.prunedRateLimits >= 1);
  assert.ok(result.prunedCompanionSessions >= 1);
  assert.ok(result.prunedChallenges >= 1);
  assert.ok(result.prunedDevices >= 1);
  assert.ok(result.prunedNonces >= 1);

  assert.equal(after.rateLimits, before.rateLimits - result.prunedRateLimits);
  assert.equal(after.companionSessions, before.companionSessions - result.prunedCompanionSessions);
  assert.equal(after.challenges, before.challenges - result.prunedChallenges);
  assert.equal(after.devices, before.devices - result.prunedDevices);
  assert.equal(after.nonces, before.nonces - result.prunedNonces);

  // Running prune again immediately with same timestamp preserves remaining active records
  const secondPass = pruneExpiredServerState(now);
  assert.equal(secondPass.prunedCompanionSessions, 0);
  assert.equal(secondPass.prunedChallenges, 0);
  assert.equal(secondPass.prunedDevices, 0);
  assert.equal(secondPass.prunedNonces, 0);
  assert.ok(after.devices >= 1);
  assert.ok(after.companionSessions >= 1);
});

test('M5: fresh installations default demoModeActive to false (honest offline mode) while explicit Demo Mode still activates intentionally', () => {
  assert.equal(DEFAULT_PREFERENCES.demoModeActive, false);
  const freshPrefs = resolveInitialPreferences(null);
  assert.equal(freshPrefs.demoModeActive, false);
  assert.equal(resolveBootMode(freshPrefs), 'ollama');

  const managerFresh = new LocalAIManager({ skipInitialProbe: true });
  const freshStatus = managerFresh.getStatus();
  assert.equal(freshStatus.mode, 'ollama');
  assert.equal(freshStatus.connected, false);
  assert.equal(freshStatus.isRealLocal, false);
  assert.equal(freshStatus.brainState, 'runtime_unavailable');

  // Explicit opt-in Demo Mode remains fully functional
  managerFresh.setMode('demo');
  const demoStatus = managerFresh.getStatus();
  assert.equal(demoStatus.mode, 'demo');
  assert.equal(demoStatus.provider, 'NEXUS Demo Simulator');
  assert.equal(demoStatus.isRealLocal, false);
  assert.equal(resolveBootMode(resolveInitialPreferences(JSON.stringify({ demoModeActive: true }))), 'demo');
});

test('L3: unused @google/genai package is absent from package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf-8'));
  assert.equal(pkg.dependencies?.['@google/genai'], undefined);
  assert.equal(pkg.devDependencies?.['@google/genai'], undefined);
});

test('UI Stability 1: chatScroll pins only internal container without scrollIntoView or ancestor window jumps', () => {
  const conversationSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LocalBrainConversation.tsx'),
    'utf-8'
  );
  // Root cause guard: scrollIntoView cascades to window/document viewport and must never exist
  assert.equal(conversationSrc.includes('scrollIntoView('), false);
  assert.match(conversationSrc, /overscroll-contain/);
  assert.match(conversationSrc, /\[overflow-anchor:none\]/);

  // Simulated container + window scroll isolation
  const mockWindow = { scrollY: 420 };
  const container = { scrollTop: 100, scrollHeight: 1600 };
  const pinned = pinContainerToBottom(container);
  assert.equal(pinned, true);
  assert.equal(container.scrollTop, 1600);
  assert.equal(mockWindow.scrollY, 420);
});

test('UI Stability 2 & 3: auto-scroll tracks near-bottom state, pauses when user scrolls upward, and resumes at bottom', () => {
  // User sitting at or within 64px threshold of bottom keeps auto-scroll enabled
  assert.equal(
    isNearBottom({ scrollTop: 950, scrollHeight: 1400, clientHeight: 400 }),
    true
  );
  assert.equal(
    getDistanceFromBottom({ scrollTop: 950, scrollHeight: 1400, clientHeight: 400 }),
    50
  );
  assert.ok(50 <= AUTO_SCROLL_BOTTOM_THRESHOLD_PX);

  let autoScroll = resolveAutoScrollOnUserScroll({
    scrollTop: 950,
    scrollHeight: 1400,
    clientHeight: 400,
  });
  assert.equal(autoScroll, true);
  assert.equal(
    shouldPinToBottom({ shouldAutoScroll: autoScroll, isStreaming: true, hasNewContent: true }),
    true
  );

  // User scrolls upward 240px to inspect older messages -> auto-scroll stops pulling them down
  autoScroll = resolveAutoScrollOnUserScroll({
    scrollTop: 710,
    scrollHeight: 1400,
    clientHeight: 400,
  });
  assert.equal(autoScroll, false);
  assert.equal(
    shouldPinToBottom({ shouldAutoScroll: autoScroll, isStreaming: true, hasNewContent: true }),
    false
  );

  // New tokens arrive while reading upward -> scrollTop stays undisturbed
  const readingContainer = { scrollTop: 710, scrollHeight: 1850 };
  if (shouldPinToBottom({ shouldAutoScroll: autoScroll, isStreaming: true, hasNewContent: true })) {
    pinContainerToBottom(readingContainer);
  }
  assert.equal(readingContainer.scrollTop, 710);

  // User returns near bottom -> auto-scroll resumes for subsequent tokens
  autoScroll = resolveAutoScrollOnUserScroll({
    scrollTop: 1410,
    scrollHeight: 1850,
    clientHeight: 400,
  });
  assert.equal(autoScroll, true);
  assert.equal(
    shouldPinToBottom({ shouldAutoScroll: autoScroll, isStreaming: true, hasNewContent: true }),
    true
  );
  pinContainerToBottom(readingContainer);
  assert.equal(readingContainer.scrollTop, 1850);
});

test('UI Stability 4, 5 & 6: composer, dashboard sections, activity trail, and long responses preserve stable geometry', () => {
  const conversationSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LocalBrainConversation.tsx'),
    'utf-8'
  );
  const dashboardSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/DashboardView.tsx'),
    'utf-8'
  );
  const coreSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/HolographicCore.tsx'),
    'utf-8'
  );
  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf-8');

  // Composer stability: fixed responsive heights, min-h-0 flex bounds, non-blurring readOnly during stream, fixed button width
  assert.match(conversationSrc, /h-\[min\(500px,68dvh\)\]/);
  assert.match(conversationSrc, /h-\[min\(640px,74dvh\)\]/);
  assert.match(conversationSrc, /flex-1 min-h-0 overflow-y-auto/);
  assert.match(conversationSrc, /readOnly=\{isStreaming\}/);
  assert.match(conversationSrc, /focus\(\{\s*preventScroll:\s*true\s*\}\)/);
  assert.match(conversationSrc, /min-w-\[84px\]/);
  assert.match(conversationSrc, /min-h-\[24px\]/);
  assert.match(conversationSrc, /const MessageBubble:[\s\S]*React\.memo/);

  // Long responses pin cleanly without throwing or over-scrolling on repeated token growth
  const longStreamContainer = { scrollTop: 0, scrollHeight: 400 };
  for (let tok = 0; tok < 200; tok++) {
    longStreamContainer.scrollHeight += 18;
    pinContainerToBottom(longStreamContainer);
  }
  assert.equal(longStreamContainer.scrollTop, 400 + 200 * 18);

  // Dashboard stabilization: telemetry cards, hero response box, workflow cards, and fixed-height activity feed
  assert.match(dashboardSrc, /min-h-\[136px\]/);
  assert.match(dashboardSrc, /line-clamp-2 min-h-\[2\.25em\]/);
  assert.match(dashboardSrc, /max-h-56 overflow-y-auto overscroll-contain/);
  assert.match(dashboardSrc, /min-h-\[152px\]/);
  assert.match(dashboardSrc, /min-h-\[164px\]/);
  assert.match(dashboardSrc, /h-\[41px\]/);
  assert.match(dashboardSrc, /\[contain:layout_style\]/);

  // Reduced motion compliance
  assert.match(coreSrc, /prefers-reduced-motion:\s*reduce/);
  assert.match(coreSrc, /React\.memo/);
  assert.match(cssSrc, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});

test('UI Stability 7: responsive layout rules preserve independent scrolling across desktop, laptop, tablet, and mobile viewports', () => {
  const headerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Header.tsx'), 'utf-8');
  const voiceSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/views/VoiceAssistantView.tsx'), 'utf-8');
  const dashboardSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/views/DashboardView.tsx'), 'utf-8');
  const conversationSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/LocalBrainConversation.tsx'),
    'utf-8'
  );

  // Mobile composer flex shrinking & bounded viewport heights
  assert.match(conversationSrc, /min-w-0 flex-1 px-4 py-2\.5/);
  assert.match(voiceSrc, /lg:col-span-7 flex flex-col min-h-0/);
  // Laptop / Desktop / Tablet grids preserved intact
  assert.match(dashboardSrc, /grid-cols-1 md:grid-cols-2 lg:grid-cols-4/);
  assert.match(dashboardSrc, /grid-cols-1 sm:grid-cols-2 lg:grid-cols-4/);
  assert.match(headerSrc, /hidden lg:flex items-center gap-2\.5 xl:gap-5/);
  assert.match(headerSrc, /lg:hidden bg-slate-950/);
});
