"use strict";

(function exposeDemoCountdown(root, factory) {
  const demoCountdown = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = demoCountdown;
  } else {
    root.RakshakDemoCountdown = demoCountdown;
  }
}(typeof globalThis === "object" ? globalThis : this, () => {
  function startCountdown({
    seconds,
    onTick,
    onComplete,
    setIntervalFn = setInterval,
    clearIntervalFn = clearInterval,
  }) {
    if (!Number.isSafeInteger(seconds) || seconds <= 0) {
      throw new TypeError("seconds must be a positive safe integer");
    }
    if (typeof onTick !== "function" || typeof onComplete !== "function") {
      throw new TypeError("onTick and onComplete must be functions");
    }

    let remaining = seconds;
    let intervalId;
    let active = true;
    const cancel = () => {
      if (!active) return;
      active = false;
      clearIntervalFn(intervalId);
    };

    intervalId = setIntervalFn(() => {
      if (!active) return;
      remaining--;
      onTick(remaining);
      if (remaining === 0) {
        cancel();
        onComplete();
      }
    }, 1000);

    return Object.freeze({ cancel });
  }

  return Object.freeze({ startCountdown });
}));
