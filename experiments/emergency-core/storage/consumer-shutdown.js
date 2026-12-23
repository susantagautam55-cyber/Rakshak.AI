"use strict";

function createShutdown({ consumer, pool }) {
  let shutdownPromise;

  return function shutdown() {
    if (!shutdownPromise) {
      shutdownPromise = (async () => {
        const errors = [];
        try {
          await consumer.disconnect();
        } catch (error) {
          errors.push(error);
        }
        try {
          await pool.end();
        } catch (error) {
          errors.push(error);
        }
        if (errors.length === 1) throw errors[0];
        if (errors.length > 1) throw new AggregateError(errors, "Consumer shutdown failed");
      })();
    }
    return shutdownPromise;
  };
}

module.exports = { createShutdown };
