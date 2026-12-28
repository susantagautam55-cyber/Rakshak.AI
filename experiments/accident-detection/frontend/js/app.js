const { createSample } = window.RakshakDemoMonitor;
const { startCountdown } = window.RakshakDemoCountdown;
const idle = document.getElementById("idle");
const countdown = document.getElementById("countdown");
const emergency = document.getElementById("emergency");

const scenarioSelect = document.getElementById("scenarioSelect");
const scenarioDescription = document.getElementById("scenarioDescription");
const startMonitorBtn = document.getElementById("startMonitorBtn");
const stopMonitorBtn = document.getElementById("stopMonitorBtn");
const simulateBtn = document.getElementById("simulateBtn");
const cancelSimulationBtn = document.getElementById("cancelSimulationBtn");
const analyzeNowBtn = document.getElementById("analyzeNowBtn");
const resetBtn = document.getElementById("resetBtn");

const statusText = document.getElementById("statusText");
const monitorState = document.getElementById("monitorState");
const sampleCount = document.getElementById("sampleCount");
const accelerationReading = document.getElementById("accelerationReading");
const speedReading = document.getElementById("speedReading");
const tiltReading = document.getElementById("tiltReading");
const timerEl = document.getElementById("timer");
const emergencyStatus = document.getElementById("emergencyStatus");
const timeline = document.getElementById("timeline");
const resultLog = document.getElementById("resultLog");

let timer = 10;
let activeCountdown = null;
let monitorInterval;
let monitoringActive = false;
let sampleSequence = 0;
let silent = false;

const SCENARIOS = {
  collision: {
    description: "Strong impact, abrupt speed loss, and high tilt.",
    sourceId: "simulation:collision",
    accelerationX: 170.63571,
    previousSpeed: 88,
    speed: 8,
    tilt: 68
  },
  hardBrake: {
    description: "Hard braking without strong impact or high tilt.",
    sourceId: "simulation:hard-brake",
    accelerationX: 17.65197,
    previousSpeed: 90,
    speed: 28,
    tilt: 3
  },
  sensorDrop: {
    description: "Large impact while the vehicle is stationary in this generated scenario.",
    sourceId: "simulation:sensor-drop",
    accelerationX: 178.48103,
    previousSpeed: 0,
    speed: 0,
    tilt: 87
  },
  pothole: {
    description: "Moderate bump with little speed change or tilt.",
    sourceId: "simulation:pothole",
    accelerationX: 62.76256,
    previousSpeed: 45,
    speed: 43,
    tilt: 7
  }
};

scenarioSelect.onchange = () => {
  if (!Object.hasOwn(SCENARIOS, scenarioSelect.value)) return;
  scenarioDescription.textContent = SCENARIOS[scenarioSelect.value].description;
};

function updateDemoSample() {
  const sample = createSample(sampleSequence);
  sampleSequence++;
  sampleCount.textContent = String(sample.sequence);
  accelerationReading.textContent = `${sample.accelerationG.toFixed(2)} g`;
  speedReading.textContent = `${sample.speedKph.toFixed(1)} km/h`;
  tiltReading.textContent = `${sample.tiltDegrees.toFixed(1)}°`;
}

startMonitorBtn.onclick = () => {
  if (monitoringActive) return;
  monitoringActive = true;
  startMonitorBtn.disabled = true;
  stopMonitorBtn.disabled = false;
  simulateBtn.disabled = false;
  simulateBtn.textContent = "Run selected event";
  statusText.textContent = "Monitoring preview active";
  monitorState.textContent = "Active. Displaying generated sensor readings.";
  updateDemoSample();
  monitorInterval = setInterval(updateDemoSample, 1000);
};

stopMonitorBtn.onclick = () => {
  if (!monitoringActive) return;
  monitoringActive = false;
  clearInterval(monitorInterval);
  activeCountdown?.cancel();
  activeCountdown = null;
  startMonitorBtn.disabled = false;
  stopMonitorBtn.disabled = true;
  simulateBtn.disabled = true;
  simulateBtn.textContent = "Start monitoring to enable event preview";
  monitorState.textContent = "Stopped. No device readings are being collected.";
  statusText.textContent = "Demo monitoring stopped";
  show(idle);
};

function show(screen) {
  idle.classList.add("hidden");
  countdown.classList.add("hidden");
  emergency.classList.add("hidden");
  screen.classList.remove("hidden");
}

function speak(text) {
  if (silent || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.95;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

function vibrate(pattern) {
  if ("vibrate" in navigator) navigator.vibrate(pattern);
}

simulateBtn.onclick = () => {
  if (!monitoringActive) return;
  activeCountdown?.cancel();
  timer = 10;
  timerEl.textContent = timer;
  statusText.textContent = "Running the incident sequence preview";
  show(countdown);

  speak("This is a generated sensor preview. You can cancel or run the local assessment.");
  vibrate([200,100,200]);

  activeCountdown = startCountdown({
    seconds: timer,
    onTick: (remaining) => {
      timer = remaining;
      timerEl.textContent = timer;
      if (timer === 5) {
        speak("Five seconds remain in the sequence. You can still cancel.");
      }
    },
    onComplete: () => {
      activeCountdown = null;
      speak("Sequence complete. Starting the local assessment.");
      sendData();
    },
  });
};

cancelSimulationBtn.onclick = () => {
  activeCountdown?.cancel();
  activeCountdown = null;
  statusText.textContent = monitoringActive ? "Event sequence cancelled. Monitoring remains active." : "Sequence cancelled";
  vibrate([100]);
  show(idle);
};

analyzeNowBtn.onclick = () => {
  activeCountdown?.cancel();
  activeCountdown = null;
  sendData();
};

resetBtn.onclick = () => {
  activeCountdown?.cancel();
  activeCountdown = null;
  statusText.textContent = monitoringActive ? "Monitoring preview active" : "Ready to start a sensor preview";
  show(idle);
};

async function sendData() {
  if (!monitoringActive) return;
  if (!Object.hasOwn(SCENARIOS, scenarioSelect.value)) return;

  analyzeNowBtn.disabled = true;
  show(emergency);
  vibrate([500]);
  emergencyStatus.textContent = "Reviewing generated readings. No services will be contacted.";

  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 10000) : null;

  try {
    const scenario = SCENARIOS[scenarioSelect.value];
    const res = await fetch("http://localhost:3000/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller ? controller.signal : undefined,
      body: JSON.stringify({
        schema_version: 1,
        timestamp: new Date().toISOString(),
        acceleration_mps2: { x: scenario.accelerationX, y: 0, z: 0 },
        previous_speed_kph: scenario.previousSpeed,
        speed_kph: scenario.speed,
        tilt_degrees: scenario.tilt,
        source_id: scenario.sourceId,
        is_simulated: true
      })
    });

    if (!res.ok) throw new Error(`Analysis failed (${res.status})`);
    const { analysis, safety } = await res.json();

    if (
      !analysis ||
      !safety ||
      safety.automatedDispatch !== false ||
      safety.notificationSent !== false ||
      (safety.confidenceContext !== undefined && safety.confidenceContext !== "demonstration_only")
    ) {
      throw new Error("Analysis response failed safety verification");
    }

    const confidenceText = Number.isFinite(analysis.confidence)
      ? `${Math.round(analysis.confidence * 100)}%`
      : "N/A";

    emergencyStatus.textContent = `Assessment result: ${analysis.severity}. No services were contacted.`;
    timeline.textContent = "Generated sensor event. Assessment complete. No emergency services were contacted.";
    resultLog.textContent = [
      `Reasoning: ${analysis.reasoning}`,
      `Next step: ${analysis.recommendedAction}`,
      `Confidence: ${confidenceText} (${safety.confidenceNote})`,
      `Analysis source: ${analysis.source}`,
      "No alert was sent or dispatched."
    ].join("\n\n");

  } catch {
    emergencyStatus.textContent = "Analysis service unavailable. No services were contacted.";
    timeline.textContent = "The sequence could not be analyzed. No emergency services were contacted.";
    resultLog.textContent = "This workspace is not an emergency service. Contact your local emergency number if you need help.";
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
    analyzeNowBtn.disabled = false;
  }
}