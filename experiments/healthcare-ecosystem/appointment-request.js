"use strict";

const { listProviders } = require("./provider-directory");

function createAppointmentRequest({ id, providerId, isSimulated } = {}) {
  if (isSimulated !== true) throw new Error("Only simulated requests are supported");
  if (typeof id !== "string" || !/^demo-[a-z0-9-]+$/.test(id)) throw new Error("Invalid request ID");
  const provider = listProviders().find(item => item.id === providerId);
  if (!provider) throw new Error("Unknown provider");
  if (provider.type === "pharmacy") throw new Error("Provider does not accept appointments");
  return { id, providerId, isSimulated: true, status: "pending" };
}

module.exports = { createAppointmentRequest };
