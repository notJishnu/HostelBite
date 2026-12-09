import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { sql, commandSql, database } from './orderDeadline.postgres.test.mjs';

async function together(tasks) {
  const outcomes = await Promise.allSettled(tasks);
  const failed = outcomes.find((outcome) => outcome.status === 'rejected');
  if (failed) throw failed.reason;
  return outcomes.map((outcome) => outcome.value);
}
const seconds = Number(process.env.HB_LOAD_SECONDS ?? 180);
assert.ok(Number.isInteger(seconds) && seconds >= 120 && seconds <= 7200, 'Use 120–7200 seconds.');
assert.notEqual(
  process.env.HOSTELBITE_DEADLINE_BASELINE,
  '1',
  'Load tests require the deadline correction.',
);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const percentile = (values, fraction) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.ceil(sorted.length * fraction) - 1] : null;
};

test(
  'local load: concurrent lifecycle, isolation, outage recovery and bounded endurance',
  { timeout: (seconds + 240) * 1000 },
  async () => {
    const startedAt = new Date().toISOString();
    const run = randomUUID().slice(0, 8);
    const cohorts = Array.from({ length: 16 }, (_, i) => ({
      buyer: randomUUID(),
      seller: randomUUID(),
      listing: `load-${run}-${i}`,
      hostel: i < 12 ? `load-${run}-a` : `load-${run}-b`,
    }));
    const samples = [],
      windows = [],
      seenJobs = new Set();
    let phase = 'warmup',
      round = 0,
      maxBacklog = 0,
      failure;
    await sql(
      `insert into private.hostels(id,name) values('load-${run}-a','Load ${run} A'),('load-${run}-b','Load ${run} B');`,
    );
    for (const [i, c] of cohorts.entries()) {
      await sql(`insert into private.profiles(id,name,hostel_id,room,onboarded,open) values
      ('${c.buyer}','Synthetic buyer','${c.hostel}','1',true,false),
      ('${c.seller}','Synthetic seller','${c.hostel}','2',true,true);
      insert into private.listings(id,seller_id,hostel_id,name,category,price,stock,photo)
      values('${c.listing}','${c.seller}','${c.hostel}','Synthetic snack','Snacks',2000,999,'${c.seller}/fixture.jpg');
      insert into private.device_tokens(token,user_id) values('load-${run}-buyer-${i}','${c.buyer}'),('load-${run}-seller-${i}','${c.seller}');`);
    }
    // Prewarm independent physical sessions before starting any measured window.
    await together(cohorts.map((_, i) => sql('select 1', `load-${i}`)));
    await together([0, 1, 2].map((i) => sql('select 1', `load-worker-${i}`)));
    const environment = JSON.parse(
      await sql(`select json_build_object('version',version(),'maxConnections',current_setting('max_connections'),
    'database',current_database(),'deadlocks',deadlocks) from pg_stat_database where datname=current_database()`),
    );
    assert.equal(environment.database, database);
    // Natural 15/30-minute canaries are kept separate from the rapid lifecycle cohort.
    const canaryBuyer = '11111111-1111-4111-8111-111111111111';
    const canarySeller = '22222222-2222-4222-8222-222222222222';
    for (const state of ['pending', 'accepted']) {
      const result = JSON.parse(
        await sql(
          commandSql(canaryBuyer, {
            type: 'request',
            id: `canary-${run}-${state}`,
            items: [{ listingId: 'deadline-chips', quantity: 1, expectedPrice: 2000 }],
          }),
        ),
      );
      assert.equal(result.ok, true);
      if (state === 'accepted')
        assert.equal(
          JSON.parse(
            await sql(
              commandSql(canarySeller, { type: 'accept', orderId: `canary-${run}-${state}` }),
            ),
          ).ok,
          true,
        );
    }
    const start = performance.now();
    let lastBeat = start,
      maxEventLoopGapMs = 0;
    const heartbeat = setInterval(() => {
      const now = performance.now();
      maxEventLoopGapMs = Math.max(maxEventLoopGapMs, now - lastBeat);
      lastBeat = now;
    }, 250);
    const outageStart = Math.min(60, seconds / 3),
      outageEnd = outageStart + 30;
    async function measured(kind, planned, fn) {
      const entered = performance.now();
      assert.ok(
        maxEventLoopGapMs < 5000,
        'Local runtime stalled; this window is invalid endurance evidence',
      );
      assert.ok(
        entered - planned < 30000,
        'Load driver fell more than 30 seconds behind its offered schedule',
      );
      try {
        return await fn();
      } finally {
        samples.push({
          phase,
          kind,
          round,
          requestMs: performance.now() - entered,
          totalMs: performance.now() - planned,
          startLagMs: entered - planned,
        });
      }
    }
    async function drain() {
      const claimed = await together(
        [0, 1, 2].map((i) =>
          sql('set role service_role; select public.hb_claim_push(100)', `load-worker-${i}`),
        ),
      );
      const batches = claimed.map(JSON.parse);
      for (const job of batches.flat()) {
        assert.ok(!seenJobs.has(job.id), 'A settled synthetic push was claimed twice');
        seenJobs.add(job.id);
        const owner = cohorts.findIndex((c) => c.buyer === job.userId || c.seller === job.userId);
        assert.ok(owner >= 0, 'Claimed a non-fixture recipient');
        const expected = `load-${run}-${cohorts[owner].buyer === job.userId ? 'buyer' : 'seller'}-${owner}`;
        assert.equal(job.token, expected, 'Wrong recipient token');
      }
      await together(
        batches.map((jobs, i) =>
          jobs.length
            ? sql(
                `set role service_role; ${jobs
                  .map(
                    (j) =>
                      `select public.hb_finish_push(${j.id},'${j.lease}','local-${j.id}',null);`,
                  )
                  .join('\n')}`,
                `load-worker-${i}`,
              )
            : Promise.resolve(),
        ),
      );
    }
    try {
      while ((performance.now() - start) / 1000 < seconds) {
        const planned = start + round * 5000;
        await delay(Math.max(0, planned - performance.now()));
        const elapsed = (performance.now() - start) / 1000;
        phase =
          elapsed < 15
            ? 'warmup'
            : elapsed < outageStart
              ? 'normal'
              : elapsed < outageEnd
                ? 'worker-outage'
                : elapsed < outageEnd + 30
                  ? 'recovery-peak'
                  : 'endurance';
        const active = phase === 'normal' || phase === 'warmup' ? 8 : 16;
        await together(
          cohorts.slice(0, active).map(async (c, i) => {
            const name = `load-${i}`,
              id = `load-${run}-${round}-${i}`;
            const invoke = async (user, payload) => {
              const result = await measured(payload.type, planned, async () =>
                JSON.parse(await sql(commandSql(user, payload), name)),
              );
              assert.equal(result.ok, true, `${payload.type}: ${result.error ?? ''}`);
            };
            const snapshot = await measured('snapshot', planned, async () =>
              JSON.parse(
                await sql(
                  `set role authenticated; set request.jwt.claim.sub='${c.buyer}'; select public.hb_snapshot_v2();`,
                  name,
                ),
              ),
            );
            assert.ok(
              snapshot.listings.every((l) => l.hostelId === c.hostel),
              'Cross-hostel discovery',
            );
            assert.ok(
              snapshot.orders.every((o) => o.buyerId === c.buyer || o.sellerId === c.buyer),
              'Unrelated order disclosure',
            );
            await invoke(c.buyer, {
              type: 'request',
              id,
              items: [{ listingId: c.listing, quantity: 1, expectedPrice: 2000 }],
            });
            await invoke(c.seller, { type: 'accept', orderId: id });
            await invoke(
              c.seller,
              round % 2
                ? { type: 'cancel', orderId: id, reason: 'Synthetic load cancellation' }
                : { type: 'complete', orderId: id },
            );
          }),
        );
        if (phase !== 'worker-outage') await drain();
        await sql('set role service_role; select public.hb_expire_orders()');
        const state = JSON.parse(
          await sql(`select json_build_object(
        'backlog',(select count(*) from private.push_queue where sent_at is null),
        'invariantFailures',(select count(*) from private.listings l where l.id like 'load-${run}-%'
          and l.stock+coalesce((select sum(ol.quantity) from private.order_lines ol join private.orders o on o.id=ol.order_id where ol.listing_id=l.id and o.status in ('completed','accepted')),0)<>999),
        'activeOrders',(select count(*) from private.orders where id like 'load-${run}-%' and status in ('pending','accepted')),
        'deadlocks',(select deadlocks from pg_stat_database where datname=current_database()),
        'connections',(select count(*) from pg_stat_activity where datname=current_database()))`),
        );
        assert.equal(state.invariantFailures, 0);
        assert.equal(state.activeOrders, 0);
        assert.equal(state.deadlocks, environment.deadlocks);
        assert.equal(
          await sql(
            `select count(*) from private.orders where id like 'canary-${run}-%' and deadline<clock_timestamp()-interval '1 second' and status in ('pending','accepted')`,
          ),
          '0',
          'Natural deadline canary was not expired',
        );
        maxBacklog = Math.max(maxBacklog, state.backlog);
        windows.push({ elapsed, phase, ...state });
        if (round % 12 === 0)
          console.log(
            `Local load ${Math.floor(elapsed)}s/${seconds}s: ${phase}, ${samples.length} operations, backlog ${state.backlog}`,
          );
        round++;
      }
      phase = 'final-drain';
      for (let i = 0; i < 10; i++) {
        await drain();
        if ((await sql('select count(*) from private.push_queue where sent_at is null')) === '0')
          break;
      }
      assert.equal(
        await sql('select count(*) from private.push_queue where sent_at is null'),
        '0',
        'Eligible queue did not drain',
      );
      assert.ok(maxBacklog > 0, 'Outage did not create a measurable backlog');
      if (seconds >= 1900) {
        assert.equal(
          await sql(`select status from private.orders where id='canary-${run}-pending'`),
          'expired',
        );
        assert.equal(
          await sql(`select status from private.orders where id='canary-${run}-accepted'`),
          'cancelled',
        );
        assert.equal(
          await sql("select stock from private.listings where id='deadline-chips'"),
          '20',
        );
      }
    } catch (error) {
      failure = String(error);
      throw error;
    } finally {
      maxEventLoopGapMs = Math.max(maxEventLoopGapMs, performance.now() - lastBeat);
      clearInterval(heartbeat);
      const groups = [...new Set(samples.map((s) => `${s.phase}/${s.kind}`))];
      const summary = groups.map((group) => {
        const rows = samples.filter((s) => `${s.phase}/${s.kind}` === group);
        return {
          group,
          n: rows.length,
          p50Ms: percentile(
            rows.map((s) => s.totalMs),
            0.5,
          ),
          p95Ms: percentile(
            rows.map((s) => s.totalMs),
            0.95,
          ),
          p99Ms: percentile(
            rows.map((s) => s.totalMs),
            0.99,
          ),
          maxStartLagMs: Math.max(...rows.map((s) => s.startLagMs)),
        };
      });
      const directory = new URL('../artifacts/load/', import.meta.url);
      await mkdir(directory, { recursive: true });
      await writeFile(
        new URL(`${run}.json`, directory),
        JSON.stringify(
          {
            run,
            startedAt,
            seconds,
            environment,
            rounds: round,
            operations: samples.length,
            settledJobs: seenJobs.size,
            maxBacklog,
            maxEventLoopGapMs,
            failure: failure ?? null,
            summary,
            windows,
            samples,
          },
          null,
          2,
        ),
      );
      console.log(
        `Local load evidence: artifacts/load/${run}.json; ${samples.length} operations; failure=${failure ?? 'none'}`,
      );
    }
  },
);
