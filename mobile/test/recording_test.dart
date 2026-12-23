import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:sensors_plus/sensors_plus.dart';
import 'package:vibriq/models/recording.dart';
import 'package:vibriq/services/sensor_service.dart';

void main() {
  test('encodes one JSON object per line, gzipped', () {
    final recording = Recording(const [
      Sample(0, 0.1, -0.2, 9.81),
      Sample(0.01, 0.3, 0, 9.79),
    ]);

    final lines = utf8.decode(gzip.decode(recording.encode())).split('\n');

    expect(lines.map(jsonDecode), [
      {'t': 0.0, 'ax': 0.1, 'ay': -0.2, 'az': 9.81},
      {'t': 0.01, 'ax': 0.3, 'ay': 0.0, 'az': 9.79},
    ]);
  });

  test('recording ids are 128-bit hex and differ', () {
    final ids = {for (var i = 0; i < 50; i++) Recording(const []).id};
    expect(ids, hasLength(50));
    expect(ids, everyElement(matches(RegExp(r'^[0-9a-f]{32}$'))));
  });

  test('uses sensor timestamps, so uneven delivery does not matter', () async {
    final events = StreamController<AccelerometerEvent>();
    final service = SensorService(openStream: () => events.stream);
    final start = DateTime.utc(2026);
    service.start(onError: (_) {});

    // All readings arrive at once but were taken 16.667 ms apart.
    for (var i = 0; i <= 60; i++) {
      final time = start.add(Duration(microseconds: i * 16667));
      events.add(AccelerometerEvent(0, 0, 9.81, time));
    }
    await pumpEventQueue();
    final recording = service.stop();

    expect(recording.recordedAt, start);
    expect(recording.samples.first.t, 0);
    expect(recording.samples[1].t, 0.016667);
    expect(recording.sampleRateHz, closeTo(60, 0.01));
  });

  test('a new recording does not contain earlier samples', () async {
    final events = StreamController<AccelerometerEvent>.broadcast();
    final service = SensorService(openStream: () => events.stream);
    Future<Recording> record(int count) async {
      service.start(onError: (_) {});
      for (var i = 0; i < count; i++) {
        events.add(AccelerometerEvent(0, 0, 9.81, DateTime.utc(2026)));
      }
      await pumpEventQueue();
      return service.stop();
    }

    final first = await record(5);
    final second = await record(2);

    expect(first.samples, hasLength(5));
    expect(second.samples, hasLength(2));
    expect(second.sampleRateHz, isNull);
  });
}
