import test from "node:test";
import assert from "node:assert/strict";
import { createLocalKafka } from "../src/events/local-kafka.js";

test("Kafka client can be constructed for a local broker", () => {
  const kafka = createLocalKafka(["localhost:9092"]);
  assert.equal(typeof kafka.producer, "function");
  assert.equal(typeof kafka.consumer, "function");
});

test("Kafka configuration requires broker addresses and a client ID", () => {
  assert.throws(() => createLocalKafka([]), /INVALID_KAFKA_CONFIG/);
  assert.throws(() => createLocalKafka([""]), /INVALID_KAFKA_CONFIG/);
  assert.throws(() => createLocalKafka(["localhost:9092"], ""), /INVALID_KAFKA_CONFIG/);
});
