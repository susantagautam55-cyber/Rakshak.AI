(function exposeSequenceScenarios(root, factory) {
  const sequenceScenarios = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = sequenceScenarios;
  } else {
    root.RakshakSequenceScenarios = sequenceScenarios;
  }
}(typeof globalThis === "object" ? globalThis : this, () => {
"use strict";

const SEQUENCE_FORMAT = "rakshak.synthetic-sensor-sequence";
const FORMAT_VERSION = 1;
const DEFAULT_SAMPLE_RATE_HZ = 10;
const DEFAULT_DURATION_SECONDS = 10;
const ACCELERATION_NOISE_SIGMA_MPS2 = 0.12;
const SPEED_NOISE_SIGMA_KPH = 0.18;
const ORIENTATION_NOISE_SIGMA_DEGREES = 0.4;
const SEQUENCE_LIMITATIONS = "Illustrative synthetic trace only. Noise, orientation, speed, and event profiles are invented and are not calibrated to hardware or evidence of detection performance.";

const SEQUENCE_SCENARIOS = Object.freeze({
  normalMotion: {
    label: "negative",
    category: "normal_motion",
    description: "Steady synthetic movement with low-amplitude sensor noise.",
    baseSpeedKph: 42,
    seed: 104729,
  },
  hardBraking: {
    label: "negative",
    category: "hard_braking",
    description: "Sustained synthetic deceleration without a strong impact.",
    baseSpeedKph: 90,
    seed: 130363,
  },
  pothole: {
    label: "negative",
    category: "pothole",
    description: "Brief synthetic vertical impulses followed by continued movement.",
    baseSpeedKph: 45,
    seed: 155921,
  },
  potholeBraking: {
    label: "negative",
    category: "pothole_plus_braking",
    description: "A brief synthetic bump occurs during sustained deceleration.",
    baseSpeedKph: 60,
    seed: 181081,
  },
  phoneDrop: {
    label: "negative",
    category: "phone_drop",
    description: "Brief synthetic multi-axis motion and rotation while vehicle speed continues.",
    baseSpeedKph: 50,
    seed: 205759,
  },
  stagedImpact: {
    label: "challenge",
    category: "staged_impact_profile",
    description: "Constructed high-impact challenge profile with speed loss and persistent orientation change.",
    baseSpeedKph: 65,
    seed: 230003,
  },
});

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function createNormalRandom(random) {
  let spare;
  return () => {
    if (spare !== undefined) {
      const value = spare;
      spare = undefined;
      return value;
    }

    const first = Math.max(random(), Number.MIN_VALUE);
    const second = random();
    const magnitude = Math.sqrt(-2 * Math.log(first));
    const angle = 2 * Math.PI * second;
    spare = magnitude * Math.sin(angle);
    return magnitude * Math.cos(angle);
  };
}

function rotateToDeviceFrame(vector, orientation) {
  const roll = orientation.roll * Math.PI / 180;
  const pitch = orientation.pitch * Math.PI / 180;
  const yaw = orientation.yaw * Math.PI / 180;
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);

  const rotation = [
    [cy * cp, cy * sp * sr - sy * cr, cy * sp * cr + sy * sr],
    [sy * cp, sy * sp * sr + cy * cr, sy * sp * cr - cy * sr],
    [-sp, cp * sr, cp * cr],
  ];

  return rotation.map((row) =>
    row.reduce((sum, component, axis) => sum + component * vector[axis], 0),
  );
}

function samplePattern(timeSeconds, startSeconds, durationSeconds, pattern) {
  if (timeSeconds < startSeconds || timeSeconds >= startSeconds + durationSeconds) {
    return null;
  }
  const progress = (timeSeconds - startSeconds) / durationSeconds;
  const index = Math.min(pattern.length - 1, Math.round(progress * (pattern.length - 1)));
  return pattern[index];
}

function getEventProfile(scenarioId, timeSeconds) {
  const quiet = { acceleration: [0, 0, 0], speedKph: null, orientationChange: [0, 0, 0] };
  if (scenarioId === "hardBraking" && timeSeconds >= 3 && timeSeconds < 6) {
    return { ...quiet, acceleration: [-3.6, 0, 0] };
  }
  if (scenarioId === "pothole") {
    const impulse = samplePattern(timeSeconds, 4, 0.3, [
      [0, 0, 36],
      [0, 0, -24],
      [0, 0, 8],
    ]);
    if (impulse) return { ...quiet, acceleration: impulse };
  }
  if (scenarioId === "potholeBraking") {
    if (timeSeconds >= 3 && timeSeconds < 6) {
      quiet.acceleration[0] = -3.2;
    }
    const impulse = samplePattern(timeSeconds, 4.4, 0.3, [
        [0, 0, 42],
        [0, 0, -28],
        [0, 0, 10],
    ]);
    if (impulse) {
      return {
        ...quiet,
        acceleration: impulse.map((value, axis) => value + quiet.acceleration[axis]),
      };
    }
    return quiet;
  }
  if (scenarioId === "phoneDrop") {
    const sample = samplePattern(timeSeconds, 4.5, 0.3, [
      { acceleration: [14, -18, 52], orientationChange: [8, 24, 12] },
      { acceleration: [-28, 22, 30], orientationChange: [22, 48, 30] },
      { acceleration: [10, -5, -38], orientationChange: [0, 0, 0] },
    ]);
    if (sample) return sample;
  }
  if (scenarioId === "stagedImpact") {
    const impulse = samplePattern(timeSeconds, 5, 0.2, [
      [-105, 28, 92],
      [42, -18, -55],
    ]);
    if (impulse) {
      return {
        ...quiet,
        acceleration: impulse,
        orientationChange: [18, 54, 12],
      };
    }
    if (timeSeconds >= 5.2) {
      return {
        ...quiet,
        speedKph: Math.max(0, 45 - (timeSeconds - 5.2) * 45),
        orientationChange: [18, 54, 12],
      };
    }
  }
  return quiet;
}

function generateSequence(scenarioId, options = {}) {
  const scenario = SEQUENCE_SCENARIOS[scenarioId];
  if (!scenario) {
    throw new TypeError(`Unknown sequence scenario "${scenarioId}"`);
  }

  const sampleRateHz = options.sampleRateHz ?? DEFAULT_SAMPLE_RATE_HZ;
  const durationSeconds = options.durationSeconds ?? DEFAULT_DURATION_SECONDS;
  const seed = options.seed ?? scenario.seed;
  if (!Number.isSafeInteger(sampleRateHz) || sampleRateHz < 10 || sampleRateHz > 50) {
    throw new RangeError("sampleRateHz must be an integer from 10 to 50");
  }
  if (!Number.isSafeInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 30) {
    throw new RangeError("durationSeconds must be an integer from 1 to 30");
  }
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xFFFFFFFF) {
    throw new RangeError("seed must be an unsigned 32-bit integer");
  }

  const random = createRandom(seed);
  const normalRandom = createNormalRandom(random);
  const baseOrientation = {
    roll: (random() * 2 - 1) * 75,
    pitch: (random() * 2 - 1) * 60,
    yaw: random() * 360 - 180,
  };
  const sampleCount = sampleRateHz * durationSeconds;
  const samples = Array.from({ length: sampleCount }, (_, index) => {
    const timeSeconds = index / sampleRateHz;
    const event = getEventProfile(scenarioId, timeSeconds);
    const orientation = {
      roll: baseOrientation.roll + event.orientationChange[0],
      pitch: baseOrientation.pitch + event.orientationChange[1],
      yaw: baseOrientation.yaw + event.orientationChange[2],
    };
    const deviceAcceleration = rotateToDeviceFrame(event.acceleration, orientation);
    const elapsedAfterImpact = Math.max(0, timeSeconds - 5.2);
    const defaultSpeed = scenario.baseSpeedKph -
      (scenarioId === "hardBraking" ? Math.max(0, timeSeconds - 3) * 16.2 : 0) -
      (scenarioId === "potholeBraking" ? Math.max(0, timeSeconds - 3) * 14.4 : 0);
    const baseSpeed = event.speedKph ?? (
      scenarioId === "stagedImpact" && timeSeconds >= 5.2
        ? Math.max(0, scenario.baseSpeedKph - elapsedAfterImpact * 45)
        : defaultSpeed
    );

    return {
      time_ms: Math.round(timeSeconds * 1000),
      acceleration_mps2: {
        x: Number((deviceAcceleration[0] + normalRandom() * ACCELERATION_NOISE_SIGMA_MPS2).toFixed(4)),
        y: Number((deviceAcceleration[1] + normalRandom() * ACCELERATION_NOISE_SIGMA_MPS2).toFixed(4)),
        z: Number((deviceAcceleration[2] + normalRandom() * ACCELERATION_NOISE_SIGMA_MPS2).toFixed(4)),
      },
      speed_kph: Number(Math.max(0, baseSpeed + normalRandom() * SPEED_NOISE_SIGMA_KPH).toFixed(3)),
      orientation_degrees: {
        roll: Number((orientation.roll + normalRandom() * ORIENTATION_NOISE_SIGMA_DEGREES).toFixed(2)),
        pitch: Number((orientation.pitch + normalRandom() * ORIENTATION_NOISE_SIGMA_DEGREES).toFixed(2)),
        yaw: Number((orientation.yaw + normalRandom() * ORIENTATION_NOISE_SIGMA_DEGREES).toFixed(2)),
      },
    };
  });

  return {
    sequence_format: SEQUENCE_FORMAT,
    format_version: FORMAT_VERSION,
    is_simulated: true,
    scenario_id: scenarioId,
    scenario_label: scenario.label,
    category: scenario.category,
    description: scenario.description,
    seed,
    sample_rate_hz: sampleRateHz,
    duration_seconds: durationSeconds,
    samples,
    limitations: SEQUENCE_LIMITATIONS,
  };
}

function generateAllSequences(options = {}) {
  return Object.keys(SEQUENCE_SCENARIOS).map((scenarioId) =>
    generateSequence(scenarioId, options),
  );
}

return Object.freeze({
  DEFAULT_DURATION_SECONDS,
  DEFAULT_SAMPLE_RATE_HZ,
  FORMAT_VERSION,
  SEQUENCE_LIMITATIONS,
  SEQUENCE_FORMAT,
  SEQUENCE_SCENARIOS,
  generateAllSequences,
  generateSequence,
});
}));
