"use strict";

class EventLedger {
  constructor(limit = 10000) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError("Invalid limit");
    this.limit = limit;
    this.events = new Map();
  }

  has(event) {
    const previous = this.events.get(event.id);
    if (previous === undefined) return false;
    if (previous !== JSON.stringify(event)) throw new Error("Conflicting event ID");
    return true;
  }

  record(event) {
    if (this.has(event)) return;
    if (this.events.size >= this.limit) throw new Error("Event ledger full");
    this.events.set(event.id, JSON.stringify(event));
  }
}

module.exports = { EventLedger };
