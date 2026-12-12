import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, copyFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { requireLocalDocker, requireTestIdentity } from './postgresIsolation.mjs';

test('bundle generation requires intent and range and preserves existing files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'hb-deployment-'));
  await mkdir(join(root, 'supabase/migrations'), { recursive: true });
  await copyFile(new URL('../../supabase/prepare-deployment.mjs', import.meta.url), join(root, 'supabase/tool.mjs'));
  for (const file of ['202612010001_core.sql','202612010002_commands.sql'])
    await copyFile(new URL('../../supabase/migrations/' + file, import.meta.url), join(root,'supabase/migrations',file));
  await copyFile(new URL('../../supabase/deploy-initial.sql', import.meta.url), join(root,'supabase/deploy-initial.sql'));
  const historical = await readFile(join(root,'supabase/deploy-initial.sql'));
  const run = args => execFileSync(process.execPath,[join(root,'supabase/tool.mjs'),...args],{stdio:'pipe'});
  const range = ['--from','202612010001','--to','202612010002'];
  for (const args of [[],['--generate'],['--generate',...range],['--generate',...range,'--fresh-database','--output','../../deploy-initial.sql'],
    ['--serve',...range,'--output','bad.sql']]) assert.throws(()=>run(args));
  run(['--preview',...range]);
  run(['--generate',...range,'--fresh-database','--output','fresh.sql']);
  const output = join(root,'artifacts/deployment/fresh.sql');
  const first = await readFile(output);
  assert.throws(()=>run(['--generate',...range,'--fresh-database','--output','fresh.sql']));
  assert.deepEqual(await readFile(output),first);
  assert.deepEqual(await readFile(join(root,'supabase/deploy-initial.sql')),historical);
});

test('PostgreSQL guards reject remote, overridden and mismatched environments', () => {
  requireLocalDocker('unix:///var/run/docker.sock',{});
  requireLocalDocker('npipe:////./pipe/dockerDesktopLinuxEngine',{});
  for (const endpoint of ['tcp://127.0.0.1:2375','ssh://host',''])
    assert.throws(()=>requireLocalDocker(endpoint,{}));
  assert.throws(()=>requireLocalDocker('unix:///var/run/docker.sock',{DOCKER_HOST:'remote'}));
  requireTestIdentity('test|marker|true','test','marker');
  assert.throws(()=>requireTestIdentity('production|marker|false','test','marker'));
});
