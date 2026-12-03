import { describe, it, expect } from 'vitest';
import { logEvent } from 'firebase/analytics';
import { logAnalyticsEvent } from '../services/firebase';

// Estado default del mock de setup.ts: isSupported() → false → analytics
// queda null en services/firebase.ts → el wrapper debe ser no-op silencioso.
describe('logAnalyticsEvent — analytics no disponible (estado default)', () => {
  it('es no-op: nunca llama al logEvent de firebase', () => {
    logAnalyticsEvent('login', { method: 'password' });
    logAnalyticsEvent('purchase', { currency: 'COP', value: 1000, item_name: 'Netflix' });
    logAnalyticsEvent('page_view', { page_path: '/', page_title: '' });

    expect(logEvent).not.toHaveBeenCalled();
  });

  it('no lanza, incluso con params opcionales ausentes', () => {
    expect(() => logAnalyticsEvent('page_view')).not.toThrow();
    expect(() => logAnalyticsEvent('custom_event', { foo: 'bar' })).not.toThrow();

    expect(logEvent).not.toHaveBeenCalled();
  });
});
