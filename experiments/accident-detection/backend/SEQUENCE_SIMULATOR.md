# Synthetic time-series simulator

The sequence simulator is a research-preparation tool, separate from the live demo and current analysis API. It generates reproducible synthetic traces; it does not collect device data, contact Gemini, classify incidents, or change the version-1 snapshot analysis.

Run all six fixed scenarios or select one:

```sh
npm run simulate:sequences
npm run simulate:sequences -- potholeBraking
npm run inspect:sequences
npm run inspect:sequences -- stagedImpact
```

By default, each trace is 10 seconds at 10 Hz (100 samples). The generator accepts 10–50 Hz and 1–30 second windows through its JavaScript API, and uses a fixed per-scenario seed. A different seed produces another deterministic trace. Output is JSON with its own `sequence_format: "rakshak.synthetic-sensor-sequence"` and `format_version: 1`; it is not the backend's `schema_version: 1` input. The API intentionally rejects these sequence objects.

Each trace contains sample offsets, a synthetic three-axis acceleration vector, simulated speed, and randomized Euler orientation. The model adds seeded Gaussian noise with illustrative standard deviations of 0.12 m/s², 0.18 km/h, and 0.4 degrees. Acceleration is a constructed, gravity-excluded signal in the randomized device frame; speed is not GPS. Scenarios cover steady movement, hard braking, pothole, pothole during braking, phone drop, and a staged impact challenge with constructed speed loss and persistent orientation change.

**These parameters are invented test inputs, not measured sensor characteristics or a physical model.** They are not calibrated to a phone, vehicle, mounting position, road surface, or human event. Scenario labels are assigned by construction, not independent human annotation. The generator is not used by `validate-scenarios.js`, does not count as additional labeled negatives or positives, and provides no evidence of false-positive rate, recall, precision, or safety. Do not tune production thresholds to improve results on these traces.

The inspector reports descriptive values only: peak acceleration and its time, speed at the peak, initial/final speed, total speed change, and initial-to-final orientation change. It deliberately produces no severity, prediction, or performance metric.

Open `../frontend/trace-replay.html` in a browser to inspect synthetic acceleration, simulated-speed, and orientation timelines. The replay page runs the shared generator locally, supports scenario selection, playback, sample scrubbing, and downloading the generated JSON. It never reads physical sensors or GPS, calls the backend, or runs a detector.

Do not adapt this generator to read physical sensors, GPS, or participant traces. Any real-data protocol requires prior faculty and institutional review, and any future ingestion format must be separately reviewed and versioned.
