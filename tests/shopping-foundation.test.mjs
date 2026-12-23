import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { shoppingFoundationDatabase } from "./helpers/shopping-foundation-database.mjs";
import { shoppingEvent } from "../src/lib/shopping-contract.ts";
import { mobileShoppingEvent } from "../src/lib/mobile-shopping.ts";

test("a buyer inquiry credits one preceding viewable result and verifies the actual seller reply", async (t) => {
  const { db, user: buyer, subject } = await shoppingFoundationDatabase();
  t.after(() => db.close());
  const seller = randomUUID(),
    outsider = randomUUID(),
    listing = randomUUID();
  const conversation = randomUUID();
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const before = new Date(dayAgo.getTime() - 60 * 1000);
  const after = new Date(dayAgo.getTime() + 60 * 1000);
  await db.query("insert into auth.users(id) values ($1),($2)", [seller, outsider]);
  await db.query("insert into shopping_privacy(subject,personalization) values ($1,true)", [
    subject,
  ]);
  await db.query("insert into asks(id,is_demo) values ($1,false)", [listing]);
  async function exposure(at, visible, listingId = listing) {
    const id = randomUUID();
    await db.query(
      `insert into shopping_events(id,subject,user_id,session_id,kind,listing_id,context,occurred_at)
       values ($1,$2,$3,$4,'impression',$5,$6,$7)`,
      [
        id,
        subject,
        buyer,
        randomUUID(),
        listingId,
        JSON.stringify({
          source: "recommendation",
          visible,
          position: 0,
          model: "rules-v1",
          rank_batch: randomUUID(),
          rank_retrieval: 9,
        }),
        at,
      ],
    );
    return id;
  }
  await exposure(new Date(before.getTime() - 60 * 1000), true);
  const credited = await exposure(before, true);
  await exposure(new Date(before.getTime() + 1000), false);
  await exposure(before, true, randomUUID());
  await exposure(after, true);
  // Insert the thread in one statement, then move its existing server event to
  // the controlled test clock. A conversation shell alone is not an inquiry.
  await db.query(
    "insert into conversations(id,buyer_id,seller_id,listing_id) values ($1,$2,$3,$4)",
    [conversation, buyer, seller, listing],
  );
  await db.query("update shopping_events set occurred_at=$1 where id=$2", [dayAgo, conversation]);
  assert.deepEqual((await db.query("select * from shopping_attributed_connections()")).rows, []);

  await db.query(
    "insert into conversation_messages(conversation_id,sender_id,created_at) values ($1,$2,$3),($1,$4,$5)",
    [conversation, buyer, dayAgo, outsider, after],
  );
  const followup = randomUUID();
  await db.query("insert into listing_inquiries(id,buyer_id,listing_id) values ($1,$2,$3)", [
    followup,
    buyer,
    listing,
  ]);
  await db.query("update shopping_events set occurred_at=$1 where id=$2", [after, followup]);
  const evidence = () => db.query("select * from shopping_attributed_connections()");
  assert.deepEqual((await evidence()).rows, [
    {
      impression_id: credited,
      inquiry_id: conversation,
      seller_replied: false,
    },
  ]);

  await db.query(
    "insert into conversation_messages(conversation_id,sender_id,created_at) values ($1,$2,$3)",
    [conversation, seller, after],
  );
  assert.equal((await evidence()).rows[0].seller_replied, true);
  const {
    rows: [{ report }],
  } = await db.query("select shopping_foundation_report() as report");
  assert.deepEqual(report.connections, { inquiries: 1, seller_replies_within_48h: 1 });
  assert.deepEqual(report.impressions, { viewable: 4, with_retrieval: 4 });

  await db.query("update shopping_privacy set history_after=now() where subject=$1", [subject]);
  assert.deepEqual((await evidence()).rows, []);
  await db.exec("set role authenticated");
  await assert.rejects(evidence(), /permission denied/);
  await assert.rejects(db.query("select shopping_foundation_report()"), /permission denied/);
});

test("delivery evidence keeps inbox publication, suppression and provider receipt distinct", async (t) => {
  const { db, user } = await shoppingFoundationDatabase();
  t.after(() => db.close());
  const notId = randomUUID(),
    deliveryId = randomUUID();
  await db.exec("update shopping_controls set notifications=true");
  await db.query(
    `insert into shopping_queue(user_id,listing_id,kind,event_key,status,notification_id,payload)
     values ($1,'fixture-one','match','match','sent',$2,
       jsonb_build_object('observed_ms', extract(epoch from now()) * 1000 - 2000)),
       ($1,'fixture-two','price_drop','price:two','suppressed',$3,'{}')`,
    [user, notId, randomUUID()],
  );
  await db.query(
    "insert into notifications(id,user_id,kind,entity_id) select $1,$2,'shopping_alert',id from shopping_queue where notification_id=$1",
    [notId, user],
  );
  await db.query(
    "insert into shopping_deliveries(id,user_id,queue_ids,status,email_sent) values ($1,$2,'{}','sent',true)",
    [deliveryId, user],
  );
  const report = async () =>
    (await db.query("select shopping_foundation_report() as report")).rows[0].report;
  const initial = await report();
  assert.deepEqual(
    initial.alerts.map(({ kind, queued, inbox, suppressed, timed }) => ({
      kind,
      queued,
      inbox,
      suppressed,
      timed,
    })),
    [
      { kind: "match", queued: 1, inbox: 1, suppressed: 0, timed: 1 },
      { kind: "price_drop", queued: 1, inbox: 0, suppressed: 1, timed: 0 },
    ],
  );
  assert.ok(initial.alerts[0].p95_inbox_ms >= 2000);
  assert.equal(initial.email.accepted, 1);
  assert.equal(initial.email.delivered, 0);
  await db.query("select record_shopping_email_feedback($1,'email.delivered',$2,$3)", [
    randomUUID(),
    randomUUID(),
    deliveryId,
  ]);
  assert.equal((await report()).email.delivered, 1);
});

test("retrieval provenance accepts only the four known candidate lanes on web and mobile", () => {
  const event = {
    id: randomUUID(),
    listingId: randomUUID(),
    session: randomUUID(),
    kind: "impression",
    context: { rank_retrieval: 9, visible: true },
  };
  for (const parse of [shoppingEvent, mobileShoppingEvent]) {
    assert.equal(parse(event).context.rank_retrieval, 9);
    for (const invalid of [0, 16, 5.5, "fresh", true])
      assert.equal(
        parse({ ...event, context: { rank_retrieval: invalid } }).context.rank_retrieval,
        undefined,
      );
  }
});

test("ranker labels a real buyer message once across website and mobile impressions", async (t) => {
  const { db, user: buyer, subject } = await shoppingFoundationDatabase();
  t.after(() => db.close());
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/20261222232000_shopping_verified_ranking_labels.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const seller = randomUUID(),
    listing = randomUUID(),
    other = randomUUID(),
    conversation = randomUUID();
  const contacted = new Date(Date.now() - 9 * 86400000);
  await db.query("insert into auth.users(id) values ($1)", [seller]);
  await db.query("insert into shopping_privacy(subject,personalization) values ($1,true)", [
    subject,
  ]);
  await db.query("insert into asks(id,is_demo) values ($1,false),($2,false)", [listing, other]);
  const model = "rules-v1";
  const batch = randomUUID();
  const sessions = [];
  for (const [index, parse] of [shoppingEvent, shoppingEvent, mobileShoppingEvent].entries()) {
    const payload = parse({
      id: randomUUID(),
      listingId: listing,
      session: randomUUID(),
      kind: "impression",
      context: { source: "recommendation", visible: true, model, rank_batch: batch, position: 1 },
    });
    sessions.push(payload.session);
    await db.query(
      `insert into shopping_events(id,subject,user_id,session_id,kind,listing_id,context,occurred_at)
        values($1,$2,$3,$4,'impression',$5,$6,$7)`,
      [
        payload.id,
        subject,
        buyer,
        payload.session,
        listing,
        payload.context,
        new Date(contacted.getTime() - (3 - index) * 1000),
      ],
    );
  }
  await db.query(
    "insert into conversations(id,buyer_id,seller_id,listing_id) values($1,$2,$3,$4)",
    [conversation, buyer, seller, listing],
  );
  await db.query("update shopping_events set occurred_at=$1 where id=$2", [
    contacted,
    conversation,
  ]);
  const labels = async () =>
    (await db.query("select session,contact from shopping_training_rows()")).rows;
  assert.equal((await labels()).length, 3);
  assert.ok((await labels()).every((row) => !row.contact));
  await db.query(
    "insert into conversation_messages(conversation_id,sender_id,created_at) values($1,$2,$3)",
    [conversation, buyer, contacted],
  );
  assert.deepEqual(
    (await labels()).filter((row) => row.contact),
    [{ session: sessions[2], contact: true }],
  );
  await db.query("update shopping_privacy set personalization=false where subject=$1", [subject]);
  assert.deepEqual(await labels(), []);
});
