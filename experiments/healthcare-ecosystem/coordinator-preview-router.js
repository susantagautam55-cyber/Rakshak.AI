"use strict";

const { createCoordinatorReadService } = require("./coordinator-read-service");
const { createCoordinatorReadAdapter } = require("./coordinator-read-adapter");
const { createCoordinatorReadHandlers } = require("./coordinator-read-handlers");

function createCoordinatorPreviewRouter(router, pool) {
  if (!router || typeof router.get !== "function") throw new TypeError("Router required");
  const service = createCoordinatorReadService(pool);
  const adapter = createCoordinatorReadAdapter(service);
  const handlers = createCoordinatorReadHandlers(adapter);
  router.get("/notifications", handlers.list);
  router.get("/notifications/:key", handlers.detail);
  return router;
}

module.exports = { createCoordinatorPreviewRouter };
