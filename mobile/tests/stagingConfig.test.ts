import { test } from 'node:test';
import assert from 'node:assert/strict';
import configure from '../app.config.ts';
test('staging builds fail closed without a separate, matching backend', () => {
  const names = [
    'EAS_BUILD_PROFILE',
    'EXPO_PUBLIC_APP_MODE',
    'EXPO_PUBLIC_SUPABASE_URL',
    'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    'HB_STAGING_PROJECT_REF',
  ];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const context = {
    config: { name: 'Fixture', slug: 'fixture' },
    projectRoot: '.',
    staticConfigPath: null,
    packageJsonPath: '.',
    dynamicConfigPath: null,
  };
  try {
    process.env.EAS_BUILD_PROFILE = 'staging';
    process.env.EXPO_PUBLIC_APP_MODE = 'live';
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fixture';
    delete process.env.HB_STAGING_PROJECT_REF;
    assert.throws(() => configure(context), /separate Supabase/);
    process.env.HB_STAGING_PROJECT_REF = 'emjhjgcxdtrhiyoarmon';
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://emjhjgcxdtrhiyoarmon.supabase.co';
    assert.throws(() => configure(context), /separate Supabase/);
    process.env.HB_STAGING_PROJECT_REF = 'staging-fixture';
    assert.throws(() => configure(context), /separate Supabase/);
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://staging-fixture.supabase.co';
    assert.equal(configure(context).name, 'HostelBite');
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});

test('the crash-test profile requires Sentry and keeps the crash screen out of production', () => {
  const names = [
    'EAS_BUILD_PROFILE',
    'HB_NATIVE_CRASH_TEST',
    'EXPO_PUBLIC_APP_MODE',
    'EXPO_PUBLIC_SENTRY_DSN',
    'SENTRY_ORG',
    'SENTRY_PROJECT',
    'EXPO_PUBLIC_SUPABASE_URL',
    'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  ];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const context = {
    config: { name: 'HostelBite', slug: 'hostelbite', android: { package: 'com.hostelbite.app' } },
    projectRoot: '.',
    staticConfigPath: null,
    packageJsonPath: '.',
    dynamicConfigPath: null,
  };
  try {
    process.env.EAS_BUILD_PROFILE = 'crash-test';
    process.env.EXPO_PUBLIC_APP_MODE = 'live';
    delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    assert.throws(() => configure(context), /requires an HTTPS Sentry DSN/);
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://public@example.invalid/1';
    process.env.SENTRY_ORG = 'fixture';
    process.env.SENTRY_PROJECT = 'fixture';
    assert.equal(configure(context).android?.package, 'com.hostelbite.crashtest');
    assert.equal(configure(context).extra?.nativeCrashTest, true);
    delete process.env.EAS_BUILD_PROFILE;
    process.env.HB_NATIVE_CRASH_TEST = '1';
    assert.equal(configure(context).extra?.nativeCrashTest, true);
    process.env.EAS_BUILD_PROFILE = 'production';
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://fixture.supabase.co';
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fixture';
    assert.equal(configure(context).android?.package, 'com.hostelbite.app');
    assert.equal(configure(context).extra?.nativeCrashTest, false);
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});
