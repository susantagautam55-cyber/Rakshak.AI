"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {TOPICS,validate,stages}=require("./events");
const sample={schemaVersion:1,isSimulated:true,id:"incident-1",deviceId:"device-1",timestamp:"2026-01-01T00:00:00Z",kind:"impact"};
test("only explicitly synthetic, bounded events are accepted",()=>{
  assert.deepEqual(validate(sample),sample);
  for(const patch of [{isSimulated:false},{schemaVersion:2},{id:""},{kind:"unknown"},{timestamp:"bad"},{location:"unknown"}])
    assert.throws(()=>validate({...sample,...patch}));
});
test("pipeline creates review-only proposals and telemetry",()=>{
  const out=stages(sample);
  assert.deepEqual(out.map(s=>s.topic),TOPICS.slice(1));
  assert.equal(out[2].value.automatedDispatch,false);
  assert.equal(out[2].value.status,"manual_review");
  assert.equal(out[3].value.automatedDispatch,false);
});
