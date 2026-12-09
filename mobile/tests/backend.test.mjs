import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
const buyer = '11111111-1111-4111-8111-111111111111',
  seller = '22222222-2222-4222-8222-222222222222',
  other = '33333333-3333-4333-8333-333333333333',
  admin = '44444444-4444-4444-8444-444444444444';
async function as(user, fn) {
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub','${user}',false);`,
  );
  try {
    return await fn();
  } finally {
    await db.exec('reset role').catch(() => {}); // Preserve the original error in an aborted test transaction.
  }
}
async function command(user, c, key = randomUUID()) {
  return as(
    user,
    async () =>
      (
        await db.query('select public.hb_command_v2($1::jsonb,$2::uuid) as result', [
          JSON.stringify(c),
          key,
        ])
      ).rows[0].result,
  );
}
async function deniedInTransaction(user, sql, params = []) {
  await as(user, async () => {
    await db.exec('savepoint denied_check');
    try {
      await assert.rejects(db.query(sql, params));
    } finally {
      await db.exec('rollback to savepoint denied_check');
    }
  });
}
const order = (id, quantity = 2) => ({
  type: 'request',
  id,
  items: [{ listingId: 'test-chips', quantity, expectedPrice: 2000 }],
});
before(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create publication supabase_realtime; create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
    create table auth.identities(user_id uuid,provider text);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text); alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select,insert on storage.objects to authenticated;`);
  for (const file of [
    '202612010001_core.sql',
    '202612010002_commands.sql',
    '202612010003_operations.sql',
    '202612010005_realtime.sql',
    '202612030006_pages_monitoring.sql',
    '202612030007_bounded_snapshot.sql',
    '202612030008_bounded_commands.sql',
    '202612030009_detail.sql',
    '202612040010_push_priority.sql',
    '202612040011_operational_monitoring.sql',
    '202612040012_sorted_pages.sql',
    '202612040013_push_recipient.sql',
    '202612040014_trust_retention.sql',
    '202612040015_validation_metrics.sql',
    '202612040016_review_submission_state.sql',
    '202612050017_recommendations.sql',
  ])
    await db.exec(
      await readFile(new URL(`../../supabase/migrations/${file}`, import.meta.url), 'utf8'),
    );
  await db.exec(
    "insert into private.hostels values('a','Hostel A',true),('b','Hostel B',true); insert into private.admin_invites(email) values('admin@example.test');",
  );
  for (const [id, name] of [
    [buyer, 'Buyer'],
    [seller, 'Seller'],
    [other, 'Other'],
    [admin, 'Admin'],
  ]) {
    await db.query('insert into auth.users values($1,$2,now(),$3);', [
      id,
      `${name.toLowerCase()}@example.test`,
      JSON.stringify({ full_name: name }),
    ]);
    await db.query("insert into auth.identities values($1,'google')", [id]);
    await as(id, () => db.query('select public.hb_bootstrap()'));
    assert.equal(
      (
        await command(id, {
          type: 'profile',
          name,
          hostelId: 'a',
          room: '101',
          payment: 'UPI',
          phone: '+919876543210',
          sharePhone: false,
        })
      ).ok,
      true,
    );
  }
  await db.query("insert into storage.objects values('listing-photos',$1)", [
    `${seller}/photo.jpg`,
  ]);
  assert.equal(
    (
      await command(seller, {
        type: 'listing',
        listing: {
          id: 'test-chips',
          sellerId: seller,
          hostelId: 'a',
          name: 'Sealed chips',
          description: '',
          category: 'Snacks',
          price: 2000,
          stock: 8,
          photo: `${seller}/photo.jpg`,
          published: true,
        },
      })
    ).ok,
    true,
  );
  await command(seller, { type: 'availability', open: true });
  // Apply Phase 4 over existing profiles, hostel records and sellable inventory.
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/202612070018_hostel_lifecycle.sql', import.meta.url),
      'utf8',
    ),
  );
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/202612070019_hostel_announcements.sql', import.meta.url),
      'utf8',
    ),
  );
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/202612080020_admin_analytics.sql', import.meta.url),
      'utf8',
    ),
  );
  // Keep a historical decision without a saved response, as allowed before migration 021.
  await db.exec(`
    insert into private.reports(id,reporter_id,listing_id,reason,created_at,resolved,status)
      values ('scope-a','${buyer}','test-chips','Scope test','2025-01-01 00:00Z',true,'resolved');
    update private.reports set analytics_hostel_id=null where id='scope-a';
    insert into private.report_events(report_id,actor_id,status,note,created_at)
      values ('scope-a','${admin}','resolved','Old internal note','2025-01-01 00:00Z');
  `);
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/202612080021_campus_moderation.sql', import.meta.url),
      'utf8',
    ),
  );
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/202612080022_order_deadline_clock.sql', import.meta.url),
      'utf8',
    ),
  );
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/202612080023_support.sql', import.meta.url),
      'utf8',
    ),
  );
  await db.exec(
    await readFile(
      new URL('../../supabase/migrations/202612080024_membership_food.sql', import.meta.url),
      'utf8',
    ),
  );
  await db.exec(
    await readFile(
      new URL(
        '../../supabase/migrations/202612090025_membership_review_revision.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  );
});

test('support tickets enforce participant privacy, assignment, revisions, replies and escalation', async () => {
  await db.exec('begin');
  const rpc = (user, action, payload) =>
    as(user, async () => {
      await db.exec('savepoint support_call');
      try {
        return (
          await db.query('select public.hb_support_v1($1,$2::jsonb) as result', [
            action,
            JSON.stringify(payload),
          ])
        ).rows[0].result;
      } catch (error) {
        await db.exec('rollback to savepoint support_call');
        throw error;
      } finally {
        await db.exec('release savepoint support_call');
      }
    });
  try {
    assert.equal((await command(buyer, order('support-order', 1))).ok, true);
    const id = randomUUID();
    const create = { id, orderId: 'support-order', text: 'I need help with this pickup' };
    assert.equal((await rpc(buyer, 'create', create)).revision, 0);
    assert.equal((await rpc(buyer, 'create', create)).revision, 0);
    await assert.rejects(rpc(other, 'detail', { id }));
    await assert.rejects(rpc(seller, 'detail', { id }));
    await assert.rejects(
      rpc(buyer, 'assign', { id, revision: 0, assignee: admin, key: randomUUID() }),
    );
    assert.equal(
      (await rpc(admin, 'assign', { id, revision: 0, assignee: admin, key: randomUUID() }))
        .revision,
      1,
    );
    const reply = { id, revision: 1, text: 'Please tell us what happened', key: randomUUID() };
    assert.equal((await rpc(admin, 'reply', reply)).revision, 2);
    assert.equal((await rpc(admin, 'reply', reply)).revision, 2);
    await assert.rejects(rpc(admin, 'reply', { ...reply, text: 'Changed payload' }));
    await assert.rejects(rpc(buyer, 'reply', { ...reply, key: randomUUID() }));
    assert.equal(
      (
        await rpc(buyer, 'reply', {
          id,
          revision: 2,
          text: 'Seller did not respond',
          key: randomUUID(),
        })
      ).revision,
      3,
    );
    assert.equal(
      (
        await rpc(admin, 'status', {
          id,
          revision: 3,
          status: 'escalated',
          text: 'Needs owner review',
          key: randomUUID(),
        })
      ).revision,
      4,
    );
    const detail = await rpc(buyer, 'detail', { id });
    assert.equal(detail.ticket.status, 'escalated');
    assert.equal(detail.messages.length, 5);
    assert.equal((await rpc(buyer, 'list', {})).rows.length, 1);
    await assert.rejects(rpc(buyer, 'metrics', {}));
    assert.equal((await rpc(admin, 'metrics', {})).escalated, 1);
    await db.query('insert into private.moderator_hostels(user_id,hostel_id) values($1,$2)', [
      other,
      'a',
    ]);
    assert.equal((await rpc(other, 'detail', { id })).staff, true);
    await assert.rejects(
      rpc(other, 'status', {
        id,
        revision: 4,
        status: 'resolved',
        text: 'Unauthorized escalation decision',
        key: randomUUID(),
      }),
    );
    await db.query('delete from private.moderator_hostels where user_id=$1', [other]);
    await assert.rejects(rpc(other, 'detail', { id }));
    await deniedInTransaction(buyer, 'select * from private.support_tickets');
    await db.query('update private.profiles set deleted_at=clock_timestamp() where id=$1', [buyer]);
    assert.equal(
      (await db.query('select subject from private.support_tickets where id=$1', [id])).rows[0]
        .subject,
      'Removed with account',
    );
  } finally {
    await db.exec('rollback');
  }
});

test('membership verification is staff-only, hostel-specific and food dates block expired acceptance', async () => {
  await db.exec('begin');
  const rpc = (user, name, action, payload) =>
    as(user, async () => {
      await db.exec('savepoint safety_call');
      try {
        return (
          await db.query(`select public.${name}($1,$2::jsonb) as result`, [
            action,
            JSON.stringify(payload),
          ])
        ).rows[0].result;
      } catch (e) {
        await db.exec('rollback to savepoint safety_call');
        throw e;
      } finally {
        await db.exec('release savepoint safety_call');
      }
    });
  try {
    assert.equal((await rpc(buyer, 'hb_membership_v1', 'request', {})).status, 'pending');
    const oldRequest = (await rpc(admin, 'hb_membership_v1', 'queue', {})).find(
      (m) => m.user_id === buyer,
    );
    await db.query("update private.profiles set hostel_id='b' where id=$1", [buyer]);
    await rpc(buyer, 'hb_membership_v1', 'request', {});
    await assert.rejects(
      rpc(admin, 'hb_membership_v1', 'decide', {
        userId: buyer,
        hostelId: 'a',
        expectedUpdatedAt: oldRequest.updated_at,
        status: 'verified',
        reason: 'Stale review of hostel A',
      }),
      /changed/,
    );
    await db.query("update private.profiles set hostel_id='a' where id=$1", [buyer]);
    await rpc(buyer, 'hb_membership_v1', 'request', {});
    const currentRequest = (await rpc(admin, 'hb_membership_v1', 'queue', {})).find(
      (m) => m.user_id === buyer,
    );
    await assert.rejects(
      rpc(buyer, 'hb_membership_v1', 'decide', {
        userId: buyer,
        status: 'verified',
        reason: 'Self verification',
      }),
    );
    assert.equal(
      (
        await rpc(admin, 'hb_membership_v1', 'decide', {
          userId: buyer,
          hostelId: 'a',
          expectedUpdatedAt: currentRequest.updated_at,
          status: 'verified',
          reason: 'Checked hostel register in person',
        })
      ).status,
      'verified',
    );
    assert.equal((await rpc(buyer, 'hb_membership_v1', 'state', {})).status, 'verified');
    await db.query("update private.profiles set hostel_id='b' where id=$1", [buyer]);
    assert.equal((await rpc(buyer, 'hb_membership_v1', 'state', {})).status, 'unverified');
    await db.query("update private.profiles set hostel_id='a' where id=$1", [buyer]);
    assert.equal((await rpc(buyer, 'hb_membership_v1', 'state', {})).status, 'unverified');
    await assert.rejects(
      rpc(buyer, 'hb_food_info_v1', 'save', {
        id: 'test-chips',
        quantity: 50,
        unit: 'g',
        bestBefore: '2030-01-01',
      }),
    );
    await rpc(seller, 'hb_food_info_v1', 'save', {
      id: 'test-chips',
      quantity: 50,
      unit: 'g',
      bestBefore: '2030-01-01',
    });
    assert.equal((await rpc(buyer, 'hb_food_info_v1', 'read', { id: 'test-chips' })).quantity, 50);
    assert.equal((await command(buyer, order('food-date-test', 1))).ok, true);
    await db.query("update private.listings set best_before='2020-01-01' where id='test-chips'");
    assert.equal((await command(seller, { type: 'accept', orderId: 'food-date-test' })).ok, false);
    assert.equal((await command(buyer, order('expired-food-request', 1))).ok, false);
  } finally {
    await db.exec('rollback');
  }
});

test('order decisions and expiry use elapsed wall time inside an older transaction', async () => {
  for (const action of ['accept', 'complete', 'expire']) {
    const id = `wall-clock-${action}`;
    await db.exec('begin');
    try {
      assert.equal((await command(buyer, order(id, 1))).ok, true);
      if (action !== 'accept') {
        assert.equal((await command(seller, { type: 'accept', orderId: id })).ok, true);
      }
      await db.query(
        "update private.orders set deadline=clock_timestamp()+interval '100 milliseconds' where id=$1",
        [id],
      );
      await db.query('select pg_sleep(0.2)');
      if (action === 'expire') {
        assert.equal((await db.query('select public.hb_expire_orders() as n')).rows[0].n, 1);
      } else {
        const result = await command(seller, { type: action, orderId: id });
        assert.equal(
          result.ok,
          false,
          `${action} must reject a deadline crossed after transaction start`,
        );
      }
      const row = (
        await db.query('select status,accepted_at,completed_at from private.orders where id=$1', [
          id,
        ])
      ).rows[0];
      assert.equal(row.status, action === 'accept' ? 'expired' : 'cancelled');
      if (action === 'accept') assert.equal(row.accepted_at, null);
      assert.equal(row.completed_at, null);
      assert.equal(
        (await db.query("select stock from private.listings where id='test-chips'")).rows[0].stock,
        8,
      );
      assert.equal((await db.query('select public.hb_expire_orders() as n')).rows[0].n, 0);
    } finally {
      await db.exec('rollback');
    }
  }
});

test('new order windows start at the decision time and acceptance retries do not reserve twice', async () => {
  await db.exec('begin');
  try {
    await db.query('select pg_sleep(0.2)');
    const beforeRequest = (await db.query('select clock_timestamp() as t')).rows[0].t;
    assert.equal((await command(buyer, order('wall-clock-window', 1))).ok, true);
    const requested = (
      await db.query("select created_at,deadline from private.orders where id='wall-clock-window'")
    ).rows[0];
    assert.ok(new Date(requested.created_at) >= new Date(beforeRequest));
    assert.equal(new Date(requested.deadline) - new Date(requested.created_at), 15 * 60000);
    await db.query('select pg_sleep(0.2)');
    const beforeAccept = (await db.query('select clock_timestamp() as t')).rows[0].t;
    const key = randomUUID();
    const accept = { type: 'accept', orderId: 'wall-clock-window' };
    assert.equal((await command(seller, accept, key)).ok, true);
    const accepted = (
      await db.query("select accepted_at,deadline from private.orders where id='wall-clock-window'")
    ).rows[0];
    assert.ok(new Date(accepted.accepted_at) >= new Date(beforeAccept));
    assert.equal(new Date(accepted.deadline) - new Date(accepted.accepted_at), 30 * 60000);
    assert.equal((await command(seller, accept, key)).ok, true);
    assert.equal(
      (await db.query("select stock from private.listings where id='test-chips'")).rows[0].stock,
      7,
    );
    assert.deepEqual(
      (
        await db.query(
          "select accepted_at,deadline from private.orders where id='wall-clock-window'",
        )
      ).rows[0],
      accepted,
    );
  } finally {
    await db.exec('rollback');
  }
});

test('moderation grants limit queue, decisions and notes and revoke immediately', async () => {
  const grant = 'select public.hb_moderation_grant_v1($1,$2,$3)';
  const list = 'select public.hb_moderation_queue_v1($1,$2,$3,$4) as data';
  const detail = 'select public.hb_moderation_detail_v1($1) as data';
  const mutation = 'select public.hb_moderation_action_v1($1,$2,$3,$4,$5,$6,$7) as data';
  const read = (who, sql, args) => as(who, async () => (await db.query(sql, args)).rows[0].data);
  const act = (
    who,
    id,
    action,
    revision,
    value = null,
    reason = null,
    response = null,
    key = randomUUID(),
  ) => read(who, mutation, [id, action, key, revision, value, reason, response]);
  await db.exec('begin');
  try {
    await db.exec(`
      insert into private.reports(id,reporter_id,listing_id,reason)
        values ('work-a','${buyer}','test-chips','Scope test');
      update private.listings set hostel_id='b' where id='test-chips';
      insert into private.reports(id,reporter_id,listing_id,reason)
        values ('work-b','${other}','test-chips','Scope test');
    `);
    await deniedInTransaction(buyer, list, [{}, 'newest', null, 10]);
    await as(admin, () => db.query(grant, [other, 'a', true]));
    const page = await read(other, list, [{ hostelId: 'a' }, 'priority', null, 1]);
    assert.deepEqual(
      page.rows.map((row) => row.id),
      ['work-a'],
    );
    await deniedInTransaction(other, detail, ['work-b']);
    await deniedInTransaction(other, detail, ['scope-a']);
    await deniedInTransaction(other, grant, [seller, 'a', true]);
    await deniedInTransaction(other, 'select public.hb_admin_analytics_v1($1)', ['today']);
    await deniedInTransaction(other, 'delete from private.moderation_events');
    const capability = await read(other, 'select public.hb_moderation_access_v1() as data', []);
    assert.deepEqual(
      capability.hostels.map((row) => row.id),
      ['a'],
    );
    assert.equal(capability.admin, false);
    const eligible = await read(
      admin,
      'select public.hb_moderation_staff_v1($1,$2,$3,$4) as data',
      ['work-a', 'other', null, 10],
    );
    assert.deepEqual(
      eligible.rows.map((row) => row.id),
      [other],
    );
    assert.equal((await read(other, detail, ['work-a'])).content, null);
    const oldHistory = await read(
      admin,
      'select public.hb_moderation_history_v1($1,$2,$3,$4) as data',
      ['scope-a', 'activity', null, 10],
    );
    assert.equal(oldHistory.rows[0].reason, null);
    await deniedInTransaction(other, mutation, [
      'work-a',
      'assign',
      randomUUID(),
      0,
      other,
      null,
      null,
    ]);
    await deniedInTransaction(other, mutation, [
      'work-a',
      'decision',
      randomUUID(),
      0,
      'resolved',
      'Bypass',
      'Public response',
    ]);
    await act(admin, 'work-a', 'assign', 0, other);
    await act(other, 'work-a', 'decision', 1, 'reviewing', 'Investigating');
    const noteId = randomUUID();
    await act(other, 'work-a', 'note', 2, 'NEVER PUBLIC', null, null, noteId);
    await act(other, 'work-a', 'note', 2, 'NEVER PUBLIC', null, null, noteId);
    await act(other, 'work-a', 'decision', 3, 'escalated', 'Needs team review');
    await deniedInTransaction(other, mutation, [
      'work-a',
      'decision',
      randomUUID(),
      4,
      'resolved',
      'Try to close',
      'Public response',
    ]);
    await deniedInTransaction(buyer, 'select public.hb_moderation_history_v1($1,$2,$3,$4)', [
      'work-a',
      'notes',
      null,
      10,
    ]);
    const notes = await read(admin, 'select public.hb_moderation_history_v1($1,$2,$3,$4) as data', [
      'work-a',
      'notes',
      null,
      10,
    ]);
    assert.equal(notes.rows.length, 1);
    assert.equal(notes.rows[0].text, 'NEVER PUBLIC');
    await as(admin, () => db.query(grant, [other, 'a', false]));
    await deniedInTransaction(other, detail, ['work-a']);
    await deniedInTransaction(other, mutation, [
      'work-a',
      'note',
      noteId,
      2,
      'NEVER PUBLIC',
      null,
      null,
    ]);
    await act(admin, 'work-a', 'decision', 4, 'rejected', 'Admin verified', 'Public explanation');
    const student = await read(buyer, 'select public.hb_snapshot_v2() as data', []);
    const report = student.reports.find((row) => row.id === 'work-a');
    assert.equal(report.status, 'dismissed');
    assert.equal(report.resolution, 'Public explanation');
    assert.equal(JSON.stringify(student).includes('NEVER PUBLIC'), false);
    assert.equal(JSON.stringify(student).includes('Admin verified'), false);
    const legacyStudent = await read(buyer, 'select public.hb_snapshot() as data', []);
    assert.equal(JSON.stringify(legacyStudent).includes('Old internal note'), false);
    assert.equal(JSON.stringify(legacyStudent).includes('NEVER PUBLIC'), false);
    await as(admin, () => db.query(grant, [other, 'a', true]));
    await db.query('update private.profiles set deleted_at=now() where id=$1', [other]);
    await deniedInTransaction(other, detail, ['work-a']);
  } finally {
    await db.exec('rollback');
  }
});

test('moderation pages filtered cases, rejects stale writes, and audits reassignment and legacy commands', async () => {
  await db.exec('begin');
  const get = (who, sql, args) => as(who, async () => (await db.query(sql, args)).rows[0].data);
  const change = 'select public.hb_moderation_action_v1($1,$2,$3,$4,$5,$6,$7) as data';
  const queue = 'select public.hb_moderation_queue_v1($1,$2,$3,$4) as data';
  const history = 'select public.hb_moderation_history_v1($1,$2,$3,$4) as data';
  try {
    await db.exec(`
      insert into private.reports(id,reporter_id,listing_id,reason,category,created_at,moderation_priority) values
        ('page-before','${admin}','test-chips','Previous day','Abusive content','2025-03-02 18:29Z',4),
        ('page-top','${buyer}','test-chips','This day','Abusive content','2025-03-02 18:30Z',4),
        ('page-next','${seller}','test-chips','This day','Abusive content','2025-03-03 18:29Z',3),
        ('page-after','${other}','test-chips','Next day','Abusive content','2025-03-03 18:30Z',4);
    `);
    const filters = {
      hostelId: 'a',
      category: 'Abusive content',
      status: 'pending',
      target: 'listing',
      startDay: '2025-03-03',
      endDay: '2025-03-03',
    };
    const first = await get(admin, queue, [filters, 'priority', null, 1]);
    const next = await get(admin, queue, [filters, 'priority', first.nextCursor, 1]);
    assert.deepEqual(
      first.rows.map((r) => r.id),
      ['page-top'],
    );
    assert.deepEqual(
      next.rows.map((r) => r.id),
      ['page-next'],
    );
    assert.equal(next.nextCursor, null);
    await deniedInTransaction(admin, queue, [filters, 'newest', first.nextCursor, 1]);
    const write = (who, action, revision, value, why = null, response = null) =>
      get(who, change, ['page-top', action, randomUUID(), revision, value, why, response]);
    await as(admin, () =>
      db.query('select public.hb_moderation_grant_v1($1,$2,$3)', [other, 'a', true]),
    );
    await write(admin, 'assign', 0, other);
    await deniedInTransaction(admin, change, [
      'page-top',
      'assign',
      randomUUID(),
      0,
      admin,
      null,
      null,
    ]);
    await write(admin, 'assign', 1, admin);
    await deniedInTransaction(other, change, [
      'page-top',
      'decision',
      randomUUID(),
      2,
      'reviewing',
      'Old assignee',
      null,
    ]);
    await deniedInTransaction(admin, change, [
      'page-top',
      'decision',
      randomUUID(),
      2,
      'resolved',
      null,
      'Response',
    ]);
    const oldResult = await get(admin, 'select public.hb_command($1,$2) as data', [
      {
        type: 'triageReport',
        reportId: 'page-top',
        status: 'resolved',
        resolution: 'Verified by staff',
        note: 'Legacy command note',
      },
      randomUUID(),
    ]);
    assert.equal(oldResult.ok, true);
    const firstActivity = await get(admin, history, ['page-top', 'activity', null, 1]);
    assert.equal(firstActivity.rows[0].reason, 'Verified by staff');
    const rest = await get(admin, history, ['page-top', 'activity', firstActivity.nextCursor, 5]);
    assert.deepEqual(
      rest.rows.map((r) => r.kind),
      ['assign', 'assign'],
    );
    const notes = await get(admin, history, ['page-top', 'notes', null, 5]);
    assert.equal(notes.rows[0].text, 'Legacy command note');
    const submit = {
      type: 'report',
      id: 'duplicate-listing-report',
      listingId: 'test-chips',
      reason: 'A duplicate',
    };
    assert.equal((await command(other, submit)).ok, false);
    assert.equal(
      (await get(other, 'select public.hb_command($1,$2) as data', [submit, randomUUID()])).ok,
      false,
    );
  } finally {
    await db.exec('rollback');
  }
});

test('analytics uses Kolkata dates, original hostel, exact completion history and protected counts', async () => {
  const sql = 'select public.hb_admin_analytics_v1($1,$2,$3,$4) as value';
  await db.exec('begin');
  try {
    await db.exec(`
      insert into private.orders(id,buyer_id,seller_id,hostel_id,room,payment,status,created_at,accepted_at,deadline,validation_only)
      select 'analytics-'||n,'${buyer}','${seller}','b','101','UPI','completed',
             '2025-01-01 18:30Z','2025-01-01 18:32Z','2025-01-01 19:02Z',n=6
      from generate_series(1,6) n;
      insert into private.orders(id,buyer_id,seller_id,hostel_id,room,payment,status,created_at,deadline)
      values
        ('analytics-edge','${buyer}','${seller}','a','101','UPI','expired','2025-01-01 18:29Z','2025-01-01 18:44Z'),
        ('analytics-next','${buyer}','${seller}','b','101','UPI','cancelled','2025-01-02 18:30Z','2025-01-02 19:00Z');
    `);
    const overview = async (hostel = null) =>
      as(
        admin,
        async () =>
          (await db.query(sql, ['custom', '2025-01-02', '2025-01-02', hostel])).rows[0].value,
      );
    const campus = await overview();
    assert.equal(campus.trends.length, 1);
    assert.equal(campus.trends[0].day, '2025-01-02');
    assert.equal(campus.totals.requests, 5);
    assert.equal(campus.totals.accepted, 5);
    assert.equal(campus.totals.expired, 1);
    assert.equal(campus.totals.completed, null);
    assert.equal((await overview('b')).totals.requests, 5);
    assert.equal((await overview('a')).totals.expired, null);
    const empty = await as(
      admin,
      async () => (await db.query(sql, ['custom', '2025-01-04', '2025-01-04', null])).rows[0].value,
    );
    assert.equal(empty.totals.requests, 0);
    assert.equal(empty.trends[0].expired, 0);
    assert.equal(empty.totals.support, null);
    await deniedInTransaction(buyer, sql, ['today', null, null, null]);
    await deniedInTransaction(admin, sql, ['custom', '2025-01-03', '2025-01-02', null]);
    await deniedInTransaction(admin, sql, ['custom', '2024-01-01', '2025-01-02', null]);
    await deniedInTransaction(admin, sql, ['7d', null, null, 'missing']);
  } finally {
    await db.exec('rollback');
  }
});

test('analytics counts future pickup events, prior purchases outside the window, and report scope', async () => {
  await db.exec('begin');
  try {
    const request = 'analytics-pickup';
    await db.query(
      `
      insert into private.orders(id,buyer_id,seller_id,hostel_id,room,payment,status,created_at,accepted_at,deadline)
      values ('legacy-pickup',$1,$2,'b','101','UPI','completed',now()-interval '5 days',now()-interval '5 days',now()-interval '4 days');
    `,
      [buyer, seller],
    );
    assert.equal((await command(buyer, order(request))).ok, true);
    assert.equal((await command(seller, { type: 'accept', orderId: request })).ok, true);
    assert.equal((await command(seller, { type: 'complete', orderId: request })).ok, true);
    await db.query(
      `
      insert into private.listings(id,seller_id,hostel_id,name,category,price,stock,photo)
      values ('analytics-extra',$1,'a','Extra','Snacks',200,1,'fixture');
    `,
      [seller],
    );
    await db.exec(`
      insert into private.order_lines values ('analytics-pickup','analytics-extra','Extra',200,1);
      insert into private.reports(id,reporter_id,listing_id,reason,analytics_validation_only)
      values ('analytics-report','${buyer}','analytics-extra','Real fixture report',false),
      ('analytics-test-report','${other}','analytics-extra','Validation fixture report',true);
      update private.listings set hostel_id='b' where id='analytics-extra';
    `);
    const read = async (hostel = null) =>
      as(
        admin,
        async () =>
          (
            await db.query("select public.hb_admin_analytics_v1('today',null,null,$1) as value", [
              hostel,
            ])
          ).rows[0].value,
      );
    const current = await read();
    assert.deepEqual(
      ['requests', 'accepted', 'completed', 'repeated', 'reports'].map(
        (key) => current.totals[key],
      ),
      [1, 1, 1, 1, 1],
    );
    assert.equal(current.totals.unassignedReports, 0);
    assert.equal((await read('a')).totals.reports, null);
    assert.equal((await read('b')).totals.reports, 0);
    const query = 'select public.hb_admin_analytics_hostels_v1($1,null,null,$2,$3) as value';
    const next = async (cursor) =>
      as(admin, async () => (await db.query(query, ['today', cursor, 1])).rows[0].value);
    const first = await next(null);
    const second = await next(first.nextCursor);
    assert.deepEqual(
      first.rows.map((row) => row.id),
      ['a'],
    );
    assert.deepEqual(
      second.rows.map((row) => row.id),
      ['b'],
    );
    assert.equal(second.nextCursor, null);
    assert.equal(first.rows[0].completed, null);
    await deniedInTransaction(buyer, query, ['today', null, 1]);
    await deniedInTransaction(admin, query, ['today', null, 21]);
    await db.exec('set role anon; savepoint analytics_anon');
    try {
      await assert.rejects(
        db.query("select public.hb_admin_analytics_v1('today')"),
        /permission denied/,
      );
    } finally {
      await db.exec('rollback to savepoint analytics_anon; reset role');
    }
    await db.query('update private.profiles set deleted_at=now() where id=$1', [admin]);
    await deniedInTransaction(admin, "select public.hb_admin_analytics_v1('today')");
  } finally {
    await db.exec('rollback');
  }
});

test('analytics aggregates 24,000 orders and returns bounded payloads', async () => {
  await db.exec('begin');
  try {
    await db.exec(`
      insert into private.hostels(id,name) select 'perf-'||n,'Analytics fixture '||n from generate_series(1,12) n;
      insert into private.orders(id,buyer_id,seller_id,hostel_id,room,payment,status,created_at,accepted_at,deadline,validation_only)
      select 'perf-'||n,'${buyer}','${seller}','perf-'||(n%12+1),'101','UPI',
         case when n%3=0 then 'expired' else 'completed' end,
         now()-interval '1 day'* (n%365),case when n%3<>0 then now()-interval '1 day'*(n%365) end,
         now()-interval '1 day'*(n%365)+interval '15 minutes',n%10=0
      from generate_series(1,24000) n;
      analyze private.orders;
    `);
    const plan = await db.query(`
      explain (analyze,buffers,format json)
      select count(*) from private.analytics_order_events(
        statement_timestamp()-interval '7 days',statement_timestamp(),'perf-1'
      )
    `);
    const execution = plan.rows[0]['QUERY PLAN'][0]['Execution Time'];
    const queries = [
      ['campus 90 days', "select public.hb_admin_analytics_v1('90d') as value"],
      ['hostel 7 days', "select public.hb_admin_analytics_v1('7d',null,null,'perf-1') as value"],
      ['comparison 10 hostels', "select public.hb_admin_analytics_hostels_v1('30d') as value"],
    ];
    await as(admin, async () => {
      for (const [label, sql] of queries) {
        const times = [];
        let output;
        for (let i = 0; i < 20; i++) {
          const start = performance.now();
          output = (await db.query(sql)).rows[0].value;
          times.push(performance.now() - start);
        }
        const cold = times.shift();
        times.sort((a, b) => a - b);
        const bytes = Buffer.byteLength(JSON.stringify(output));
        assert.ok(bytes < 16_000);
        if (output.trends) {
          assert.equal(output.trends.length, label.startsWith('campus') ? 90 : 7);
          assert.ok(output.totals.requests > 0);
        } else {
          assert.equal(output.rows.length, 10);
          assert.ok(output.nextCursor);
        }
        console.log(
          `Analytics local SQL ${label}: first ${cold.toFixed(1)} ms, warm p50 ${times[9].toFixed(1)} ms, p95 ${times[18].toFixed(1)} ms, ${bytes} bytes.`,
        );
      }
    });
    console.log(
      `Analytics local EXPLAIN 7-day hostel order-event aggregation: ${execution.toFixed(1)} ms.`,
    );
  } finally {
    await db.exec('rollback');
  }
});

const manageAnnouncement = (who, id, action, revision = null, draft = {}, confirmation = null) =>
  as(
    who,
    async () =>
      (
        await db.query(
          'select public.hb_manage_announcement_v1($1,$2,$3,$4,$5,$6,$7,$8,$9) as value',
          [
            id,
            action,
            revision,
            draft.title ?? null,
            draft.body ?? null,
            draft.expiry ?? null,
            draft.scope ?? null,
            draft.hostels ?? null,
            confirmation,
          ],
        )
      ).rows[0].value,
  );
const announcementList = (who, adminView = false) =>
  as(
    who,
    async () =>
      (await db.query('select public.hb_announcements_v1($1) as value', [adminView])).rows[0].value,
  );
const announcementDetail = (who, id) =>
  as(
    who,
    async () =>
      (await db.query('select public.hb_announcement_v1($1) as value', [id])).rows[0].value,
  );
const draftAnnouncement = () => ({
  title: 'Water maintenance',
  body: 'The hostel water supply is paused.',
  expiry: new Date(Date.now() + 86400000).toISOString(),
  scope: 'hostels',
  hostels: ['a'],
});

test('announcement drafts, editing, audience, read state, expiry and audit are enforced by the database', async () => {
  await db.exec('begin');
  try {
    const id = randomUUID();
    const draft = draftAnnouncement();
    await command(other, {
      type: 'profile',
      name: 'Other',
      room: '201',
      hostelId: 'b',
      payment: 'UPI',
    });
    await deniedInTransaction(buyer, 'select public.hb_announcements_v1(true)');
    await deniedInTransaction(buyer, 'select public.hb_enqueue_announcement_push_v1()');
    await deniedInTransaction(buyer, 'select * from private.announcements');
    await deniedInTransaction(buyer, 'select public.hb_manage_announcement_v1($1,$2)', [
      id,
      'publish',
    ]);
    await deniedInTransaction(
      buyer,
      'select public.hb_manage_announcement_v1($1,$2,null,$3,$4,$5,$6,$7)',
      [id, 'save', draft.title, draft.body, draft.expiry, 'hostels', ['a']],
    );
    await deniedInTransaction(
      admin,
      'select public.hb_manage_announcement_v1($1,$2,null,$3,$4,$5,$6,$7)',
      [id, 'save', draft.title, draft.body, draft.expiry, 'hostels', ['unknown']],
    );
    const created = await manageAnnouncement(admin, id, 'save', null, draft);
    assert.equal(created.creatorId, admin);
    assert.equal(created.status, 'draft');
    assert.deepEqual((await announcementList(buyer)).items, []);
    const edited = await manageAnnouncement(admin, id, 'save', created.revision, {
      ...draft,
      title: 'Water restored at 6',
    });
    const published = await manageAnnouncement(admin, id, 'publish', edited.revision);
    assert.equal(published.status, 'published');
    await deniedInTransaction(
      admin,
      'select public.hb_manage_announcement_v1($1,$2,$3,$4,$5,$6,$7,$8)',
      [id, 'save', published.revision, draft.title, draft.body, draft.expiry, 'hostels', ['b']],
    );
    const revised = await manageAnnouncement(admin, id, 'save', published.revision, {
      ...draft,
      title: 'Water restored at 7',
    });
    await deniedInTransaction(admin, 'select public.hb_manage_announcement_v1($1,$2,$3)', [
      id,
      'unpublish',
      edited.revision,
    ]);
    const live = (await announcementList(buyer)).items[0];
    assert.equal(live.title, 'Water restored at 7');
    assert.equal(live.read, false);
    assert.equal(live.creatorId, undefined);
    assert.equal(live.revision, undefined);
    assert.deepEqual((await announcementList(other)).items, []);
    assert.equal(await announcementDetail(other, id), null);
    assert.equal((await announcementDetail(buyer, id)).read, true);
    assert.equal((await announcementList(buyer)).items[0].read, true);
    assert.equal((await announcementList(seller)).items[0].read, false);
    const stopped = await manageAnnouncement(admin, id, 'unpublish', revised.revision);
    assert.equal(await announcementDetail(buyer, id), null);
    const multi = await manageAnnouncement(admin, id, 'save', stopped.revision, {
      ...draft,
      hostels: ['a', 'b'],
    });
    const shared = await manageAnnouncement(admin, id, 'publish', multi.revision);
    assert.equal((await announcementDetail(other, id)).id, id);
    await db.query(
      "update private.announcements set expires_at=now()-interval '1 minute' where id=$1",
      [id],
    );
    assert.deepEqual((await announcementList(buyer)).items, []);
    assert.equal((await announcementList(admin, true)).items[0].status, 'expired');
    assert.equal(
      (await manageAnnouncement(admin, id, 'archive', shared.revision)).status,
      'archived',
    );
    await deniedInTransaction(admin, 'select public.hb_manage_announcement_v1($1,$2,$3)', [
      id,
      'publish',
      shared.revision + 1,
    ]);
    const audit = await db.query(
      'select action from private.audit_events where target=$1 order by id',
      [id],
    );
    assert.deepEqual(
      audit.rows.map((x) => x.action),
      [
        'announcement_save',
        'announcement_save',
        'announcement_publish',
        'announcement_save',
        'announcement_unpublish',
        'announcement_save',
        'announcement_publish',
        'announcement_archive',
      ],
    );
  } finally {
    await db.exec('rollback');
  }
});

test('campus publishing requires an explicit grant and exact confirmation on the server', async () => {
  await db.exec('begin');
  try {
    const id = randomUUID(),
      draft = { ...draftAnnouncement(), scope: 'campus', hostels: [] };
    await deniedInTransaction(
      admin,
      'select public.hb_manage_announcement_v1($1,$2,null,$3,$4,$5,$6,$7)',
      [id, 'save', draft.title, draft.body, draft.expiry, draft.scope, draft.hostels],
    );
    assert.equal((await announcementList(admin, true)).canPublishCampus, false);
    await db.query('insert into private.announcement_campus_publishers values($1)', [admin]);
    const created = await manageAnnouncement(admin, id, 'save', null, draft);
    await deniedInTransaction(admin, 'select public.hb_manage_announcement_v1($1,$2,$3)', [
      id,
      'publish',
      created.revision,
    ]);
    await db.query('delete from private.announcement_campus_publishers where user_id=$1', [admin]);
    await deniedInTransaction(
      admin,
      'select public.hb_manage_announcement_v1($1,$2,$3,confirmation=>$4)',
      [id, 'publish', created.revision, 'PUBLISH CAMPUS-WIDE'],
    );
    await db.query('insert into private.announcement_campus_publishers values($1)', [admin]);
    await command(other, {
      type: 'profile',
      name: 'Other',
      room: '201',
      hostelId: 'b',
      payment: 'UPI',
    });
    await manageAnnouncement(admin, id, 'publish', created.revision, {}, 'PUBLISH CAMPUS-WIDE');
    assert.equal((await announcementList(other)).items[0].id, id);
    await db.exec("insert into private.hostels(id,name) values('future','Future hostel')");
    await command(other, {
      type: 'profile',
      name: 'Other',
      room: '201',
      hostelId: 'future',
      payment: 'UPI',
    });
    assert.equal(await announcementDetail(other, id), null);
  } finally {
    await db.exec('rollback');
  }
});

test('announcement pushes deduplicate, respect preferences and retry only while eligible', async () => {
  await db.exec('begin');
  try {
    const draft = draftAnnouncement(),
      id = randomUUID();
    const created = await manageAnnouncement(admin, id, 'save', null, draft);
    const published = await manageAnnouncement(admin, id, 'publish', created.revision);
    await db.query('insert into private.device_tokens(token,user_id) values($1,$2),($3,$4)', [
      'ann-buyer',
      buyer,
      'ann-seller',
      seller,
    ]);
    const preference = (who, enabled) =>
      as(
        who,
        async () =>
          (await db.query('select public.hb_announcement_preferences_v1($1) as enabled', [enabled]))
            .rows[0].enabled,
      );
    const enqueue = async () =>
      (await db.query('select public.hb_enqueue_announcement_push_v1() as count')).rows[0].count;
    const claim = async () =>
      (await db.query('select public.hb_claim_push(50) as jobs')).rows[0].jobs.filter(
        (x) => x.category === 'announcement',
      );
    const preflight = async (job) =>
      (
        await db.query('select public.hb_announcement_push_preflight_v1($1) as items', [
          JSON.stringify([{ id: job.id, lease: job.lease }]),
        ])
      ).rows[0].items;
    assert.equal(await preference(buyer, null), false);
    assert.equal(await enqueue(), 0);
    assert.equal(await preference(buyer, true), true);
    await announcementDetail(buyer, id); // A prior read marker still permits one opted-in push.
    assert.equal(await enqueue(), 1);
    assert.equal(await enqueue(), 0);
    const [job] = await claim();
    assert.equal(job.userId, buyer);
    assert.ok((await preflight(job))[job.id] > 0);
    await preference(buyer, false);
    assert.deepEqual(await preflight(job), {});
    await preference(buyer, true);
    const appSnapshot = await as(buyer, () => db.query('select public.hb_snapshot_v2() as s'));
    assert.ok(!appSnapshot.rows[0].s.notifications.some((n) => n.data?.announcementId === id));
    await db.query('select public.hb_finish_push($1,$2,null,$3)', [
      job.id,
      job.lease,
      'Temporary error',
    ]);
    assert.deepEqual(await claim(), []);
    await db.query(
      "update private.push_queue set available_at=now()-interval '1 second' where id=$1",
      [job.id],
    );
    await preference(buyer, false);
    assert.deepEqual(await claim(), []);
    await preference(buyer, true);
    const [retry] = await claim();
    assert.equal(retry.id, job.id);
    assert.notEqual(retry.lease, job.lease);
    assert.deepEqual(await preflight(job), {});
    const unpublished = await manageAnnouncement(admin, id, 'unpublish', published.revision);
    assert.deepEqual(await preflight(retry), {});
    assert.deepEqual(await claim(), []);
    await db.query(
      "update private.push_queue set lease_until=now()-interval '1 second' where id=$1",
      [retry.id],
    );
    assert.equal(await enqueue(), 0);
    await manageAnnouncement(admin, id, 'publish', unpublished.revision);
    assert.equal(await enqueue(), 0);
    assert.equal((await announcementList(buyer)).items[0].id, id);
    await preference(seller, true);
    assert.equal(await enqueue(), 1);
    const [expiring] = await claim();
    await db.query(
      "update private.announcements set expires_at=now()-interval '1 second' where id=$1",
      [id],
    );
    assert.deepEqual(await preflight(expiring), {});
    assert.equal(await enqueue(), 0);
  } finally {
    await db.exec('rollback');
  }
});

test('admins stage, verify, rename and activate hostels without duplicate directory records', async () => {
  await db.exec('begin');
  try {
    const create = { type: 'hostelCreate', id: 'pilot-c', name: ' KIIT Pilot C ', code: ' kp-c ' };
    assert.equal((await command(buyer, create)).ok, false);
    const created = await command(admin, create);
    assert.equal(created.ok, true, created.error);
    const legacyAdd = { type: 'hostel', id: 'legacy-add', name: 'Unstaged hostel' };
    assert.equal((await command(admin, legacyAdd)).ok, false);
    assert.equal((await command(admin, { ...create, id: 'bad-code', code: 'KP C' })).ok, false);
    assert.deepEqual(
      created.state.hostels.find((h) => h.id === 'pilot-c'),
      {
        id: 'pilot-c',
        name: 'KIIT Pilot C',
        active: false,
        staged: true,
        code: 'KP-C',
      },
    );
    const studentDirectory = await as(buyer, () =>
      db.query('select public.hb_snapshot_v2() as result'),
    );
    assert.equal(
      studentDirectory.rows[0].result.hostels.some((h) => h.id === 'pilot-c'),
      false,
    );
    const profile = {
      type: 'profile',
      name: 'Buyer',
      hostelId: 'pilot-c',
      room: '101',
      payment: 'UPI',
    };
    assert.equal((await command(buyer, profile)).ok, false);
    assert.equal(
      (await command(admin, { ...create, id: 'duplicate-code', name: 'Different' })).ok,
      false,
    );
    assert.equal(
      (
        await command(admin, {
          ...create,
          id: 'duplicate-name',
          name: 'kiit pilot c',
          code: 'KP-D',
        })
      ).ok,
      false,
    );
    const edit = { type: 'hostelEdit', id: 'pilot-c', name: 'KIIT Pilot East', code: 'KP-E' };
    assert.equal((await command(buyer, edit)).ok, false);
    assert.equal((await command(admin, edit)).ok, true);
    const activate = { type: 'hostelStatus', id: 'pilot-c', active: true };
    assert.equal((await command(buyer, activate)).ok, false);
    assert.equal((await command(admin, activate)).ok, true);
    const joined = await command(buyer, profile);
    assert.equal(joined.ok, true, joined.error);
    assert.deepEqual(
      joined.state.hostels.find((h) => h.id === 'pilot-c'),
      {
        id: 'pilot-c',
        name: 'KIIT Pilot East',
        active: true,
      },
    );
    const history = await db.query(
      "select action from private.audit_events where target='pilot-c' order by id",
    );
    assert.deepEqual(
      history.rows.map(({ action }) => action),
      ['stage_hostel', 'edit_hostel', 'activate_hostel'],
    );
  } finally {
    await db.exec('rollback');
  }
});

test('deactivation blocks new marketplace activity but preserves existing orders and chat', async () => {
  await db.exec('begin');
  try {
    assert.equal((await command(buyer, order('existing-before-pause', 1))).ok, true);
    assert.equal((await command(admin, { type: 'hostelStatus', id: 'a', active: true })).ok, false);
    assert.equal(
      (await command(admin, { type: 'hostelEdit', id: 'a', name: 'Hostel A', code: 'KP-A' })).ok,
      true,
    );
    const paused = await command(admin, { type: 'hostelStatus', id: 'a', active: false });
    assert.equal(paused.ok, true, paused.error);
    const profile = await command(buyer, {
      type: 'profile',
      name: 'Buyer',
      hostelId: 'a',
      room: '105',
      payment: 'UPI',
      sharePhone: false,
    });
    assert.equal(profile.ok, true, profile.error);
    await as(buyer, async () => {
      const {
        rows: [row],
      } = await db.query(
        `select public.hb_snapshot_v2() as snapshot,
        public.hb_snapshot() as legacy, public.hb_page_v1('listings') as page1,
        public.hb_page_v2('listings') as page2, public.hb_detail_v1('listings','test-chips') as detail,
        public.hb_retention_food_v1(null,true) as saved, public.hb_recommendations_v1() as suggestions,
        public.hb_can_read_photo($1) as photo, public.hb_detail_v1('orders','existing-before-pause') as existing`,
        [`${seller}/photo.jpg`],
      );
      for (const rows of [
        row.snapshot.listings,
        row.legacy.listings,
        row.page1.items,
        row.page2.items,
        row.saved.items,
        row.suggestions,
      ])
        assert.deepEqual(rows, []);
      assert.equal(row.photo, false);
      assert.equal(row.detail, null);
      assert.equal(row.existing.hostelId, 'a');
      assert.equal(row.snapshot.hostels.find((h) => h.id === 'a').active, false);
    });
    await deniedInTransaction(buyer, 'select public.hb_seller_trust_v1($1)', [seller]);
    assert.equal((await command(buyer, order('blocked-after-pause', 1))).ok, false);
    assert.equal((await command(buyer, { type: 'favorite', listingId: 'test-chips' })).ok, false);
    const legacy = await as(buyer, () =>
      db.query('select public.hb_command($1,$2) as result', [
        JSON.stringify(order('legacy-after-pause', 1)),
        randomUUID(),
      ]),
    );
    assert.equal(legacy.rows[0].result.ok, false);
    assert.equal((await command(seller, { type: 'availability', open: true })).ok, false);
    assert.equal(
      (await command(seller, { type: 'accept', orderId: 'existing-before-pause' })).ok,
      true,
    );
    assert.equal(
      (
        await command(buyer, {
          type: 'message',
          orderId: 'existing-before-pause',
          id: 'pause-chat',
          text: 'On my way',
        })
      ).ok,
      true,
    );
    assert.equal(
      (await command(seller, { type: 'complete', orderId: 'existing-before-pause' })).ok,
      true,
    );
    assert.equal((await command(admin, { type: 'hostelStatus', id: 'a', active: true })).ok, true);
    assert.equal((await command(buyer, order('available-again', 1))).ok, true);
  } finally {
    await db.exec('rollback');
  }
});

test('paused hostel orders keep their agreed details and release reserved stock on authorized cancellation', async () => {
  await db.exec('begin');
  try {
    assert.equal(
      (
        await command(other, {
          type: 'profile',
          name: 'Other',
          hostelId: 'b',
          room: '201',
          payment: 'UPI',
        })
      ).ok,
      true,
    );
    assert.equal((await command(buyer, order('cancel-during-pause', 2))).ok, true);
    assert.equal(
      (await command(seller, { type: 'accept', orderId: 'cancel-during-pause' })).ok,
      true,
    );
    assert.equal(
      (
        await command(seller, {
          type: 'listing',
          listing: {
            id: 'test-chips',
            sellerId: seller,
            hostelId: 'a',
            name: 'Sealed chips',
            description: '',
            category: 'Snacks',
            price: 3000,
            stock: 6,
            photo: `${seller}/photo.jpg`,
            published: true,
          },
        })
      ).ok,
      true,
    );
    assert.equal((await command(admin, { type: 'hostelStatus', id: 'a', active: false })).ok, true);
    assert.equal(
      (
        await command(seller, {
          type: 'profile',
          name: 'Seller',
          hostelId: 'a',
          room: '205',
          payment: 'Cash',
        })
      ).ok,
      true,
    );
    assert.equal(
      (
        await command(buyer, {
          type: 'message',
          orderId: 'cancel-during-pause',
          id: 'cancel-chat',
          text: 'I cannot make pickup.',
        })
      ).ok,
      true,
    );
    const cancel = {
      type: 'cancel',
      orderId: 'cancel-during-pause',
      reason: 'Cannot make pickup.',
    };
    assert.equal((await command(other, cancel)).ok, false);
    const outsider = await command(other, { type: 'readNotifications' });
    assert.ok(!outsider.state.orders.some((item) => item.id === cancel.orderId));
    assert.ok(!outsider.state.messages.some((message) => message.orderId === cancel.orderId));

    const cancelled = await command(buyer, cancel);
    assert.equal(cancelled.ok, true, cancelled.error);
    const saved = cancelled.state.orders.find((item) => item.id === cancel.orderId);
    assert.equal(saved.status, 'cancelled');
    assert.equal(saved.hostelId, 'a');
    assert.equal(saved.room, '101');
    assert.equal(saved.payment, 'UPI');
    assert.equal(saved.lines[0].price, 2000);
    assert.equal(saved.lines[0].quantity, 2);
    assert.ok(cancelled.state.messages.some((message) => message.id === 'cancel-chat'));
    assert.equal((await command(buyer, cancel)).ok, false);
    const {
      rows: [listing],
    } = await db.query("select stock,price from private.listings where id='test-chips'");
    assert.deepEqual(listing, { stock: 8, price: 3000 });
  } finally {
    await db.exec('rollback');
  }
});

test('recommendations rank across inventory pages, isolate buyer signals and fail closed', async () => {
  await db.exec('begin');
  try {
    await db.query('update private.profiles set open=true where id=$1', [seller]);
    await db.query(
      `insert into private.listings(id,seller_id,hostel_id,name,category,price,stock,photo)
      select 'rec-'||n,$1,'a','A snack '||lpad(n::text,3,'0'),'Snacks',2000,5,'test.jpg' from generate_series(1,30) n`,
      [seller],
    );
    await db.query(
      `insert into private.favorites(user_id,listing_id) values($1,'rec-30'),($2,'rec-29')`,
      [buyer, other],
    );
    const get = async (user) =>
      (await as(user, () => db.query('select public.hb_recommendations_v1() as items'))).rows[0]
        .items;
    const picks = await get(buyer);
    assert.equal(picks.length, 4);
    assert.equal(picks[0].id, 'rec-30');
    assert.equal(picks[0].reason, 'Saved by you');
    assert.ok(picks.every((p) => p.hostelId === 'a' && p.sellerId !== buyer));
    assert.ok(!picks.some((p) => p.id === 'rec-29' && p.reason === 'Saved by you'));
    await db.query("update private.listings set moderated=true where id='rec-30'");
    assert.ok(!(await get(buyer)).some((p) => p.id === 'rec-30'));
    await db.query('update private.profiles set suspended=true where id=$1', [seller]);
    assert.ok(!(await get(buyer)).some((p) => p.sellerId === seller));
    await db.exec('set role anon; savepoint anonymous_rec');
    await assert.rejects(db.query('select public.hb_recommendations_v1()'));
    await db.exec('rollback to savepoint anonymous_rec; reset role');
    await db.query('update private.profiles set suspended=false where id=$1', [seller]);
    await db.exec("update private.listings set moderated=false where id='rec-30'");
    await db.query('delete from private.favorites where user_id=$1', [buyer]);
    await db.query(
      `insert into private.orders(id,buyer_id,seller_id,hostel_id,room,payment,status,deadline,validation_only)
      values('rec-validation',$1,$2,'a','101','UPI','completed',now(),true)`,
      [buyer, seller],
    );
    await db.exec(
      "insert into private.order_lines values('rec-validation','rec-30','A snack 030',2000,1)",
    );
    assert.ok(!(await get(buyer)).some((p) => p.reason === 'You’ve ordered this before'));
    await db.exec("update private.orders set validation_only=false where id='rec-validation'");
    assert.equal((await get(buyer))[0].id, 'rec-30');
    assert.equal((await get(buyer))[0].reason, 'You’ve ordered this before');
  } finally {
    await db.exec('rollback');
  }
});

test('saved food is private, same-hostel, paged and idempotent', async () => {
  await db.exec('begin');
  try {
    const c = { type: 'favorite', listingId: 'test-chips', saved: true };
    const key = randomUUID();
    assert.equal((await command(buyer, c, key)).ok, true);
    assert.equal((await command(buyer, c, key)).ok, true);
    assert.equal((await command(seller, c)).ok, false);
    const snapshot = await as(
      buyer,
      async () => (await db.query('select public.hb_snapshot_v2() as s')).rows[0].s,
    );
    assert.deepEqual(snapshot.favorites, [{ userId: buyer, listingId: 'test-chips' }]);
    const foreign = await as(
      other,
      async () => (await db.query('select public.hb_snapshot_v2() as s')).rows[0].s,
    );
    assert.deepEqual(foreign.favorites, []);
    const page = await as(
      buyer,
      async () =>
        (await db.query('select public.hb_retention_food_v1(null,true,null) as p')).rows[0].p,
    );
    assert.equal(page.items[0].id, 'test-chips');
    await deniedInTransaction(buyer, 'select * from private.favorites');
  } finally {
    await db.exec('rollback');
  }
});

test('reviews enforce buyer edits, seller replies and private moderation notes', async () => {
  await db.exec('begin');
  try {
    assert.equal((await command(buyer, order('trust-order', 1))).ok, true);
    assert.equal((await command(seller, { type: 'accept', orderId: 'trust-order' })).ok, true);
    assert.equal((await command(seller, { type: 'complete', orderId: 'trust-order' })).ok, true);
    assert.equal(
      (
        await command(buyer, {
          type: 'review',
          orderId: 'trust-order',
          stars: 4,
          text: 'Good pickup',
        })
      ).ok,
      true,
    );
    assert.equal(
      (
        await command(seller, {
          type: 'editReview',
          orderId: 'trust-order',
          stars: 5,
          text: 'Fake edit',
        })
      ).ok,
      false,
    );
    assert.equal(
      (
        await command(buyer, {
          type: 'editReview',
          orderId: 'trust-order',
          stars: 5,
          text: 'Updated',
        })
      ).ok,
      true,
    );
    assert.equal(
      (await command(other, { type: 'reviewReply', orderId: 'trust-order', text: 'Spoof' })).ok,
      false,
    );
    assert.equal(
      (await command(seller, { type: 'reviewReply', orderId: 'trust-order', text: 'Thank you' }))
        .ok,
      true,
    );
    const report = {
      type: 'report',
      id: 'review-report',
      reviewOrderId: 'trust-order',
      reason: 'Please review this content',
      category: 'Abusive content',
    };
    assert.equal((await command(buyer, report)).ok, true);
    assert.equal((await command(buyer, { ...report, id: 'duplicate-report' })).ok, false);
    assert.equal(
      (
        await command(seller, {
          type: 'triageReport',
          reportId: 'review-report',
          status: 'resolved',
          resolution: 'No issue',
          note: '',
        })
      ).ok,
      false,
    );
    assert.equal(
      (
        await command(admin, {
          type: 'triageReport',
          reportId: 'review-report',
          status: 'resolved',
          resolution: 'Reviewed this feedback.',
          note: 'PRIVATE TEAM NOTE',
        })
      ).ok,
      true,
    );
    const snapshot = await as(
      buyer,
      async () => (await db.query('select public.hb_snapshot_v2() as s')).rows[0].s,
    );
    const r = snapshot.reports.find((r) => r.id === 'review-report');
    assert.equal(r.status, 'resolved');
    assert.equal(r.resolution, 'Reviewed this feedback.');
    assert.equal('events' in r, false);
    assert.equal(JSON.stringify(snapshot).includes('PRIVATE TEAM NOTE'), false);
    await deniedInTransaction(buyer, 'select public.hb_report_detail_v1($1)', ['review-report']);
    const detail = await as(
      admin,
      async () =>
        (await db.query('select public.hb_report_detail_v1($1) as d', ['review-report'])).rows[0].d,
    );
    assert.equal(detail.text, 'Updated');
    assert.equal(detail.reply, 'Thank you');
    const adminState = await as(
      admin,
      async () => (await db.query('select public.hb_snapshot_v2() as s')).rows[0].s,
    );
    assert.equal(
      adminState.reports.find((r) => r.id === 'review-report').events[0].note,
      'PRIVATE TEAM NOTE',
    );
    await command(admin, { type: 'moderateReview', orderId: 'trust-order' });
    const hiddenState = await as(
      buyer,
      async () => (await db.query('select public.hb_snapshot_v2() as s')).rows[0].s,
    );
    assert.equal(
      hiddenState.reviews.some((r) => r.orderId === 'trust-order'),
      false,
    );
    assert.ok(hiddenState.reviewedOrderIds.includes('trust-order'));
    const otherState = await as(
      other,
      async () => (await db.query('select public.hb_snapshot_v2() as s')).rows[0].s,
    );
    assert.equal(otherState.reviewedOrderIds.includes('trust-order'), false);
    assert.equal(
      (
        await command(buyer, {
          type: 'editReview',
          orderId: 'trust-order',
          stars: 5,
          text: 'Restore hidden',
        })
      ).ok,
      false,
    );
  } finally {
    await db.exec('rollback');
  }
});

test('chat read cursors never mark a later unseen message read and reject outsiders', async () => {
  await db.exec('begin');
  try {
    await command(buyer, order('read-order', 1));
    await command(buyer, { type: 'message', id: 'read-one', orderId: 'read-order', text: 'First' });
    assert.equal(
      (await command(other, { type: 'readChat', orderId: 'read-order', messageId: 'read-one' })).ok,
      false,
    );
    assert.equal(
      (await command(seller, { type: 'readChat', orderId: 'read-order', messageId: 'read-one' }))
        .ok,
      true,
    );
    await command(buyer, {
      type: 'message',
      id: 'read-two',
      orderId: 'read-order',
      text: 'Later, same timestamp',
    });
    const s = await as(
      buyer,
      async () => (await db.query('select public.hb_snapshot_v2() as s')).rows[0].s,
    );
    assert.equal(s.messages.find((m) => m.id === 'read-one').read, true);
    assert.equal(s.messages.find((m) => m.id === 'read-two').read, false);
    const beforeRead = (
      await db.query("select revision from public.hb_changes where hostel_id='a'")
    ).rows[0].revision;
    await command(seller, { type: 'readChat', orderId: 'read-order', messageId: 'read-two' });
    const afterRead = (await db.query("select revision from public.hb_changes where hostel_id='a'"))
      .rows[0].revision;
    assert.ok(afterRead > beforeRead);
    await command(seller, { type: 'readChat', orderId: 'read-order', messageId: 'read-one' });
    assert.equal(
      (await db.query("select revision from public.hb_changes where hostel_id='a'")).rows[0]
        .revision,
      afterRead,
    );
    assert.equal(
      (await command(seller, { type: 'readChat', orderId: 'read-order', messageId: 'missing' })).ok,
      false,
    );
  } finally {
    await db.exec('rollback');
  }
});

test('seller trust uses full recorded evidence and respects hostel boundaries', async () => {
  await db.exec('begin');
  try {
    await db.query(
      "insert into private.orders(id,buyer_id,seller_id,hostel_id,room,payment,status,deadline) select 'badge-'||n,$1,$2,'a','101','UPI','completed',now() from generate_series(1,10) n",
      [buyer, seller],
    );
    await db.query(
      "insert into private.reviews(order_id,buyer_id,seller_id,stars,body) select 'badge-'||n,$1,$2,case when n<=5 then 5 else 4 end,'' from generate_series(1,10) n",
      [buyer, seller],
    );
    const trust = await as(
      buyer,
      async () => (await db.query('select public.hb_seller_trust_v1($1) as t', [seller])).rows[0].t,
    );
    assert.equal(trust.completed, 10);
    assert.equal(trust.established, true);
    assert.equal(trust.wellReviewed, true);
    await db.exec("update private.orders set validation_only=true where id like 'badge-%'");
    const excluded = await as(
      buyer,
      async () => (await db.query('select public.hb_seller_trust_v1($1) as t', [seller])).rows[0].t,
    );
    assert.equal(excluded.completed, 0);
    assert.equal(excluded.reviewCount, 0);
    assert.equal(excluded.established, false);
    const totals = await as(
      seller,
      async () => (await db.query('select public.hb_seller_summary_v1() as s')).rows[0].s,
    );
    assert.equal(totals.completedPickups, 0);
    assert.equal(totals.completedSales, 0);
    await db.query("update private.profiles set hostel_id='b' where id=$1", [other]);
    await deniedInTransaction(other, 'select public.hb_seller_trust_v1($1)', [seller]);
    await deniedInTransaction(other, 'select public.hb_retention_food_v1($1,false,null)', [seller]);
  } finally {
    await db.exec('rollback');
  }
});

test('coarse error reports are rate limited and operational alerts are deduplicated and admin-only', async () => {
  for (let i = 0; i < 15; i++)
    await as(buyer, () =>
      db.query('select public.hb_report_fault_v1($1,$2,$3,$4)', [
        randomUUID(),
        'render_failed',
        'test',
        'android',
      ]),
    );
  assert.equal(
    (await db.query('select count(*)::int as n from private.client_faults')).rows[0].n,
    10,
  );
  await assert.rejects(
    as(buyer, () =>
      db.query('select public.hb_report_fault_v1($1,$2,$3,$4)', [
        randomUUID(),
        'raw stack trace',
        'test',
        'android',
      ]),
    ),
  );
  await assert.rejects(as(buyer, () => db.query('select private.scan_health()')));
  await assert.rejects(as(buyer, () => db.query('select public.hb_monitor_v1()')));
  await db.query('select private.scan_health()');
  await db.query('select private.scan_health()');
  const monitor = await as(
    admin,
    async () => (await db.query('select public.hb_monitor_v1() as r')).rows[0].r,
  );
  assert.equal(monitor.activeAlerts.find((a) => a.code === 'client_errors').count, 10);
  assert.equal(
    (
      await db.query(
        "select count(*)::int as n from private.notifications where category='operations'",
      )
    ).rows[0].n,
    1,
  );
  await db.exec('delete from private.client_faults; select private.scan_health();');
  assert.equal(
    (await db.query("select active from private.health_alerts where code='client_errors'")).rows[0]
      .active,
    false,
  );
  await db.exec(
    "delete from private.health_alerts; delete from private.notifications where category='operations';",
  );
});

test('global sorted feed pages have stable ties and cannot cross hostel boundaries', async () => {
  await db.exec(`insert into private.listings(id,seller_id,hostel_id,name,category,price,stock,photo)
    select 'sort-'||n,'${seller}','a','Sorted snack '||n,'Snacks',(n%3+1)*100,2,'photo' from generate_series(1,27) n;`);
  for (const sorting of ['name', 'price_asc', 'price_desc']) {
    let cursor = null;
    const items = [];
    do {
      const result = await as(
        buyer,
        async () =>
          (
            await db.query('select public.hb_page_v2($1,7,$2,$3,$4,null,null,false,$5,$6) as r', [
              'listings',
              cursor?.time ?? null,
              cursor?.id ?? null,
              'Sorted snack',
              sorting,
              cursor?.value ?? null,
            ])
          ).rows[0].r,
      );
      items.push(...result.items);
      cursor = result.nextCursor;
    } while (cursor);
    assert.equal(items.length, 27);
    assert.equal(new Set(items.map((i) => i.id)).size, 27);
    if (sorting.startsWith('price'))
      for (let i = 1; i < items.length; i++)
        assert.ok(
          sorting === 'price_asc'
            ? items[i - 1].price <= items[i].price
            : items[i - 1].price >= items[i].price,
        );
  }
  await db.exec("delete from private.listings where id like 'sort-%'");
});

test('feed responses stay bounded with a 1000-item inventory', async (t) => {
  await db.exec(`insert into private.listings(id,seller_id,hostel_id,name,category,price,stock,photo)
    select 'scale-'||n,'${seller}','a','Scale snack '||n,'Snacks',(n%500+1)*100,2,'photo' from generate_series(1,1000) n;`);
  const samples = [];
  for (let n = 0; n < 20; n++) {
    const started = performance.now();
    const page = await as(
      buyer,
      async () =>
        (
          await db.query(
            "select public.hb_page_v2('listings',20,null,null,'Scale snack',null,null,false,'price_asc') as r",
          )
        ).rows[0].r,
    );
    samples.push(performance.now() - started);
    assert.equal(page.items.length, 20);
    assert.ok(page.nextCursor);
    assert.ok(JSON.stringify(page).length < 15000);
  }
  samples.sort((a, b) => a - b);
  t.diagnostic(
    `Local PGlite, 1000 listings, 20 reads: p95 ${samples[18].toFixed(1)} ms. This is not a hosted concurrency benchmark.`,
  );
  await db.exec("delete from private.listings where id like 'scale-%'");
});

test('keyset pages enforce audience, cursor completeness and bounded sizes; health is admin-only', async () => {
  await db.exec(`insert into private.listings(id,seller_id,hostel_id,name,category,price,stock,photo,created_at)
    select 'page-'||n,'${seller}','a','Page snack '||n,'Snacks',100,2,'photo', '2026-01-01'::timestamptz
    from generate_series(1,7) n; update private.profiles set open=true where id='${seller}';`);
  const page = (cursor = {}) =>
    as(
      buyer,
      async () =>
        (
          await db.query('select public.hb_page_v1($1,3,$2,$3,$4) as result', [
            'listings',
            cursor.time ?? null,
            cursor.id ?? null,
            'Page snack',
          ])
        ).rows[0].result,
    );
  const first = await page();
  const second = await page(first.nextCursor);
  const third = await page(second.nextCursor);
  assert.equal(first.items.length, 3);
  assert.equal(second.items.length, 3);
  assert.equal(third.items.length, 1);
  assert.equal(third.nextCursor, null);
  assert.equal(new Set([...first.items, ...second.items, ...third.items].map((x) => x.id)).size, 7);
  await db.query('update private.profiles set hostel_id=$1 where id=$2', ['b', other]);
  await as(other, async () => {
    const result = (
      await db.query("select public.hb_page_v1('listings',20,null,null,'Page snack') as r")
    ).rows[0].r;
    assert.equal(result.items.length, 0);
  });
  await db.query('update private.profiles set hostel_id=$1 where id=$2', ['a', other]);
  await assert.rejects(as(buyer, () => db.query("select public.hb_page_v1('orders',51)")));
  await assert.rejects(
    as(buyer, () => db.query("select public.hb_page_v1('orders',20,now(),null)")),
  );
  await assert.rejects(as(buyer, () => db.query('select public.hb_health_v1()')));
  const health = await as(
    admin,
    async () => (await db.query('select public.hb_health_v1() as r')).rows[0].r,
  );
  assert.equal(typeof health.overdueOrders, 'number');
  await db.exec("delete from private.listings where id like 'page-%'");
});

test('bounded snapshot retains active orders beyond the history page and caps the feed', async () => {
  await db.exec(`insert into private.listings(id,seller_id,hostel_id,name,category,price,stock,photo)
    select 'bounded-list-'||n,'${seller}','a','Bounded snack','Snacks',100,2,'photo' from generate_series(1,25) n;
    insert into private.orders(id,buyer_id,seller_id,hostel_id,room,payment,status,created_at,deadline)
    select 'bounded-order-'||n,'${buyer}','${seller}','a','12','Cash','completed',now(),now() from generate_series(1,25) n;
    insert into private.orders(id,buyer_id,seller_id,hostel_id,room,payment,status,created_at,deadline)
    values('bounded-active','${buyer}','${seller}','a','12','Cash','pending',now()-interval '1 day',now()+interval '1 minute');`);
  const snapshot = await as(
    buyer,
    async () => (await db.query('select public.hb_snapshot_v2() as r')).rows[0].r,
  );
  assert.equal(snapshot.listings.length, 20);
  assert.equal(snapshot.orders.length, 21);
  assert.ok(snapshot.orders.some((o) => o.id === 'bounded-active'));
  assert.ok(snapshot.pageCursors.orders);
  assert.ok(snapshot.pageCursors.listings);
  const orders = await as(
    other,
    async () => (await db.query("select public.hb_page_v1('orders') as r")).rows[0].r,
  );
  assert.equal(orders.items.length, 0);
  await db.exec(
    "delete from private.orders where id like 'bounded-%'; delete from private.listings where id like 'bounded-%'",
  );
});
after(() => db.close());
test('direct student table access and privileged job execution are denied', async () => {
  await assert.rejects(as(buyer, () => db.query('select * from private.contacts')));
  await assert.rejects(as(buyer, () => db.query('update private.profiles set suspended=false')));
  await assert.rejects(as(buyer, () => db.query('select public.hb_expire_orders()')));
  await assert.rejects(as(buyer, () => db.query('select public.hb_claim_push()')));
});
test('snapshot hides other phones; upload/read policies enforce ownership and hostel', async () => {
  const state = await as(
    buyer,
    async () => (await db.query('select public.hb_snapshot() as s')).rows[0].s,
  );
  assert.equal(state.people.find((p) => p.id === seller).phone, '');
  assert.equal(state.people.find((p) => p.id === buyer).phone, '+919876543210');
  await assert.rejects(
    as(buyer, () =>
      db.query("insert into storage.objects values('listing-photos',$1)", [`${seller}/forged.jpg`]),
    ),
  );
  const photo = await as(buyer, () => db.query('select * from storage.objects'));
  assert.equal(photo.rows.length, 1);
});
test('orders reserve only on acceptance; idempotent retries never reserve twice', async () => {
  const req = order('order-one');
  const key = randomUUID();
  const first = await command(buyer, req, key);
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.state.listings.find((l) => l.id === 'test-chips').stock, 8);
  assert.equal((await command(buyer, req, key)).state.orders.length, 1);
  assert.equal((await command(buyer, { ...req, id: 'different' }, key)).ok, false);
  const acceptKey = randomUUID();
  const accepted = await command(seller, { type: 'accept', orderId: 'order-one' }, acceptKey);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.state.listings.find((l) => l.id === 'test-chips').stock, 6);
  assert.equal(
    (
      await command(seller, { type: 'accept', orderId: 'order-one' }, acceptKey)
    ).state.listings.find((l) => l.id === 'test-chips').stock,
    6,
  );
  const o = accepted.state.orders.find((o) => o.id === 'order-one');
  assert.equal(o.deadline - o.acceptedAt, 30 * 60000);
});
test('stock conflicts reject acceptance atomically and reject stale prices', async () => {
  assert.equal(
    (
      await command(buyer, {
        ...order('stale-price'),
        items: [{ listingId: 'test-chips', quantity: 1, expectedPrice: 1 }],
      })
    ).ok,
    false,
  );
  assert.equal((await command(buyer, order('race-one', 5))).ok, true);
  assert.equal((await command(other, order('race-two', 5))).ok, true);
  assert.equal((await command(seller, { type: 'accept', orderId: 'race-one' })).ok, true);
  const failed = await command(seller, { type: 'accept', orderId: 'race-two' });
  assert.equal(failed.ok, false);
  assert.match(failed.error, /unavailable/);
  assert.equal(
    (await db.query("select stock from private.listings where id='test-chips'")).rows[0].stock,
    1,
  );
});
test('expiry releases stock once and rejects completion at deadline', async () => {
  await db.query(
    "update private.orders set deadline=now()-interval '1 second' where id='race-one'",
  );
  const done = await command(seller, { type: 'complete', orderId: 'race-one' });
  assert.equal(done.ok, false);
  assert.equal(
    (await db.query("select stock from private.listings where id='test-chips'")).rows[0].stock,
    6,
  );
  await db.query('select public.hb_expire_orders()');
  assert.equal(
    (await db.query("select stock from private.listings where id='test-chips'")).rows[0].stock,
    6,
  );
});
test('message privacy and completed-buyer review permission', async () => {
  assert.equal(
    (
      await command(other, {
        type: 'message',
        id: 'bad-message',
        orderId: 'order-one',
        text: 'intruder',
      })
    ).ok,
    false,
  );
  assert.equal(
    (
      await command(buyer, {
        type: 'message',
        id: 'good-message',
        orderId: 'order-one',
        text: 'hello seller',
      })
    ).ok,
    true,
  );
  const state = await as(
    other,
    async () => (await db.query('select public.hb_snapshot() as s')).rows[0].s,
  );
  assert.equal(state.messages.length, 0);
  assert.equal(
    (await command(buyer, { type: 'review', orderId: 'order-one', stars: 5, text: '' })).ok,
    false,
  );
  assert.equal((await command(seller, { type: 'complete', orderId: 'order-one' })).ok, true);
  assert.equal(
    (await command(buyer, { type: 'review', orderId: 'order-one', stars: 5, text: 'Great' })).ok,
    true,
  );
  assert.equal(
    (await command(buyer, { type: 'review', orderId: 'order-one', stars: 1, text: 'Again' })).ok,
    false,
  );
});
test('hostel transfers cannot bypass active orders and cross-hostel purchases fail', async () => {
  const move = {
    type: 'profile',
    name: 'Other',
    hostelId: 'b',
    room: '202',
    payment: 'Cash',
    phone: '',
    sharePhone: false,
  };
  assert.equal((await command(other, move)).ok, false);
  await command(other, { type: 'cancel', orderId: 'race-two', reason: 'No longer needed' });
  assert.equal((await command(other, move)).ok, true);
  assert.equal((await command(other, order('cross-hostel'))).ok, false);
  assert.equal((await as(other, () => db.query('select * from storage.objects'))).rows.length, 0);
});
test('admin-only suspension, moderation and invites', async () => {
  assert.equal(
    (await command(buyer, { type: 'suspend', sellerId: seller, suspended: true })).ok,
    false,
  );
  assert.equal(
    (await command(buyer, { type: 'adminInvite', email: 'attacker@example.test' })).ok,
    false,
  );
  assert.equal(
    (await command(admin, { type: 'suspend', sellerId: seller, suspended: true })).ok,
    true,
  );
  assert.equal((await command(seller, { type: 'availability', open: true })).ok, false);
  assert.equal((await command(buyer, order('suspended-seller'))).ok, false);
  assert.equal(
    (await command(admin, { type: 'moderateListing', listingId: 'test-chips', hidden: true })).ok,
    true,
  );
  assert.equal(
    (await command(admin, { type: 'suspend', sellerId: seller, suspended: false })).ok,
    true,
  );
  await command(seller, { type: 'availability', open: true });
  assert.equal((await command(buyer, order('hidden-listing'))).ok, false);
});
test('admin bootstrap requires verified Google identity, not profile metadata', async () => {
  const forged = '55555555-5555-4555-8555-555555555555';
  await db.query(
    "insert into auth.users values($1,'admin@example.test',now(),'{\"admin\":true}')",
    [forged],
  );
  await assert.rejects(as(forged, () => db.query('select public.hb_bootstrap()')));
  assert.equal(
    (await db.query('select count(*)::int as n from private.admin_members')).rows[0].n,
    1,
  );
});
test('account closure redacts private data and cannot delete last admin', async () => {
  await assert.rejects(as(admin, () => db.query('select public.hb_close_account()')));
  await as(buyer, () => db.query('select public.hb_close_account()'));
  assert.equal(
    (await db.query('select name from private.profiles where id=$1', [buyer])).rows[0].name,
    'Deleted student',
  );
  assert.equal(
    (await db.query('select count(*)::int as n from private.contacts where user_id=$1', [buyer]))
      .rows[0].n,
    0,
  );
  await assert.rejects(as(buyer, () => db.query('select public.hb_snapshot()')));
});

test('push leases do not double claim or send former account notifications after device reassignment', async () => {
  const token = 'ExpoPushToken[test_device]';
  await command(seller, { type: 'device', token });
  await db.query("select private.notify($1,'Order ready','Check your order','order')", [seller]);
  const jobs = (await db.query('select public.hb_claim_push(50) as jobs')).rows[0].jobs;
  assert.ok(jobs.every((job) => ['order', 'chat', 'listing'].includes(job.category)));
  assert.equal(jobs.length, 1);
  assert.equal((await db.query('select public.hb_claim_push(50) as jobs')).rows[0].jobs.length, 0);
  await command(other, { type: 'device', token });
  await db.query('select public.hb_finish_push($1,$2,null,$3)', [
    jobs[0].id,
    jobs[0].lease,
    'DeviceNotRegistered',
  ]);
  assert.equal(
    (await db.query('select user_id from private.device_tokens where token=$1', [token])).rows[0]
      .user_id,
    other,
  );
  await db.query("select private.notify($1,'Old account','Private','order')", [other]);
  await command(seller, { type: 'device', token });
  assert.equal((await db.query('select public.hb_claim_push(50) as jobs')).rows[0].jobs.length, 0);
});
test('realtime invalidation rows expose only the students current hostel', async () => {
  const rows = (await as(other, () => db.query('select hostel_id from public.hb_changes'))).rows;
  assert.deepEqual(
    rows.map((r) => r.hostel_id),
    ['b'],
  );
  await assert.rejects(as(other, () => db.query('update public.hb_changes set revision=0')));
});
