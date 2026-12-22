import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sensors_plus/sensors_plus.dart';
import 'package:vibriq/main.dart';
import 'package:vibriq/services/api_client.dart';
import 'package:vibriq/services/capture_controller.dart';
import 'package:vibriq/services/sensor_service.dart';
import 'package:vibriq/services/session_controller.dart';
import 'package:vibriq/services/upload_service.dart';

void main() {
  late StreamController<AccelerometerEvent> events;
  late int uploads;

  Future<void> pumpApp(
    WidgetTester tester,
    Map<String, Object?> outcome, {
    int uploadStatus = 200,
  }) async {
    uploads = 0;
    // Created here so that it runs on the test's fake clock.
    events = StreamController<AccelerometerEvent>();
    // A phone's width, and tall enough to show the whole page without scrolling.
    tester.view.physicalSize = const Size(411, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final client = MockClient((request) async {
      final body = switch (request.url.path) {
        '/api/sites' => [
          {
            'id': 'test-rig',
            'name': 'Test Rig',
            'location': 'Workshop',
            'role': 'operator',
          },
        ],
        _ => {
          'id': 'abc',
          ...request.method == 'POST' ? {'status': 'processing'} : outcome,
        },
      };
      final isUpload = request.url.path.endsWith('/recordings');
      if (isUpload) uploads++;
      return http.Response(jsonEncode(body), isUpload ? uploadStatus : 200);
    });
    FlutterSecureStorage.setMockInitialValues({'session_token': 'token'});
    final api = ApiClient(apiBase: 'https://example.test', client: client);
    await tester.pumpWidget(
      VibriQApp(
        session: SessionController(api: api),
        createController: (sites) => CaptureController(
          sites: sites,
          sensor: SensorService(openStream: () => events.stream),
          uploader: UploadService(api),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
  }

  Future<void> captureFor(WidgetTester tester, int seconds) async {
    await tester.tap(find.text('Start Capture'));
    await tester.pump();
    for (var i = 0; i < 100; i++) {
      final time = DateTime.utc(2026).add(Duration(milliseconds: i * 10));
      events.add(AccelerometerEvent(0, 0, 9.81, time));
    }
    for (var i = 0; i < seconds; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  }

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  }

  testWidgets('reports success only after the server confirms it', (
    tester,
  ) async {
    await pumpApp(tester, {'status': 'complete', 'peakFreqHz': 3.5});
    await captureFor(tester, 30);
    await tester.pump();
    expect(find.text('Analysing the recording…'), findsOneWidget);
    expect(find.text('Confirmed by the server'), findsNothing);

    await settle(tester);
    expect(find.text('Peak 3.50 Hz'), findsOneWidget);
    expect(find.text('Last rate 100.0 Hz'), findsOneWidget);
    expect(find.text('Confirmed by the server'), findsOneWidget);
  });

  testWidgets('shows why a recording was rejected', (tester) async {
    await pumpApp(tester, {'status': 'rejected', 'detail': 'Too short'});
    await captureFor(tester, 3);
    await tester.tap(find.text('Stop & Upload (27 s)'));
    await settle(tester);
    expect(find.text('Too short'), findsOneWidget);
    expect(find.text('No measurement'), findsOneWidget);
    expect(find.text('Start Capture'), findsOneWidget);
  });

  testWidgets('a cancelled recording is not uploaded', (tester) async {
    await pumpApp(tester, {});
    await captureFor(tester, 3);
    await tester.tap(find.text('Cancel'));
    await settle(tester);
    expect(events.hasListener, isFalse);
    expect(uploads, 0);
    expect(find.text('Start Capture'), findsOneWidget);
    expect(find.text('Cancel'), findsNothing);
  });

  testWidgets('leaving the app stops the recording and says so', (
    tester,
  ) async {
    await pumpApp(tester, {});
    await captureFor(tester, 3);
    for (final state in [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
    }
    await settle(tester);
    expect(events.hasListener, isFalse);
    expect(uploads, 0);
    expect(find.textContaining('left the screen'), findsOneWidget);
  });

  testWidgets('a session that ended during the recording leads to sign-in', (
    tester,
  ) async {
    await pumpApp(tester, {}, uploadStatus: 401);
    await captureFor(tester, 30);
    await settle(tester);
    expect(uploads, 1);
    expect(find.textContaining('session has ended'), findsOneWidget);
    expect(find.text('Start Capture'), findsNothing);
  });

  testWidgets('a missing accelerometer ends the capture', (tester) async {
    await pumpApp(tester, {});
    await tester.tap(find.text('Start Capture'));
    events.addError(Exception('no sensor'));
    await settle(tester);
    expect(find.textContaining('no usable accelerometer'), findsOneWidget);
  });
}
