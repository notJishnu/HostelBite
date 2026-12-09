// Explicit opt-in integration test: cached PostgreSQL 17 image, Docker running.
// No host ports, external network, hosted credentials, or real notifications.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const container = `hb-deadline-${randomUUID().slice(0, 8)}`;
const database = 'hostelbite_deadline_test';
const buyer = '11111111-1111-4111-8111-111111111111';
const seller = '22222222-2222-4222-8222-222222222222';
let created = false;

function docker(args, input = '') {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, { windowsHide: true });
    let stdout = '',
      stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Local Docker command timed out'));
    }, 60000);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.stdout.on('data', (data) => {
      stdout += data;
    });
    child.stderr.on('data', (data) => {
      stderr += data;
    });
    child.stdin.on('error', () => {});
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(`Docker exited ${code}: ${stderr}`));
    });
    child.stdin.end(input);
  });
}
// Keep independent psql sessions alive so Docker process startup does not
// dominate (or accidentally cross) the synchronized test deadlines.
const sessions = new Map();
function session(name) {
  if (sessions.has(name)) return sessions.get(name);
  const child = spawn(
    'docker',
    [
      'exec',
      '-i',
      container,
      'psql',
      '-X',
      '-qAt',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'postgres',
      '-d',
      database,
    ],
    { windowsHide: true },
  );
  let pending,
    stderr = '',
    closed = false;
  function failed(error) {
    closed = true;
    sessions.delete(name);
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      pending = null;
    }
  }
  child.on('error', failed);
  child.on('close', (code) => failed(new Error(`Local psql exited ${code}: ${stderr}`)));
  child.stdin.on('error', () => {});
  child.stderr.on('data', (data) => {
    stderr += data;
  });
  child.stdout.on('data', (data) => {
    if (!pending) return;
    pending.output += data;
    const position = pending.output.indexOf(pending.marker);
    if (position < 0) return;
    const result = pending.output.slice(0, position).trim();
    const done = pending;
    pending = null;
    clearTimeout(done.timer);
    done.resolve(result);
  });
  const connection = {
    query(text) {
      assert.ok(!closed && !pending, 'Use a separate session for concurrent SQL');
      return new Promise((resolve, reject) => {
        const marker = `HB_DONE_${randomUUID().replaceAll('-', '')}`;
        const timer = setTimeout(() => {
          child.kill();
          failed(new Error(`Local SQL timed out: ${stderr}`));
        }, 60000);
        pending = { marker, timer, resolve, reject, output: '' };
        child.stdin.write(
          `reset role; set request.jwt.claim.sub='';\n${text}\n;\nselect '${marker}';\n`,
        );
      });
    },
    close() {
      if (closed) return Promise.resolve();
      return new Promise((resolve) => {
        child.once('close', resolve);
        child.stdin.end();
      });
    },
  };
  sessions.set(name, connection);
  return connection;
}
const sql = (text, name = 'observer') => session(name).query(text);
const json = async (text) => JSON.parse(await sql(text));
const commandSql = (user, command, key = randomUUID(), rpc = 'hb_command_v2') => `
  set role authenticated;
  set request.jwt.claim.sub='${user}';
  select public.${rpc}('${JSON.stringify(command)}'::jsonb,'${key}'::uuid);
`;
const command = (user, payload, key, rpc) => json(commandSql(user, payload, key, rpc));
const request = (id) => ({
  type: 'request',
  id,
  items: [{ listingId: 'deadline-chips', quantity: 1, expectedPrice: 2000 }],
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Shared only with the explicit local load driver; importing retains isolation/cleanup hooks.
export { sql, commandSql, docker, container, database };

async function until(check, message, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await check()) return;
    await sleep(40);
  }
  throw new Error(message);
}

before(async () => {
  await docker([
    'run',
    '-d',
    '--pull',
    'never',
    '--network',
    'none',
    '--name',
    container,
    '-e',
    `POSTGRES_DB=${database}`,
    '-e',
    'POSTGRES_HOST_AUTH_METHOD=trust',
    'postgres:17',
  ]);
  created = true;
  const isolation = JSON.parse(
    await docker(['inspect', '--format', '{{json .HostConfig}}', container]),
  );
  assert.equal(isolation.NetworkMode, 'none');
  assert.ok(!isolation.PortBindings || Object.keys(isolation.PortBindings).length === 0);
  assert.equal(isolation.Privileged, false);
  try {
    await until(
      async () => {
        try {
          return (await sql('select current_database()')) === database;
        } catch {
          return false;
        }
      },
      'Disposable PostgreSQL did not become ready',
      60000,
    );
  } catch (error) {
    throw new Error(`${error.message}\n${await docker(['logs', container])}`);
  }
  await sql(`
    create role anon; create role authenticated; create role service_role;
    create publication supabase_realtime;
    create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
    create table auth.identities(user_id uuid,provider text);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select,insert on storage.objects to authenticated;
  `);
  const directory = new URL('../../supabase/migrations/', import.meta.url);
  const migrations = [];
  for (const file of (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort()) {
    // Scheduler registration is not part of this isolated SQL/locking test.
    if (file === '202612010004_schedule.sql') continue;
    if (
      process.env.HOSTELBITE_DEADLINE_BASELINE === '1' &&
      file === '202612080022_order_deadline_clock.sql'
    )
      continue;
    migrations.push(await readFile(new URL(file, directory), 'utf8'));
  }
  await sql(migrations.join('\n'));
  await sql(`
    insert into private.hostels(id,name) values('deadline-hostel','Deadline test hostel');
    insert into private.profiles(id,name,hostel_id,room,onboarded,open)
      values('${buyer}','Test buyer','deadline-hostel','101',true,false),
            ('${seller}','Test seller','deadline-hostel','102',true,true);
    insert into private.listings(id,seller_id,hostel_id,name,category,price,stock,photo)
      values('deadline-chips','${seller}','deadline-hostel','Sealed chips','Snacks',2000,20,'${seller}/test.jpg');
  `);
  await Promise.all([sql('select 1', 'blocker'), sql('select 1', 'actor')]);
});

after(async () => {
  // Remove only the uniquely named disposable instance created by this test.
  await Promise.allSettled([...sessions.values()].map((connection) => connection.close()));
  if (created) await docker(['rm', '-f', '-v', container]);
});

async function acrossLock(id, action, rpc = 'hb_command_v2', lock = 'market') {
  assert.equal((await command(buyer, request(id))).ok, true);
  if (action === 'complete')
    assert.equal((await command(seller, { type: 'accept', orderId: id })).ok, true);
  const stock = Number(await sql("select stock from private.listings where id='deadline-chips'"));
  await sql(
    `update private.orders set deadline=clock_timestamp()+interval '2 seconds' where id='${id}'`,
  );
  const marker = `deadline-blocker-${id}`;
  const lockSql =
    lock === 'market'
      ? 'select private.lock_market();'
      : lock === 'order'
        ? `select id from private.orders where id='${id}' for update;`
        : "select id from private.listings where id='deadline-chips' for update;";
  const blocker = sql(
    `begin; set application_name='${marker}'; ${lockSql} select pg_sleep(4); commit;`,
    'blocker',
  );
  // Attach handlers immediately so a failing fixture cannot cause unhandled rejection.
  blocker.catch(() => {});
  let pending;
  try {
    await until(
      async () =>
        (await sql(
          `select count(*) from pg_stat_activity where application_name='${marker}' and wait_event='PgSleep'`,
        )) === '1',
      'Blocker did not acquire lock',
    );
    const work =
      action === 'expire'
        ? 'set role service_role; select public.hb_expire_orders();'
        : commandSql(seller, { type: action, orderId: id }, randomUUID(), rpc);
    pending = sql(work, 'actor');
    pending.catch(() => {});
    await until(
      async () =>
        (await sql(
          `select count(*) from pg_stat_activity where wait_event_type='Lock' and '${marker}' in (select application_name from pg_stat_activity b where b.pid=any(pg_blocking_pids(pg_stat_activity.pid)))`,
        )) === '1',
      'Action did not wait on the intended lock',
    );
    // Establish that it reached PostgreSQL before expiry, then wait for release.
    assert.equal(
      await sql(`select deadline>clock_timestamp() from private.orders where id='${id}'`),
      't',
    );
    await blocker;
    assert.equal(
      await sql(`select deadline<clock_timestamp() from private.orders where id='${id}'`),
      't',
    );
    const result = await pending;
    if (action === 'expire') assert.ok(Number(result) >= 1);
    else
      assert.equal(
        JSON.parse(result).ok,
        false,
        `${rpc} ${action} accepted after a ${lock} lock wait`,
      );
    await sql('select public.hb_expire_orders()');
    const row = await json(
      `select row_to_json(o) from (select status,completed_at from private.orders where id='${id}') o`,
    );
    assert.equal(row.status, action === 'complete' ? 'cancelled' : 'expired');
    assert.equal(row.completed_at, null);
    const expected = stock + (action === 'complete' ? 1 : 0);
    assert.equal(
      Number(await sql("select stock from private.listings where id='deadline-chips'")),
      expected,
    );
    assert.equal(await sql('select public.hb_expire_orders()'), '0');
    assert.equal(
      Number(await sql("select stock from private.listings where id='deadline-chips'")),
      expected,
    );
  } finally {
    await Promise.allSettled([blocker, pending]);
  }
}

test('both command versions reject acceptance and pickup after the marketplace lock crosses a deadline', async () => {
  for (const rpc of ['hb_command', 'hb_command_v2']) {
    await acrossLock(`market-accept-${rpc}`, 'accept', rpc);
    await acrossLock(`market-complete-${rpc}`, 'complete', rpc);
  }
});

test('scheduled expiry observes wall time after waiting for the marketplace lock', async () => {
  await acrossLock('market-expiry', 'expire');
});

test('acceptance rechecks time after inventory row-lock waits', async () => {
  await acrossLock('inventory-accept', 'accept', 'hb_command_v2', 'listing');
});

test('acceptance and pickup recheck time after order row-lock waits', async () => {
  await acrossLock('row-accept', 'accept', 'hb_command_v2', 'order');
  await acrossLock('row-complete', 'complete', 'hb_command_v2', 'order');
});

test('on-time acceptance preserves atomic stock reservation and an unchanged pickup window on retry', async () => {
  assert.equal((await command(buyer, request('on-time-control'))).ok, true);
  const key = randomUUID(),
    payload = { type: 'accept', orderId: 'on-time-control' };
  const before = Number(await sql("select stock from private.listings where id='deadline-chips'"));
  assert.equal((await command(seller, payload, key)).ok, true);
  const row = await sql(
    "select accepted_at::text||'/'||deadline::text from private.orders where id='on-time-control'",
  );
  assert.equal(
    await sql(
      "select extract(epoch from deadline-accepted_at)::integer from private.orders where id='on-time-control'",
    ),
    '1800',
  );
  assert.equal((await command(seller, payload, key)).ok, true);
  assert.equal(
    await sql(
      "select accepted_at::text||'/'||deadline::text from private.orders where id='on-time-control'",
    ),
    row,
  );
  assert.equal(
    Number(await sql("select stock from private.listings where id='deadline-chips'")),
    before - 1,
  );
});

test('competing buyers reserve the last unit once and concurrent cancellations return it once', async () => {
  const buyers = Array.from({ length: 8 }, () => randomUUID());
  await sql("update private.listings set stock=1 where id='deadline-chips'");
  for (const [i, id] of buyers.entries()) {
    await sql(`insert into private.profiles(id,name,hostel_id,room,onboarded)
      values('${id}','Race buyer','deadline-hostel','201',true)`);
    assert.equal((await command(id, request(`competing-${i}`))).ok, true);
    await sql('select 1', `competitor-${i}`);
  }
  // Queue every independent session behind one held marketplace lock.
  await sql('begin; select private.lock_market()', 'blocker');
  const attempts = buyers.map((_, i) =>
    sql(commandSql(seller, { type: 'accept', orderId: `competing-${i}` }), `competitor-${i}`),
  );
  try {
    await until(
      async () =>
        Number(await sql("select count(*) from pg_stat_activity where wait_event_type='Lock'")) >=
        buyers.length,
      'Competitors did not reach the barrier',
    );
  } finally {
    await sql('commit', 'blocker');
  }
  const results = (await Promise.all(attempts)).map(JSON.parse);
  assert.equal(results.filter((r) => r.ok).length, 1);
  assert.equal(await sql("select stock from private.listings where id='deadline-chips'"), '0');
  const winner = `competing-${results.findIndex((r) => r.ok)}`;
  const cancels = await Promise.all(
    buyers.map((_, i) =>
      sql(
        commandSql(seller, {
          type: 'cancel',
          orderId: winner,
          reason: 'Concurrent recovery check',
        }),
        `competitor-${i}`,
      ),
    ),
  );
  assert.equal(cancels.map(JSON.parse).filter((r) => r.ok).length, 1);
  assert.equal(await sql("select stock from private.listings where id='deadline-chips'"), '1');
});

test('overlapping push claims are exclusive and stale leases cannot settle a job', async () => {
  await sql(`insert into private.device_tokens(token,user_id)
    values('ExponentPushToken[local-recovery]','${buyer}');
    select private.notify('${buyer}','Recovery fixture','Synthetic notification','order','{}'::jsonb);`);
  const claims = await Promise.all(
    [0, 1, 2].map((i) =>
      sql('set role service_role; select public.hb_claim_push(100)', `worker-${i}`),
    ),
  );
  const jobs = claims.flatMap(JSON.parse);
  assert.ok(jobs.length > 0);
  assert.equal(new Set(jobs.map((j) => j.id)).size, jobs.length);
  const job = jobs[0];
  await sql(
    `set role service_role; select public.hb_finish_push(${job.id},'${randomUUID()}','invalid-ticket',null)`,
  );
  assert.equal(
    await sql(`select ticket_id is null from private.push_queue where id=${job.id}`),
    't',
  );
  await sql(
    `set role service_role; select public.hb_finish_push(${job.id},'${job.lease}',null,'Temporary provider failure')`,
  );
  assert.equal(
    await sql(`select sent_at is null and available_at>clock_timestamp() and lease_until is null
    from private.push_queue where id=${job.id}`),
    't',
  );
  const immediate = JSON.parse(
    await sql('set role service_role; select public.hb_claim_push(100)'),
  );
  assert.ok(!immediate.some((j) => j.id === job.id), 'Backoff must prevent an immediate retry');
});

test('a logical backup restores records, synthetic auth relationships and photo metadata into a fresh database', async () => {
  await sql(`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    values('${buyer}','restore@example.test',clock_timestamp(),'{}') on conflict(id) do nothing;
    insert into auth.identities(user_id,provider) values('${buyer}','google');
    insert into storage.objects(bucket_id,name) values('listing-photos','${seller}/test.jpg');`);
  const signature = `select md5(jsonb_build_object(
    'orders',(select jsonb_agg(to_jsonb(o) order by id) from private.orders o),
    'lines',(select jsonb_agg(to_jsonb(l) order by order_id,listing_id) from private.order_lines l),
    'profiles',(select jsonb_agg(to_jsonb(p) order by id) from private.profiles p),
    'auth',(select jsonb_agg(to_jsonb(u) order by id) from auth.users u),
    'identities',(select jsonb_agg(to_jsonb(i) order by user_id) from auth.identities i),
    'objects',(select jsonb_agg(to_jsonb(s) order by name) from storage.objects s)
  )::text)`;
  const expected = await sql(signature);
  await docker([
    'exec',
    container,
    'pg_dump',
    '-U',
    'postgres',
    '-d',
    database,
    '-Fc',
    '-f',
    '/tmp/restore-drill.dump',
  ]);
  const restored = `${database}_restored`;
  await docker(['exec', container, 'createdb', '-U', 'postgres', restored]);
  await docker([
    'exec',
    container,
    'pg_restore',
    '-U',
    'postgres',
    '-d',
    restored,
    '--exit-on-error',
    '/tmp/restore-drill.dump',
  ]);
  const actual = await docker([
    'exec',
    container,
    'psql',
    '-XqAt',
    '-U',
    'postgres',
    '-d',
    restored,
    '-c',
    signature,
  ]);
  assert.equal(actual, expected);
  const relationships = await docker([
    'exec',
    container,
    'psql',
    '-XqAt',
    '-U',
    'postgres',
    '-d',
    restored,
    '-c',
    `select count(*) from auth.users u join auth.identities i on i.user_id=u.id join private.profiles p on p.id=u.id where u.id='${buyer}'`,
  ]);
  assert.equal(relationships, '1');
  // Storage bytes need an independent backup. Use a public app asset as a synthetic photo,
  // never a student's media; this checks local archive recovery, not the hosted Storage API.
  await docker(['exec', container, 'mkdir', '/tmp/photo-source', '/tmp/photo-restored']);
  await docker([
    'cp',
    fileURLToPath(new URL('../assets/favicon.png', import.meta.url)),
    `${container}:/tmp/photo-source/fixture.png`,
  ]);
  await docker([
    'exec',
    container,
    'tar',
    '-C',
    '/tmp/photo-source',
    '-cf',
    '/tmp/photo-backup.tar',
    'fixture.png',
  ]);
  await docker([
    'exec',
    container,
    'tar',
    '-C',
    '/tmp/photo-restored',
    '-xf',
    '/tmp/photo-backup.tar',
  ]);
  const originalPhoto = await docker([
    'exec',
    container,
    'sha256sum',
    '/tmp/photo-source/fixture.png',
  ]);
  const restoredPhoto = await docker([
    'exec',
    container,
    'sha256sum',
    '/tmp/photo-restored/fixture.png',
  ]);
  assert.equal(restoredPhoto.split(' ')[0], originalPhoto.split(' ')[0]);
});
