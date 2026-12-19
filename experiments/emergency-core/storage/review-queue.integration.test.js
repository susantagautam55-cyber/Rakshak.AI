"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { enqueueReview, decideReview } = require("./review-queue");

test("review queue validates source position before opening a transaction", async () => {
  const pool = { connect() { throw new Error("unexpected connection"); } };
  const input = {topic:"incidents",partition:0,offset:"0",payload:"{}",classification:"invalid"};
  for (const change of [{partition:-1},{offset:"01"},{offset:"-1"},{payload:null}]) {
    await assert.rejects(enqueueReview(pool,{...input,...change}), /Invalid/);
  }
  await assert.rejects(decideReview(pool,{id:"1",reviewer:"operator",reason:"test",decision:"replay"}), /Invalid/);
});

test("synthetic review persistence and concurrent decisions", {
  skip: !process.env.TEST_DATABASE_URL
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({connectionString:process.env.TEST_DATABASE_URL});
  try {
    await pool.query(fs.readFileSync(path.join(__dirname,"002_review_queue.sql"),"utf8"));
    const input = {topic:"review-test",partition:0,offset:"9007199254740993",payload:"{\"sample\":true}",classification:"conflict"};
    const results = await Promise.all([enqueueReview(pool,input),enqueueReview(pool,input)]);
    assert.equal(results.filter(x=>x.duplicate).length,1);
    assert.equal(results[0].id,results[1].id);
    await assert.rejects(enqueueReview(pool,{...input,payload:"different"}),/Conflicting/);
    const id = results[0].id;
    const decision = {id,reviewer:"synthetic-operator",decision:"approved",reason:"synthetic test"};
    const decisions = await Promise.allSettled([decideReview(pool,decision),decideReview(pool,decision)]);
    assert.equal(decisions.filter(x=>x.status==="fulfilled").length,1);
    assert.equal(decisions.filter(x=>x.status==="rejected").length,1);
    const row = await pool.query("SELECT payload,status FROM synthetic_review_items WHERE id=$1",[id]);
    assert.equal(row.rows[0].payload,input.payload);
    assert.equal(row.rows[0].status,"approved");
    const history = await pool.query("SELECT count(*) AS n FROM synthetic_review_decisions WHERE item_id=$1",[id]);
    assert.equal(Number(history.rows[0].n),1);
  } finally { await pool.end(); }
});
