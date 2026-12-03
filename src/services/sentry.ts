import * as Sentry from '@sentry/react';

let initialized = false;

export function initSentry(): void {
  if (initialized) return;

  const dsn = import.meta.env.VITE_SENTRY_DSN;
  const environment = import.meta.env.VITE_SENTRY_ENVIRONMENT || 'development';

  if (!dsn) {
    console.warn('[Sentry] DSN not configured, skipping initialization');
    return;
  }

  Sentry.init({
    dsn,
    environment,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration({
        maskAllText: true,
        blockAllMedia: true,
      }),
    ],
    tracesSampleRate: 0.1,
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
    beforeSend(event: Sentry.ErrorEvent, hint: Sentry.EventHint) {
      const error = hint.originalException;
      if (error instanceof Error) {
        if (error.message.includes('Non-Error promise rejection captured')) {
          return null;
        }
        if (error.message.includes('ResizeObserver loop limit exceeded')) {
          return null;
        }
      }
      return event;
    },
  });

  initialized = true;
  console.log('[Sentry] Initialized');
}

export function captureException(error: Error, options?: { tags?: Record<string, string>; extra?: Record<string, unknown> }): string {
  if (!initialized) {
    console.warn('[Sentry] Not initialized, logging to console:', error);
    return '';
  }

  const eventId = Sentry.captureException(error, {
    tags: options?.tags,
    extra: options?.extra,
  });

  return eventId;
}

export function captureMessage(message: string, level: Sentry.SeverityLevel = 'info', _options?: { tags?: Record<string, string>; extra?: Record<string, unknown> }): string {
  if (!initialized) {
    console.log(`[Sentry] ${level}:`, message);
    return '';
  }

  return Sentry.captureMessage(message, level);
}

export function setUserContext(user: { id: string; email?: string; role?: string; tenantId?: string } | null): void {
  if (!initialized) return;
  
  if (user) {
    Sentry.setUser({
      id: user.id,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
    });
  } else {
    Sentry.setUser(null);
  }
}

export function addBreadcrumb(breadcrumb: Sentry.Breadcrumb): void {
  if (!initialized) return;
  Sentry.addBreadcrumb(breadcrumb);
}

export { Sentry };