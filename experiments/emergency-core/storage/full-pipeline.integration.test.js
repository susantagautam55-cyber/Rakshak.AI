"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const { setTimeout: delay } = require("node:timers/promises");

test("synthetic raw event reaches PostgreSQL through both workers", {
  skip: !process.env.TEST_KAFKA_BROKERS || !process.env.TEST_DATABASE_URL,
  timeout: 120000
}, async () => {
  const { Pool } = require("pg");
  const pool = new Pool({connectionString:process.env.TEST_DATABASE_URL});
  const root = path.join(__dirname,"..");
  const env = {...process.env,KAFKA_BROKERS:process.env.TEST_KAFKA_BROKERS,
    SYNTHETIC_DATABASE_URL:process.env.TEST_DATABASE_URL};
  const children = [];
  function start(args) {
    const child = spawn(process.execPath,args,{cwd:root,env,stdio:["ignore","pipe","pipe"]});
    let output = "";
    child.stdout.on("data",d=>{output+=d;});
    child.stderr.on("data",d=>{output+=d;});
    const done = new Promise((resolve,reject)=>{
      child.once("error",reject);
      child.once("exit",(code,signal)=>resolve({code,signal,output}));
    });
    const item = {child,done,output:()=>output};
    children.push(item);
    return item;
  }
  async function command(args) {
    const p = start(args);
    const result = await p.done;
    assert.equal(result.code,0,result.output);
    return result.output;
  }
  try {
    // This workflow uses a disposable database; the preceding redelivery test
    // creates the schema. No production database or real events are permitted.
    await pool.query("SELECT 1 FROM synthetic_incidents LIMIT 1");
    await command(["cli.js","init"]);
    const worker = start(["cli.js","worker"]);
    const storage = start(["storage/consumer.js"]);
    const output = await command(["cli.js","demo"]);
    const id = output.match(/Published synthetic event ([a-zA-Z0-9_-]+)/)?.[1];
    assert.ok(id,output);
    let row;
    const deadline = Date.now()+75000;
    while(Date.now()<deadline) {
      if(worker.child.exitCode!==null || storage.child.exitCode!==null)
        throw new Error("Worker exited: "+worker.output()+" "+storage.output());
      const result = await pool.query("SELECT status,revision,is_simulated FROM synthetic_incidents WHERE incident_id=$1",[id]);
      if(result.rows.length) {row=result.rows[0];break;}
      await delay(250);
    }
    assert.ok(row,"Timed out waiting for stored candidate: "+worker.output()+" "+storage.output());
    assert.equal(row.status,"detected");
    assert.equal(row.is_simulated,true);
    assert.equal(Number(row.revision),1);
    const history = await pool.query("SELECT count(*) AS n FROM synthetic_incident_history WHERE incident_id=$1",[id]);
    assert.equal(Number(history.rows[0].n),1);
  } finally {
    for(const p of children) if(p.child.exitCode===null) p.child.kill("SIGTERM");
    await Promise.all(children.map(async p=>{
      const stopped = await Promise.race([p.done.then(()=>true),delay(3000).then(()=>false)]);
      if(!stopped) {p.child.kill("SIGKILL"); await p.done;}
    }));
    await pool.end();
  }
});
