# Synthetic time-series simulator

The sequence simulator is a research-preparation tool, separate from the version-1 snapshot analysis API. It generates reproducible synthetic traces; it does not collect device data or contact Gemini. A separate local endpoint offers a transparent, unvalidated pattern heuristic over these synthetic traces only.

Run all six fixed scenarios or select one:

```sh
npm run simulate:sequences
npm run simulate:sequences -- potholeBraking
npm run inspect:sequences
npm run inspect:sequences -- stagedImpact
```

By default, each trace is 10 seconds at 10 Hz (100 samples). The generator accepts 10–50 Hz and 1–30 second windows through its JavaScript API, and uses a fixed per-scenario seed. A different seed produces another deterministic trace. Output is JSON with its own `sequence_format: "rakshak.synthetic-sensor-sequence"` and `format_version: 1`; it is not the backend's `schema_version: 1` input. `POST /analyze` rejects these sequence objects; the separate `POST /analyze-sequence` endpoint accepts only the strict simulated sequence format, enforces a 256 KB body limit and rate limit, and never invokes Gemini.

Each trace contains sample offsets, a synthetic three-axis acceleration vector, simulated speed, and randomized Euler orientation. The model adds seeded Gaussian noise with illustrative standard deviations of 0.12 m/s², 0.18 km/h, and 0.4 degrees. Acceleration is a constructed, gravity-excluded signal in the randomized device frame; speed is not GPS. Scenarios cover steady movement, hard braking, pothole, pothole during braking, phone drop, and a staged impact challenge with constructed speed loss and persistent orientation change.

**These parameters are invented test inputs, not measured sensor characteristics or a physical model.** They are not calibrated to a phone, vehicle, mounting position, road surface, or human event. Scenario labels are assigned by construction, not independent human annotation. The generator is not used by `validate-scenarios.js`, does not count as additional labeled negatives or positives, and provides no evidence of false-positive rate, recall, precision, or safety. Do not tune production thresholds to improve results on these traces.

The inspector reports descriptive values only: peak baseline-subtracted acceleration and its time, peak jerk and its time, initial/final speed, total speed change, and initial-to-final orientation change. To reduce dependence on phone mounting angle, each acceleration vector is rotated from the device frame using its supplied Euler orientation into a common world frame. A component-wise median of the first second is removed as a baseline before peak acceleration and jerk are measured. Relative orientation change uses the angle of the rotation between the first sample's orientation and each sample, with persistent change summarized by the median of the final two seconds. This is invariant to a fixed mounting rotation when orientation conventions are consistent. The acceleration baseline assumes a sufficiently quiet first second; it is not a validated gravity estimator, and sensor-fusion/mount errors may remain.

The separate sequence classifier reports a pattern label and descriptive temporal features. It distinguishes the six constructed fixtures using baseline-subtracted peak acceleration, jerk, start-to-tail speed drop, post-peak low-speed fraction, and transient versus persistent orientation change. It accepts only the generated profiles' fixed metadata, a strict sample schema, 10–50 Hz, 1–30 seconds, and `is_simulated: true`; free-form scenario metadata is rejected. Windows shorter than 8 seconds return `insufficient_context`; all classifications explicitly say they are not crash, injury, severity, or dispatch determinations. The rules and randomized-seed tests are synthetic regression checks, not independent evaluation.

Open `../frontend/trace-replay.html` in a browser to inspect synthetic acceleration, simulated-speed, and orientation timelines. The aligned SVG plots mark the peak-acceleration sample and any subsequent low-speed window (at or below 5 km/h). The replay page runs the shared generator locally, supports scenario selection, playback, sample scrubbing, and downloading the generated JSON. Its explicit **Analyze synthetic pattern locally** button sends the selected simulated fixture to `POST /analyze-sequence`; no analysis is sent while merely replaying. If the local API cannot be reached, up to eight generated traces are held only in page memory and retried on the browser's `online` event. They are not written to localStorage or IndexedDB and are lost on reload. It never reads physical sensors or GPS, invokes the snapshot detector, or runs a severity assessment.

Do not adapt this generator to read physical sensors, GPS, or participant traces. Public or participant data must not be relabeled as synthetic or sent to the current endpoint. Any real-data protocol requires prior faculty and institutional review, and any future ingestion format must be separately reviewed and versioned. No public dataset adapter or real-hardware false-positive benchmark is currently implemented.
