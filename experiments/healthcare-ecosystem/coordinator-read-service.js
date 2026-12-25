"use strict";
const { listCoordinatorNotifications } = require("./coordinator-notification-queue");
const { getCoordinatorNotificationView } = require("./coordinator-notification-view");

function createCoordinatorReadService(pool) {
  if (!pool || typeof pool.query !== "function") throw new TypeError("Query pool required");
  return {
    async list(options = {}) {
      return listCoordinatorNotifications(pool, options);
    },
    async detail(key, limit = 50) {
      return getCoordinatorNotificationView(pool, key, limit);
    }
  };
}

module.exports = { createCoordinatorReadService };
