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
