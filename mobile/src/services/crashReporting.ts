import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
export const crashReportingEnabled = process.env.EXPO_PUBLIC_APP_MODE !== 'demo' && Boolean(dsn);
if (crashReportingEnabled) {
  Sentry.init({
    dsn,
    release: `hostelbite@${Constants.expoConfig?.version ?? 'unknown'}`,
    environment: process.env.EXPO_PUBLIC_RELEASE_ENVIRONMENT ?? 'development',
    sendDefaultPii: false,
    maxBreadcrumbs: 0,
    tracesSampleRate: 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    attachScreenshot: false,
    attachViewHierarchy: false,
    beforeSend(event) {
      // Never attach RPC bodies, account identity, arbitrary messages or request URLs.
      delete event.user;
      delete event.request;
      delete event.extra;
      delete event.breadcrumbs;
      delete event.message;
      for (const value of event.exception?.values ?? []) {
        value.value = 'Application failure';
        for (const frame of value.stacktrace?.frames ?? []) delete frame.vars;
      }
      return event;
    },
  });
}
export function reportRenderCrash(error: Error) {
  if (crashReportingEnabled) Sentry.captureException(error);
}
