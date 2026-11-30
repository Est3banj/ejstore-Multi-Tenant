// B4 guard: every ported module exports pure handlers (no runWith/onCall wrappers).
// A wrapped callable would not be `typeof function` with (data, context) arity at the registry.

const EXPECTED = {
  '../../auth': ['getUserRole', 'getUserRoleHandler', 'createAdmin'],
  '../../otp': ['sendOtpVerification', 'verifyOtpCode'],
  '../../accounts': ['getPublicAccount', 'createAccountWithProfiles', 'updateTicketCredentials', 'adminUpdateTicket'],
  '../../admin': ['loadCustomerBalance', 'createReseller', 'adminDeleteResellerByEmail', 'loadResellerBalance'],
  '../../purchases': ['processPurchase', 'processBulkPurchase'],
  '../../diamondOrders': ['createDiamondOrder', 'processDiamondOrder'],
  '../../verifyFreeFireId': ['verifyFreeFireId', 'clearFreeFireVerifyState'],
  '../../recharges': ['createRechargeRequest', 'processRecharge', 'checkRechargePayment', 'getRechargeHistory'],
  '../../publicStats': ['getPublicStats'],
  '../../roulette': ['processSpin', 'notifyPrizeWon'],
  '../../email': ['sendEmail', 'getSmtpConfig', 'saveSmtpConfig', 'sendTestEmail'],
  '../../email-imap': ['extraerCodigo', 'saveEmailConfig', 'getEmailConfig', 'testEmailConnection', 'checkEmailStatus'],
  '../../telegram': ['generateTelegramToken', 'telegramWebhook', 'checkTelegramStatus', 'sendTestTelegram'],
  '../../tenants': ['createSuperadminBootstrap', 'setTenantClaims', 'createTenant', 'verifyTenantAccess', 'migrateCustomersTenantId'],
  '../../services/notificationTriggers': [
    'notifyNewRechargeOnce',
    'notifyTicketCreatedOnce',
    'notifyTicketResolvedOnce',
    'onUsuarioCreado',
    'onNuevaRecarga',
    'onTicketCreated',
    'onTicketUpdated',
  ],
};

describe('B4: modules export pure handlers (no firebase cloud functions wrappers)', () => {
  // unit setup jest.mock()s ../email and ../telegram with notification-only stubs;
  // requireActual asserts the real module shape.
  const ACTUAL_ONLY = ['../../email', '../../telegram', '../../services/notificationTriggers'];
  for (const [modPath, names] of Object.entries(EXPECTED)) {
    const load = () =>
      ACTUAL_ONLY.includes(modPath)
        ? jest.requireActual(modPath)
        : require(modPath);
    test(`${modPath} exports ${names.join(', ')} as plain functions`, () => {
      const mod = load();
      for (const name of names) {
        expect(typeof mod[name]).toBe('function');
      }
    });
  }

  test('no module still depends on a config.functions compat bridge', () => {
    const config = require('../../config');
    expect(config.functions).toBeUndefined();
  });
});
