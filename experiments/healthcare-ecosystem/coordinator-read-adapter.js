"use strict";

function createCoordinatorReadAdapter(service) {
  if (!service || typeof service.list !== "function" || typeof service.detail !== "function") {
    throw new TypeError("Coordinator read service required");
  }

  return {
    async list({ limit = 25, after = null, state = null } = {}) {
      return service.list({ limit, after, state });
    },
    async detail(key, limit = 50) {
      const item = await service.detail(key, limit);
      return item === null
        ? { isSimulated: true, found: false, item: null }
        : { isSimulated: true, found: true, item };
    }
  };
}

module.exports = { createCoordinatorReadAdapter };
