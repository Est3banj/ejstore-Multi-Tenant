// Telegram Integration Tests - Run with Firebase Emulator
// NOTE (T4.5): the Redis-based "Webhook Replay Protection" block was removed together
// with the Redis client dependency (B2 removed the Redis backend). Replay coverage
// returns with the Firestore replay cache in T5.3/T5.5.

const admin = require('firebase-admin');
const { computeHmacSha256 } = require('../../utils/crypto');

describe('Telegram Integration Tests', () => {
  let db;

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();
  });

  describe('Webhook Validation', () => {
    test('validates Telegram webhook signature', () => {
      const secret = 'test-bot-token';
      const payload = JSON.stringify({
        update_id: 123456789,
        message: {
          message_id: 1,
          from: { id: 123456789, is_bot: false, first_name: 'Test' },
          chat: { id: 123456789, first_name: 'Test', type: 'private' },
          date: Date.now() / 1000,
          text: '/start',
        },
      });

      const hmac = computeHmacSha256(secret, payload);
      expect(hmac).toMatch(/^[0-9a-f]{64}$/);

      const hmac2 = computeHmacSha256(secret, payload);
      expect(hmac).toBe(hmac2);
    });

    test('rejects invalid signature', () => {
      const secret = 'test-bot-token';
      const payload = JSON.stringify({ update_id: 123 });
      const validHmac = computeHmacSha256(secret, payload);
      const invalidHmac = 'invalid-signature';

      // Production helper handles length mismatch without throwing
      // (raw crypto.timingSafeEqual throws RangeError on unequal lengths).
      const { timingSafeEqual } = require('../../utils/crypto');
      expect(timingSafeEqual(validHmac, validHmac)).toBe(true);
      expect(timingSafeEqual(validHmac, invalidHmac)).toBe(false);
    });
  });

  describe('Message Handling', () => {
    test('stores incoming message for processing', async () => {
      const messageData = {
        updateId: 123456789,
        messageId: 1,
        fromId: 123456789,
        chatId: 123456789,
        text: '/start',
        date: admin.firestore.Timestamp.now(),
        processed: false,
      };

      const ref = await db.collection('telegram_messages').add(messageData);
      const doc = await ref.get();

      expect(doc.exists).toBe(true);
      expect(doc.data().text).toBe('/start');
      expect(doc.data().processed).toBe(false);
    });

    test('marks message as processed after handling', async () => {
      const ref = await db.collection('telegram_messages').add({
        updateId: 123456790,
        messageId: 2,
        fromId: 123456789,
        chatId: 123456789,
        text: '/help',
        date: admin.firestore.Timestamp.now(),
        processed: false,
      });

      await ref.update({ processed: true, processedAt: admin.firestore.Timestamp.now() });

      const doc = await ref.get();
      expect(doc.data().processed).toBe(true);
      expect(doc.data().processedAt).toBeDefined();
    });

    test('handles command messages', async () => {
      const commands = ['/start', '/help', '/balance', '/purchase', '/recharge'];

      // Clear so earlier tests that wrote /start and /help don't inflate the count.
      const existing = await db.collection('telegram_messages').get();
      const clearBatch = db.batch();
      existing.docs.forEach(d => clearBatch.delete(d.ref));
      await clearBatch.commit();

      const batch = db.batch();
      commands.forEach((cmd, i) => {
        const ref = db.collection('telegram_messages').doc();
        batch.set(ref, {
          updateId: 200000 + i,
          messageId: i + 1,
          fromId: 123456789,
          chatId: 123456789,
          text: cmd,
          date: admin.firestore.Timestamp.now(),
          processed: false,
        });
      });
      await batch.commit();

      const snap = await db.collection('telegram_messages')
        .where('text', 'in', commands)
        .get();
      expect(snap.size).toBe(commands.length);
    });
  });

  describe('Notification Delivery', () => {
    test('stores notification for delivery', async () => {
      const notification = {
        tenantId: 'tenant-123',
        type: 'purchase',
        chatId: 123456789,
        message: '🛒 Nueva compra realizada',
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
        retryCount: 0,
      };

      const ref = await db.collection('telegram_notifications').add(notification);
      const doc = await ref.get();

      expect(doc.exists).toBe(true);
      expect(doc.data().status).toBe('pending');
      expect(doc.data().retryCount).toBe(0);
    });

    test('tracks notification delivery status', async () => {
      const ref = await db.collection('telegram_notifications').add({
        tenantId: 'tenant-123',
        type: 'purchase',
        chatId: 123456789,
        message: 'Test notification',
        status: 'pending',
        createdAt: admin.firestore.Timestamp.now(),
      });

      await ref.update({
        status: 'sent',
        sentAt: admin.firestore.Timestamp.now(),
        telegramMessageId: 987654321,
      });

      const doc = await ref.get();
      expect(doc.data().status).toBe('sent');
      expect(doc.data().telegramMessageId).toBe(987654321);
    });

    test('handles failed delivery with retry', async () => {
      const ref = await db.collection('telegram_notifications').add({
        tenantId: 'tenant-123',
        type: 'purchase',
        chatId: 123456789,
        message: 'Test notification',
        status: 'pending',
        retryCount: 0,
        createdAt: admin.firestore.Timestamp.now(),
      });

      await ref.update({
        status: 'failed',
        retryCount: 1,
        lastError: 'Forbidden: bot was blocked by the user',
      });

      const doc = await ref.get();
      expect(doc.data().status).toBe('failed');
      expect(doc.data().retryCount).toBe(1);
    });
  });

  describe('Bot Configuration', () => {
    test('stores bot token and username', async () => {
      const config = {
        botToken: '123456789:ABCdefGHIjklMNOpqrSTUvwxyz',
        botUsername: 'test_bot',
        webhookUrl: 'https://us-central1-project.cloudfunctions.net/telegramWebhook',
        updatedAt: admin.firestore.Timestamp.now(),
      };

      await db.collection('telegram_config').doc('main').set(config);
      const doc = await db.collection('telegram_config').doc('main').get();

      expect(doc.exists).toBe(true);
      expect(doc.data().botToken).toBe(config.botToken);
      expect(doc.data().botUsername).toBe(config.botUsername);
    });
  });

  describe('Timestamp Validation', () => {
    const WINDOW_MS = 5 * 60 * 1000;

    test('accepts messages within 5 minute window', () => {
      const now = Date.now();
      const messageTimestamp = now - 2 * 60 * 1000; // 2 minutes ago
      const diff = Math.abs(now - messageTimestamp);
      
      expect(diff).toBeLessThanOrEqual(WINDOW_MS);
    });

    test('rejects messages older than 5 minutes', () => {
      const now = Date.now();
      const messageTimestamp = now - 10 * 60 * 1000; // 10 minutes ago
      const diff = Math.abs(now - messageTimestamp);
      
      expect(diff).toBeGreaterThan(WINDOW_MS);
    });

    test('rejects messages from future', () => {
      const now = Date.now();
      const messageTimestamp = now + 10 * 60 * 1000; // 10 minutes in future
      const diff = Math.abs(now - messageTimestamp);
      
      expect(diff).toBeGreaterThan(WINDOW_MS);
    });
  });

  describe('HMAC Validation', () => {
    test('validates correct HMAC signature', () => {
      const secret = 'test-bot-token';
      const payload = JSON.stringify({ update_id: 123, message: { text: '/start' } });
      const validHmac = computeHmacSha256(secret, payload);
      
      expect(validHmac).toMatch(/^[0-9a-f]{64}$/);
    });

    test('rejects invalid HMAC using constant-time comparison', () => {
      const secret = 'test-bot-token';
      const payload = JSON.stringify({ update_id: 123 });
      const validHmac = computeHmacSha256(secret, payload);
      const invalidHmac = 'a'.repeat(64);
      
      const crypto = require('crypto');
      const bufValid = Buffer.from(validHmac, 'hex');
      const bufInvalid = Buffer.from(invalidHmac, 'hex');
      
      // Constant-time comparison should return false for different values
      expect(crypto.timingSafeEqual(bufValid, bufInvalid)).toBe(false);
    });

    test('produces deterministic HMAC for same input', () => {
      const secret = 'test-bot-token';
      const payload = JSON.stringify({ update_id: 456 });
      
      const hmac1 = computeHmacSha256(secret, payload);
      const hmac2 = computeHmacSha256(secret, payload);
      
      expect(hmac1).toBe(hmac2);
    });

    test('produces different HMAC for different secrets', () => {
      const payload = JSON.stringify({ update_id: 789 });
      
      const hmac1 = computeHmacSha256('secret-1', payload);
      const hmac2 = computeHmacSha256('secret-2', payload);
      
      expect(hmac1).not.toBe(hmac2);
    });
  });
});

describe('Webhook route — static secret + Firestore replay (B5)', () => {
  const http = require('http');
  const { createApp } = require('../../../api/src/app');
  const { axios } = require('../../config');

  const WEBHOOK_SECRET = 'test-webhook-secret-fixture';
  const BOT_TOKEN = 'test-bot-token-fixture';

  let db;
  let server;
  let baseUrl;
  let postSpy;

  function postUpdate(update, { secret = WEBHOOK_SECRET } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (secret !== null) headers['x-telegram-bot-api-secret-token'] = secret;
    return fetch(`${baseUrl}/api/telegramWebhook`, {
      method: 'POST',
      headers,
      body: JSON.stringify(update),
    });
  }

  function linkUpdate(updateId, { token, chatId }) {
    return {
      update_id: updateId,
      message: {
        message_id: 1,
        from: { id: chatId, is_bot: false, first_name: 'Webhook' },
        chat: { id: chatId, first_name: 'Webhook', type: 'private' },
        date: Math.floor(Date.now() / 1000),
        text: `/start ${token}`,
      },
    };
  }

  // R-A (T5.1): fixed update_ids poison re-runs against a persistent emulator —
  // the replay guard sees the marker from the previous run and skips side effects.
  // Clean the markers (and fixture docs) before AND after the suite.
  const REPLAY_UPDATE_IDS = [770001, 770002, 770003, 770004, 770005];
  const FIXTURE_DOCS = [
    ['resellers', 'wp-reseller-ok'],
    ['resellers', 'wp-reseller-replay'],
    ['telegram_tokens', 'WPOK123'],
    ['telegram_tokens', 'WPREP12'],
  ];

  async function cleanWebhookFixtures() {
    const batch = db.batch();
    for (const id of REPLAY_UPDATE_IDS) {
      batch.delete(db.collection('telegram_webhook_replay').doc(String(id)));
    }
    for (const [col, id] of FIXTURE_DOCS) {
      batch.delete(db.collection(col).doc(id));
    }
    await batch.commit();
  }

  beforeAll(async () => {
    process.env.TELEGRAM_BOT_TOKEN = BOT_TOKEN;
    process.env.TELEGRAM_WEBHOOK_SECRET = WEBHOOK_SECRET;

    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: 'demo-ejstore' });
    }
    db = admin.firestore();

    await cleanWebhookFixtures();

    postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ data: { ok: true } });

    server = http.createServer(createApp());
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (postSpy) postSpy.mockRestore();
    if (db) await cleanWebhookFixtures().catch(() => {});
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
  });

  beforeEach(() => {
    postSpy.mockClear();
  });

  test('wrong secret → 401, no Firestore write', async () => {
    const updateId = 770001;
    const res = await postUpdate(linkUpdate(updateId, { token: 'WRONGSEC1', chatId: 555001 }), {
      secret: 'not-the-secret',
    });
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe('INVALID_SIGNATURE');

    expect((await db.collection('telegram_webhook_replay').doc(String(updateId)).get()).exists).toBe(false);
    expect((await db.collection('resellers').doc('wp-wrong-sec').get()).exists).toBe(false);
  });

  test('missing secret header → 401, no Firestore write', async () => {
    const updateId = 770002;
    const res = await postUpdate(linkUpdate(updateId, { token: 'NOHEADER1', chatId: 555002 }), {
      secret: null,
    });
    expect(res.status).toBe(401);
    expect((await db.collection('telegram_webhook_replay').doc(String(updateId)).get()).exists).toBe(false);
  });

  test('valid secret + link flow → 200, writes the same documents as the original', async () => {
    const updateId = 770003;
    const uid = 'wp-reseller-ok';
    await db.collection('resellers').doc(uid).set({ telegramChatId: '' });
    await db.collection('telegram_tokens').doc('WPOK123').set({
      uid,
      tenantId: 'tenant-wp',
      role: 'reseller',
      expiresAt: Date.now() + 5 * 60 * 1000,
      createdAt: admin.firestore.Timestamp.now(),
    });

    const res = await postUpdate(linkUpdate(updateId, { token: 'WPOK123', chatId: 666123 }));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('OK');

    const resellerDoc = await db.collection('resellers').doc(uid).get();
    expect(resellerDoc.data().telegramChatId).toBe('666123');
    expect((await db.collection('telegram_tokens').doc('WPOK123').get()).exists).toBe(false);

    const replayDoc = await db.collection('telegram_webhook_replay').doc(String(updateId)).get();
    expect(replayDoc.exists).toBe(true);
    expect(replayDoc.data().expiresAt).toBeInstanceOf(admin.firestore.Timestamp);

    expect(postSpy).toHaveBeenCalledTimes(1);
  });

  test('replay of a processed update_id → 200 OK, no second side effect', async () => {
    const updateId = 770004;
    const uid = 'wp-reseller-replay';
    await db.collection('resellers').doc(uid).set({ telegramChatId: '' });
    await db.collection('telegram_tokens').doc('WPREP12').set({
      uid,
      tenantId: 'tenant-wp',
      role: 'reseller',
      expiresAt: Date.now() + 5 * 60 * 1000,
      createdAt: admin.firestore.Timestamp.now(),
    });

    const first = await postUpdate(linkUpdate(updateId, { token: 'WPREP12', chatId: 666777 }));
    expect(first.status).toBe(200);
    expect(postSpy).toHaveBeenCalledTimes(1);

    const replay = await postUpdate(
      linkUpdate(updateId, { token: 'WPREP12', chatId: 888999 }),
      { secret: WEBHOOK_SECRET }
    );
    expect(replay.status).toBe(200);
    expect(await replay.text()).toBe('OK');

    const resellerDoc = await db.collection('resellers').doc(uid).get();
    expect(resellerDoc.data().telegramChatId).toBe('666777');
    expect(postSpy).toHaveBeenCalledTimes(1);
  });

  test('valid secret + update without message text → 200 processed (replay marker written)', async () => {
    const updateId = 770005;
    const res = await postUpdate({ update_id: updateId, message: { chat: { id: 1 } } });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('OK');

    const replayDoc = await db.collection('telegram_webhook_replay').doc(String(updateId)).get();
    expect(replayDoc.exists).toBe(true);
  });

  test('missing update_id → 400 invalid payload', async () => {
    const res = await postUpdate({ message: { chat: { id: 1 } } });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('INVALID_PAYLOAD');
  });
});