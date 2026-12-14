"use strict";

(function exposeDemoMonitor(root, factory) {
  const demoMonitor = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = demoMonitor;
  } else {
    root.RakshakDemoMonitor = demoMonitor;
  }
}(typeof globalThis === "object" ? globalThis : this, () => {
  function createSample(sequence) {
    if (!Number.isSafeInteger(sequence) || sequence < 0) {
      throw new TypeError("sequence must be a non-negative safe integer");
    }

    const phase = sequence / 3;
    return {
      sequence: sequence + 1,
      accelerationG: Number((0.12 + Math.abs(Math.sin(phase) * 0.22 + Math.sin(phase * 2.7) * 0.08)).toFixed(2)),
      speedKph: Number((28 + Math.sin(phase / 2) * 1.5).toFixed(1)),
      tiltDegrees: Number((2 + Math.abs(Math.sin(phase / 1.7)) * 1.5).toFixed(1)),
    };
  }

  return Object.freeze({ createSample });
}));
