import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vibriq/main.dart';
import 'package:vibriq/services/api_client.dart';
import 'package:vibriq/services/capture_controller.dart';
import 'package:vibriq/services/sensor_service.dart';
import 'package:vibriq/services/session_controller.dart';
import 'package:vibriq/services/upload_service.dart';

void main() {
  const storage = FlutterSecureStorage();
  late List<http.Request> requests;

  /// What the backend answers, as a status and a body.
  late Map<String, (int, Object?)> replies;

  setUp(() {
    requests = [];
    replies = {
      'POST /api/auth/token': (200, {'token': 'new-token'}),
      'GET /api/sites': (
        200,
        [
          {
            'id': 'rig',
            'name': 'Test Rig',
            'location': 'Workshop',
            'role': 'operator',
          },
          {
            'id': 'tower',
            'name': 'Read-only Tower',
            'location': 'City',
            'role': 'viewer',
          },
        ],
      ),
      'DELETE /api/auth/session': (204, null),
    };
  });

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  }

  Future<void> pumpApp(WidgetTester tester, {String? stored}) async {
    tester.view.physicalSize = const Size(411, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    FlutterSecureStorage.setMockInitialValues({'session_token': ?stored});
    final client = MockClient((request) async {
      requests.add(request);
      final (code, body) =
          replies['${request.method} ${request.url.path}'] ?? (404, null);
      if (code == 0) throw http.ClientException('down');
      return http.Response(body == null ? '' : jsonEncode(body), code);
    });
    final api = ApiClient(apiBase: 'https://example.test', client: client);
    await tester.pumpWidget(
      VibriQApp(
        session: SessionController(api: api),
        createController: (sites) => CaptureController(
          sites: sites,
          sensor: SensorService(openStream: () => const Stream.empty()),
          uploader: UploadService(api),
        ),
      ),
    );
    await settle(tester);
  }

  Future<void> signIn(WidgetTester tester) async {
    await tester.enterText(find.byType(TextField).first, ' a@example.com ');
    await tester.enterText(find.byType(TextField).last, 'pass word ');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await settle(tester);
  }

  testWidgets('signs in, stores the token and offers only recordable sites', (
    tester,
  ) async {
    await pumpApp(tester);
    expect(requests, isEmpty);
    await signIn(tester);

    expect(jsonDecode(requests.first.body), {
      'email': 'a@example.com',
      'password': 'pass word ',
    });
    expect(requests.first.headers, isNot(contains('Authorization')));
    expect(requests.last.headers['Authorization'], 'Bearer new-token');
    expect(await storage.read(key: 'session_token'), 'new-token');
    expect(find.text('Start Capture'), findsOneWidget);
    expect(find.text('Read-only Tower'), findsNothing);
  });

  testWidgets('a wrong password is explained and sent only once', (
    tester,
  ) async {
    replies['POST /api/auth/token'] = (401, {'detail': 'Incorrect'});
    await pumpApp(tester);
    await signIn(tester);
    expect(find.text('The email or password is incorrect.'), findsOneWidget);
    expect(requests, hasLength(1));
    expect(await storage.read(key: 'session_token'), isNull);
  });

  testWidgets('a server fault during sign-in does not use up more attempts', (
    tester,
  ) async {
    replies['POST /api/auth/token'] = (503, null);
    await pumpApp(tester);
    await signIn(tester);
    expect(find.textContaining('returned an error (503)'), findsOneWidget);
    expect(requests, hasLength(1));
  });

  testWidgets('restores a stored session', (tester) async {
    await pumpApp(tester, stored: 'old-token');
    expect(find.text('Start Capture'), findsOneWidget);
    expect(requests.single.headers['Authorization'], 'Bearer old-token');
  });

  testWidgets('an expired session returns to sign-in and is forgotten', (
    tester,
  ) async {
    replies['GET /api/sites'] = (401, null);
    await pumpApp(tester, stored: 'old-token');
    expect(find.textContaining('session has ended'), findsOneWidget);
    expect(await storage.read(key: 'session_token'), isNull);
  });

  testWidgets('being offline keeps the session and offers another try', (
    tester,
  ) async {
    final sites = replies['GET /api/sites']!;
    replies['GET /api/sites'] = (0, null);
    await pumpApp(tester, stored: 'old-token');
    expect(find.text('The server could not be reached.'), findsOneWidget);
    expect(await storage.read(key: 'session_token'), 'old-token');

    replies['GET /api/sites'] = sites;
    await tester.tap(find.text('Try again'));
    await settle(tester);
    expect(find.text('Start Capture'), findsOneWidget);
  });

  testWidgets('an account that can only read is told so', (tester) async {
    replies['GET /api/sites'] = (200, <Object>[]);
    await pumpApp(tester, stored: 'old-token');
    expect(find.textContaining('cannot record at any site'), findsOneWidget);
  });

  testWidgets('signing out revokes the session and removes the token', (
    tester,
  ) async {
    await pumpApp(tester, stored: 'old-token');
    await tester.tap(find.byTooltip('Sign out'));
    await settle(tester);
    expect(requests.last.method, 'DELETE');
    expect(requests.last.headers['Authorization'], 'Bearer old-token');
    expect(await storage.read(key: 'session_token'), isNull);
    expect(find.text('Password'), findsOneWidget);
  });

  testWidgets('signing out offline removes the token and says what remains', (
    tester,
  ) async {
    replies['DELETE /api/auth/session'] = (0, null);
    await pumpApp(tester, stored: 'old-token');
    await tester.tap(find.byTooltip('Sign out'));
    await settle(tester);
    expect(await storage.read(key: 'session_token'), isNull);
    expect(find.textContaining('stays open until it expires'), findsOneWidget);
  });
}
