import { createClient } from "npm:@supabase/supabase-js@2";

type PushJob = {
  id: number;
  lease: string;
  token: string;
  title: string;
  body: string;
  data: unknown;
  category: string;
  userId: string;
};

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);
const workerSecret = Deno.env.get("HB_WORKER_SECRET");
const headers = {
  "Content-Type": "application/json",
  ...(Deno.env.get("EXPO_ACCESS_TOKEN")
    ? { Authorization: `Bearer ${Deno.env.get("EXPO_ACCESS_TOKEN")}` }
    : {}),
};
async function rpc(name: string, args = {}) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data;
}
async function authorized(request: Request) {
  if (!workerSecret) return false;
  const supplied =
    request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const digest = async (text: string) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
    );
  const [a, b] = await Promise.all([digest(supplied), digest(workerSecret)]);
  return a.reduce((diff, n, i) => diff | (n ^ b[i]), 0) === 0;
}
Deno.serve(async (request) => {
  if (request.method !== "POST" || !(await authorized(request)))
    return new Response("Unauthorized", { status: 401 });
  try {
    let receiptCheck = true;
    try {
      const receipts = (await rpc("hb_push_receipts")) as {
        id: number;
        ticket: string;
      }[];
      if (receipts.length) {
        const response = await fetch(
          "https://exp.host/--/api/v2/push/getReceipts",
          {
            method: "POST",
            headers,
            body: JSON.stringify({ ids: receipts.map((r) => r.ticket) }),
            signal: AbortSignal.timeout(20000),
          },
        );
        if (response.ok) {
          const payload = await response.json();
          for (const r of receipts) {
            const item = payload.data?.[r.ticket];
            if (item)
              await rpc("hb_finish_receipt", {
                job_id: r.id,
                failure:
                  item.status === "error"
                    ? (item.details?.error ?? "Push receipt error")
                    : null,
              });
          }
        } else receiptCheck = false;
      }
    } catch {
      receiptCheck = false;
    }
    // Receipt-provider outages must not starve fresh order/chat notifications.
    // Unsettled receipts remain eligible for a later scheduled invocation.
    // A fan-out failure should never hold up queued order or chat notifications.
    const announcementFanout = await rpc(
      "hb_enqueue_announcement_push_v1",
    ).then(
      () => true,
      () => false,
    );
    const claimed = (await rpc("hb_claim_push", {
      batch_size: 50,
    })) as PushJob[];
    const announcements = claimed.filter(
      (job) => job.category === "announcement",
    );
    const expirations: Record<string, number> | null = announcements.length
      ? await rpc("hb_announcement_push_preflight_v1", {
          jobs: announcements.map(({ id, lease }) => ({ id, lease })),
        }).catch(() => null)
      : {};
    const checkedAt = Math.floor(Date.now() / 1000);
    const batch = claimed.flatMap((job) => {
      const expiry = expirations?.[job.id] ?? 0;
      if (job.category === "announcement" && expiry <= checkedAt) return [];
      const data =
        job.data && typeof job.data === "object" && !Array.isArray(job.data)
          ? job.data
          : {};
      return [
        {
          job,
          message: {
            to: job.token,
            title: job.title,
            body: job.body,
            data: { ...data, recipientUserId: job.userId },
            sound: "default",
            channelId: "marketplace",
            priority: ["order", "chat", "operations"].includes(job.category)
              ? "high"
              : "normal",
            ...(job.category === "announcement" ? { expiration: expiry } : {}),
          },
        },
      ];
    });
    const report = {
      processed: batch.length,
      receiptCheck,
      announcementFanout,
      announcementPreflight: expirations !== null,
    };
    if (!batch.length) return Response.json(report);
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers,
      body: JSON.stringify(batch.map(({ message }) => message)),
      signal: AbortSignal.timeout(20000),
    });
    const payload = response.ok ? await response.json() : null;
    for (const [index, { job }] of batch.entries()) {
      const ticket = payload?.data?.[index];
      await rpc("hb_finish_push", {
        job_id: job.id,
        lease: job.lease,
        ticket: ticket?.status === "ok" ? ticket.id : null,
        failure:
          ticket?.status === "ok"
            ? null
            : (ticket?.details?.error ??
              `Push service status ${response.status}`),
      });
    }
    return Response.json(report);
  } catch {
    return Response.json(
      { error: "Dispatch failed; leased jobs will retry." },
      { status: 500 },
    );
  }
});
