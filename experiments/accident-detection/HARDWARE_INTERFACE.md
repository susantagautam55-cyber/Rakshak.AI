# Accident-detection hardware interface (draft)

**Status:** No physical hardware is supported. The current backend accepts only version 1 simulated readings. Sampling rates and device identifiers are intentionally unspecified until hardware, mounting, environment, and validation needs are selected.

## Monitoring boundary and future direction

The browser walkthrough has an explicit start/stop control for a synthetic signal. It does not read hardware sensors, detect events in the signal, or send periodic data to the backend. A user must explicitly start one selected scenario before its sample is analyzed.

If physical sensing is explored later, it should run in a permissioned mobile or embedded device service with an explicit user-controlled active state; the browser should remain a display and consent surface, not a background sensor daemon. Define sampling, buffering, battery, privacy, and interruption behavior only after selecting hardware and completing safety review. The current endpoint must not be used for real readings.

## Version 1 simulated reading

The backend validates this JSON shape before analysis:

```json
{
  "schema_version": 1,
  "timestamp": "2026-01-01T00:00:00.000Z",
  "acceleration_mps2": { "x": 170.63571, "y": 0, "z": 0 },
  "previous_speed_kph": 88,
  "speed_kph": 8,
  "tilt_degrees": 68,
  "source_id": "simulation:collision",
  "is_simulated": true
}
```

`acceleration_mps2` is a three-axis acceleration vector; the demo derives a magnitude in g for its heuristic. Speed and tilt values in the fixtures are synthetic. `source_id` is a demo identifier, not a person or device identity. The endpoint rejects readings unless `schema_version` is `1` and `is_simulated` is `true`.

## Candidate inputs for future research

- **Three-axis accelerometer / IMU:** Candidate for acceleration; orientation and tilt estimation may require an IMU and calibration.
- **GPS or another speed source:** A possible source for movement context. Location is not part of the current sensor schema or analysis request.
- **Tilt/orientation:** May be estimated from an IMU, with limitations during rapid movement.

No sample frequency, accuracy, mounting position, calibration, connectivity, or battery requirements have been validated. Do not connect real hardware to the current endpoint. A future hardware schema should use a new version and be reviewed independently before any field test.
