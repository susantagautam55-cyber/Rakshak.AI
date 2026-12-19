"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { listReviews, getReview } = require("./review-reader");
const { enqueueReview, decideReview } = require("./review-queue");

test("review reader validates filters", async () => {
  const pool = { query() { throw new Error("unexpected query"); } };
  await assert.rejects(listReviews(pool,{status:"unknown"}), /Invalid status/);
  await assert.rejects(listReviews(pool,{limit:101}), /Invalid limit/);
  await assert.rejects(getReview(pool,"0"), /Invalid id/);
});

test("review reader returns pending items and decision details", {
  skip: !process.env.TEST_DATABASE_URL
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({connectionString:process.env.TEST_DATABASE_URL});
  try {
    await pool.query(fs.readFileSync(path.join(__dirname,"002_review_queue.sql"),"utf8"));
    const input = {topic:"reader-test",partition:0,offset:"0",payload:"synthetic",classification:"invalid"};
    const { id } = await enqueueReview(pool,input);
    const pending = await listReviews(pool,{status:"pending",limit:100});
    assert.ok(pending.some(row=>row.id===id));
    assert.equal(pending.find(row=>row.id===id).payload,undefined);
    await decideReview(pool,{id,reviewer:"test-operator",decision:"rejected",reason:"Synthetic test"});
    const item = await getReview(pool,id);
    assert.equal(item.payload,input.payload);
    assert.equal(item.status,"rejected");
    assert.equal(item.reviewer,"test-operator");
    assert.equal(item.reason,"Synthetic test");
    assert.equal(await getReview(pool,"9223372036854775807"),null);
  } finally { await pool.end(); }
});
