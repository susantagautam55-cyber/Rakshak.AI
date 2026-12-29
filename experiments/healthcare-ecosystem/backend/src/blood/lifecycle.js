export const transitions = Object.freeze({
  submitted: Object.freeze(["acknowledged", "cancelled", "expired"]),
  acknowledged: Object.freeze(["coordinating", "cancelled", "expired"]),
  coordinating: Object.freeze(["ready_for_collection", "cancelled", "expired"]),
  ready_for_collection: Object.freeze(["closed", "cancelled"]),
  closed: Object.freeze([]),
  cancelled: Object.freeze([]),
  expired: Object.freeze([])
});

export function canTransition(current, next) {
  return Object.hasOwn(transitions, current) && transitions[current].includes(next);
}

export function proposeTransition(request, next, expectedVersion) {
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw new Error("INVALID_VERSION");
  }
  if (request.version !== expectedVersion) {
    throw new Error("VERSION_CONFLICT");
  }
  if (!canTransition(request.status, next)) {
    throw new Error("INVALID_TRANSITION");
  }
  return { ...request, status: next, version: request.version + 1 };
}
