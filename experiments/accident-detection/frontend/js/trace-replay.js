"use strict";

(function exposeTraceReplay(root, factory) {
  const replay = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = replay;
  } else {
    replay.initialize(
      root.document,
      root.RakshakSequenceScenarios,
      root,
      root.RakshakSequenceRetryQueue
    );
  }
}(typeof globalThis === "object" ? globalThis : this, () => {
  const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
  const CHART = Object.freeze({
    width: 900,
    height: 210,
    left: 58,
    right: 20,
    top: 16,
    bottom: 36,
    horizontalTicks: 4,
    verticalTicks: 4,
  });
  const COLORS = Object.freeze({
    acceleration: "#4fc3f7",
    speed: "#ffd166",
    roll: "#b39ddb",
    pitch: "#81c784",
    cursor: "#ff6b6b",
    peak: "#ff6b6b",
    stillness: "#9dcaff",
    grid: "#34425f",
    text: "#c0c9d8",
  });

  function initialize(document, sequenceModule, browser, retryQueueModule) {
    const requiredElements = [
      "traceScenario",
      "traceDescription",
      "traceLabel",
      "traceEventMarkers",
      "playTraceBtn",
      "pauseTraceBtn",
      "downloadTraceBtn",
      "analyzeTraceBtn",
      "tracePosition",
      "traceStatus",
      "sequenceAnalysisStatus",
      "sequenceAnalysisFeatures",
      "accelerationChart",
      "speedChart",
      "orientationChart",
      "sampleTime",
      "sampleAcceleration",
      "sampleSpeed",
      "sampleOrientation",
    ];
    const elements = Object.fromEntries(requiredElements.map((id) => [
      id,
      document.getElementById(id),
    ]));
    const missingElement = requiredElements.find((id) => !elements[id]);
    if (missingElement) throw new Error(`Trace replay page is missing #${missingElement}`);
    if (!sequenceModule?.generateSequence || !sequenceModule?.SEQUENCE_SCENARIOS) {
      throw new Error("Synthetic sequence generator is unavailable");
    }
    if (!retryQueueModule?.createSequenceRetryQueue) {
      throw new Error("In-memory sequence retry queue is unavailable");
    }

    let activeTrace;
    let animationFrame = null;
    let playbackStartedAt = 0;
    let playbackStartIndex = 0;
    const retryQueue = retryQueueModule.createSequenceRetryQueue({
      fetchImpl: (...args) => browser.fetch(...args),
      sequenceModule,
      browser,
      onState: ({ type, scenarioId, result, pendingCount }) => {
        if (type === "sent") {
          elements.sequenceAnalysisStatus.textContent =
            `${scenarioId}: ${result.analysis.pattern} · synthetic pattern only · no dispatch`;
          elements.sequenceAnalysisFeatures.textContent = result.analysis.features
            ? JSON.stringify(result.analysis.features, null, 2)
            : "Insufficient temporal context for feature summary.";
        } else if (type === "queued") {
          elements.sequenceAnalysisStatus.textContent =
            `${scenarioId}: local analysis unavailable; queued temporarily in page memory (${pendingCount} pending).`;
          elements.sequenceAnalysisFeatures.textContent =
            "The synthetic trace will be retried when connectivity returns. It is not saved across page reloads.";
        } else {
          elements.sequenceAnalysisStatus.textContent =
            `${scenarioId}: local API rejected the request; no result was produced.`;
          elements.sequenceAnalysisFeatures.textContent = "No result.";
        }
      },
    });
    retryQueue.attach(browser);

    for (const [scenarioId, scenario] of Object.entries(sequenceModule.SEQUENCE_SCENARIOS)) {
      const option = document.createElement("option");
      option.value = scenarioId;
      option.textContent = `${scenario.category.replaceAll("_", " ")} — ${scenario.label}`;
      elements.traceScenario.append(option);
    }

    function createSvgElement(tagName, attributes = {}) {
      const element = document.createElementNS(SVG_NAMESPACE, tagName);
      for (const [name, value] of Object.entries(attributes)) {
        element.setAttribute(name, String(value));
      }
      return element;
    }

    function drawText(svg, x, y, text, anchor = "middle") {
      const element = createSvgElement("text", {
        x,
        y,
        "text-anchor": anchor,
        class: "chart-axis-label",
      });
      element.textContent = text;
      svg.append(element);
    }

    function drawPlot(svg, series, unit, highlightedIndex, peakIndex, stillnessWindow) {
      svg.replaceChildren();
      const allValues = series.flatMap(({ values }) => values);
      const rawMinimum = Math.min(...allValues);
      const rawMaximum = Math.max(...allValues);
      const rawRange = rawMaximum - rawMinimum || 1;
      const minimum = rawMinimum >= 0
        ? Math.max(0, rawMinimum - rawRange * 0.08)
        : rawMinimum - rawRange * 0.08;
      const maximum = rawMaximum + rawRange * 0.08;
      const plotWidth = CHART.width - CHART.left - CHART.right;
      const plotHeight = CHART.height - CHART.top - CHART.bottom;
      const count = activeTrace.samples.length;
      const totalSeconds = activeTrace.samples[count - 1].time_ms / 1000;
      const pointX = (index) => CHART.left + (index / Math.max(1, count - 1)) * plotWidth;
      const pointY = (value) => CHART.top + ((maximum - value) / (maximum - minimum)) * plotHeight;

      if (stillnessWindow) {
        svg.append(createSvgElement("rect", {
          x: pointX(stillnessWindow.startIndex),
          y: CHART.top,
          width: Math.max(1, pointX(stillnessWindow.endIndex) - pointX(stillnessWindow.startIndex)),
          height: plotHeight,
          fill: COLORS.stillness,
          "fill-opacity": 0.16,
          class: "post-peak-stillness-window",
        }));
      }

      for (let tick = 0; tick <= CHART.verticalTicks; tick++) {
        const ratio = tick / CHART.verticalTicks;
        const y = CHART.top + ratio * plotHeight;
        svg.append(createSvgElement("line", {
          x1: CHART.left,
          x2: CHART.width - CHART.right,
          y1: y,
          y2: y,
          class: "chart-grid",
        }));
        const value = maximum - ratio * (maximum - minimum);
        drawText(svg, CHART.left - 8, y + 4, value.toFixed(value >= 10 ? 0 : 1), "end");
      }

      for (let tick = 0; tick <= CHART.horizontalTicks; tick++) {
        const ratio = tick / CHART.horizontalTicks;
        const x = CHART.left + ratio * plotWidth;
        svg.append(createSvgElement("line", {
          x1: x,
          x2: x,
          y1: CHART.top,
          y2: CHART.height - CHART.bottom,
          class: "chart-grid",
        }));
        drawText(svg, x, CHART.height - 10, `${(ratio * totalSeconds).toFixed(1)}s`);
      }

      svg.append(createSvgElement("line", {
        x1: CHART.left,
        x2: CHART.width - CHART.right,
        y1: CHART.height - CHART.bottom,
        y2: CHART.height - CHART.bottom,
        class: "chart-axis",
      }));

      for (const { key, values, color } of series) {
        const path = values.map((value, index) =>
          `${index === 0 ? "M" : "L"}${pointX(index).toFixed(2)},${pointY(value).toFixed(2)}`,
        ).join(" ");
        svg.append(createSvgElement("path", {
          d: path,
          fill: "none",
          stroke: color,
          "stroke-width": 2,
          "stroke-linejoin": "round",
          "stroke-linecap": "round",
          class: `trace-series trace-series-${key}`,
        }));
      }

      const peakX = pointX(peakIndex);
      svg.append(createSvgElement("line", {
        x1: peakX,
        x2: peakX,
        y1: CHART.top,
        y2: CHART.height - CHART.bottom,
        stroke: COLORS.peak,
        "stroke-width": 2,
        "stroke-dasharray": "5 3",
        class: "trace-peak-marker",
      }));
      if (series.some(({ key }) => key === "acceleration")) {
        svg.append(createSvgElement("circle", {
          cx: peakX,
          cy: pointY(series[0].values[peakIndex]),
          r: 5,
          fill: COLORS.peak,
          class: "trace-peak-point",
        }));
      }

      const cursorIndex = Math.max(0, Math.min(count - 1, highlightedIndex));
      const cursorX = pointX(cursorIndex);
      svg.append(createSvgElement("line", {
        x1: cursorX,
        x2: cursorX,
        y1: CHART.top,
        y2: CHART.height - CHART.bottom,
        stroke: COLORS.cursor,
        "stroke-width": 2,
        class: "trace-cursor",
      }));
      svg.dataset.unit = unit;
    }

    function updateSample(index) {
      const sampleIndex = Math.max(0, Math.min(activeTrace.samples.length - 1, Number(index)));
      const sample = activeTrace.samples[sampleIndex];
      const accelerationMagnitude = Math.hypot(
        sample.acceleration_mps2.x,
        sample.acceleration_mps2.y,
        sample.acceleration_mps2.z,
      );
      const acceleration = activeTrace.samples.map(({ acceleration_mps2 }) =>
        Math.hypot(acceleration_mps2.x, acceleration_mps2.y, acceleration_mps2.z),
      );
      const speed = activeTrace.samples.map(({ speed_kph }) => speed_kph);
      const roll = activeTrace.samples.map(({ orientation_degrees }) => orientation_degrees.roll);
      const pitch = activeTrace.samples.map(({ orientation_degrees }) => orientation_degrees.pitch);
      const peakIndex = acceleration.reduce(
        (peak, value, index) => value > acceleration[peak] ? index : peak,
        0,
      );
      let stillnessStartIndex = -1;
      for (let index = peakIndex + 1; index < speed.length; index++) {
        if (speed[index] <= 5) {
          stillnessStartIndex = index;
          break;
        }
      }
      const stillnessWindow = stillnessStartIndex >= 0
        ? { startIndex: stillnessStartIndex, endIndex: speed.length - 1 }
        : null;

      elements.tracePosition.value = String(sampleIndex);
      elements.sampleTime.textContent = `${(sample.time_ms / 1000).toFixed(2)} s (sample ${sampleIndex + 1}/${activeTrace.samples.length})`;
      elements.sampleAcceleration.textContent = `${sample.acceleration_mps2.x.toFixed(2)}, ${sample.acceleration_mps2.y.toFixed(2)}, ${sample.acceleration_mps2.z.toFixed(2)} m/s² · magnitude ${accelerationMagnitude.toFixed(2)}`;
      elements.sampleSpeed.textContent = `${sample.speed_kph.toFixed(2)} km/h`;
      elements.sampleOrientation.textContent = `${sample.orientation_degrees.roll.toFixed(1)}° / ${sample.orientation_degrees.pitch.toFixed(1)}° / ${sample.orientation_degrees.yaw.toFixed(1)}°`;
      elements.traceEventMarkers.textContent =
        `Peak impact marker: ${(activeTrace.samples[peakIndex].time_ms / 1000).toFixed(2)} s` +
        (stillnessWindow
          ? ` · post-peak low-speed window (≤5 km/h): ${(activeTrace.samples[stillnessWindow.startIndex].time_ms / 1000).toFixed(2)}–${(activeTrace.samples[stillnessWindow.endIndex].time_ms / 1000).toFixed(2)} s`
          : " · no post-peak low-speed window (≤5 km/h)");

      drawPlot(elements.accelerationChart, [
        { key: "acceleration", values: acceleration, color: COLORS.acceleration },
      ], "m/s²", sampleIndex, peakIndex, stillnessWindow);
      drawPlot(elements.speedChart, [
        { key: "speed", values: speed, color: COLORS.speed },
      ], "km/h", sampleIndex, peakIndex, stillnessWindow);
      drawPlot(elements.orientationChart, [
        { key: "roll", values: roll, color: COLORS.roll },
        { key: "pitch", values: pitch, color: COLORS.pitch },
      ], "degrees", sampleIndex, peakIndex, stillnessWindow);
    }

    function stopPlayback() {
      if (animationFrame !== null) browser.cancelAnimationFrame(animationFrame);
      animationFrame = null;
      elements.playTraceBtn.disabled = false;
      elements.pauseTraceBtn.disabled = true;
    }

    function advancePlayback(now) {
      const elapsedSeconds = (now - playbackStartedAt) / 1000;
      const nextIndex = Math.floor(
        playbackStartIndex + elapsedSeconds * activeTrace.sample_rate_hz,
      );
      if (nextIndex >= activeTrace.samples.length - 1) {
        updateSample(activeTrace.samples.length - 1);
        stopPlayback();
        elements.traceStatus.textContent = "Replay complete — synthetic data only; no analysis was run.";
        return;
      }
      updateSample(nextIndex);
      animationFrame = browser.requestAnimationFrame(advancePlayback);
    }

    function loadScenario(scenarioId) {
      stopPlayback();
      activeTrace = sequenceModule.generateSequence(scenarioId);
      elements.traceDescription.textContent = activeTrace.description;
      elements.traceLabel.textContent = `Synthetic label: ${activeTrace.scenario_label} · ${activeTrace.category.replaceAll("_", " ")} · seed ${activeTrace.seed}`;
      elements.tracePosition.max = String(activeTrace.samples.length - 1);
      updateSample(0);
      elements.traceStatus.textContent = `Ready — ${activeTrace.samples.length} generated samples at ${activeTrace.sample_rate_hz} Hz. No analysis was run.`;
    }

    elements.traceScenario.onchange = () => loadScenario(elements.traceScenario.value);
    elements.tracePosition.oninput = () => {
      stopPlayback();
      updateSample(elements.tracePosition.value);
      elements.traceStatus.textContent = "Paused at selected sample — descriptive trace only.";
    };
    elements.playTraceBtn.onclick = () => {
      if (animationFrame !== null) return;
      if (Number(elements.tracePosition.value) >= activeTrace.samples.length - 1) {
        updateSample(0);
      }
      playbackStartIndex = Number(elements.tracePosition.value);
      playbackStartedAt = browser.performance.now();
      elements.playTraceBtn.disabled = true;
      elements.pauseTraceBtn.disabled = false;
      elements.traceStatus.textContent = "Replaying synthetic trace — no event classification is running.";
      animationFrame = browser.requestAnimationFrame(advancePlayback);
    };
    elements.pauseTraceBtn.onclick = () => {
      stopPlayback();
      elements.traceStatus.textContent = "Replay paused — descriptive trace only.";
    };
    elements.downloadTraceBtn.onclick = () => {
      const blob = new Blob([JSON.stringify(activeTrace, null, 2)], {
        type: "application/json",
      });
      const url = browser.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${activeTrace.scenario_id}-synthetic-sequence.json`;
      anchor.click();
      setTimeout(() => browser.URL.revokeObjectURL(url), 1000);
      elements.traceStatus.textContent = "Downloaded generated synthetic JSON locally.";
    };
    elements.analyzeTraceBtn.onclick = async () => {
      const submittedScenario = activeTrace.scenario_id;
      elements.analyzeTraceBtn.disabled = true;
      elements.sequenceAnalysisStatus.textContent = `Sending ${submittedScenario} synthetic trace to the local pattern inspector…`;
      elements.sequenceAnalysisFeatures.textContent = "Waiting for a local response.";
      try {
        const submission = await retryQueue.submit(activeTrace);
        if (submission.status === "full") {
          elements.sequenceAnalysisStatus.textContent =
            "The in-memory retry queue is full; this trace was not submitted or saved.";
          elements.sequenceAnalysisFeatures.textContent = "No result.";
        }
      } catch {
        elements.sequenceAnalysisStatus.textContent =
          "Sequence analysis rejected this payload — no result was produced and nothing was sent.";
        elements.sequenceAnalysisFeatures.textContent = "No result.";
      } finally {
        elements.analyzeTraceBtn.disabled = false;
      }
    };

    elements.traceScenario.value = Object.keys(sequenceModule.SEQUENCE_SCENARIOS)[0];
    loadScenario(elements.traceScenario.value);
  }

  return Object.freeze({ initialize });
}));
