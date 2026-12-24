import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:fake_async/fake_async.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vibriq/models/processing_result.dart';
import 'package:vibriq/models/recording.dart';
import 'package:vibriq/services/api_client.dart';
import 'package:vibriq/services/upload_service.dart';

final recording = Recording(const [Sample(0, 0, 0, 9.81)]);

http.Response reply(String status, {int code = 200, String? detail}) =>
    http.Response(
      jsonEncode({'id': 'abc', 'status': status, 'detail': detail}),
      code,
    );

UploadService serviceWith(MockClientHandler handler) => UploadService(
  ApiClient(apiBase: 'https://example.test', client: MockClient(handler))
    ..token = 'session-token',
);

/// Runs [action] on a fake clock and returns its value or error.
Object? run(
  Future<Object?> Function() action, {
  Duration allow = const Duration(minutes: 5),
}) {
  Object? outcome;
  fakeAsync((async) {
    action().then((v) => outcome = v, onError: (Object e) => outcome = e);
    async.elapse(allow);
  });
  return outcome;
}

Matcher failsWith(String text) =>
    isA<ApiException>().having((e) => e.message, 'message', contains(text));

void main() {
  test('sends the session token, recording id and file to the site', () {
    late http.Request sent;
    final service = serviceWith((request) async {
      sent = request;
      return reply('processing', code: 202);
    });

    final result = run(() => service.upload(recording, 'test-rig'));

    expect((result! as ProcessingResult).id, 'abc');
    expect(
      sent.url.toString(),
      'https://example.test/api/sites/test-rig/recordings',
    );
    expect(sent.headers['Authorization'], 'Bearer session-token');
    final body = latin1.decode(sent.bodyBytes);
    expect(body, contains('name="recording_id"\r\n\r\n${recording.id}\r\n'));
    expect(body, contains('name="recorded_at"'));
    expect(body, contains(recording.recordedAt.toIso8601String()));
    expect(body, contains('name="file"; filename="recording.jsonl.gz"'));
  });

  test('retries a server error with the same recording id', () {
    final bodies = <String>[];
    final service = serviceWith((request) async {
      bodies.add(latin1.decode(request.bodyBytes));
      return bodies.length < 3
          ? http.Response('', 503)
          : reply('processing', code: 202);
    });

    final result = run(() => service.upload(recording, 'test-rig'));

    expect(result, isA<ProcessingResult>());
    expect(bodies, hasLength(3));
    expect(bodies, everyElement(contains(recording.id)));
  });

  test('gives up after three attempts', () {
    for (final (error, message) in [
      (const SocketException('down'), 'secure connection'),
      (http.ClientException('down'), 'could not be reached'),
    ]) {
      var attempts = 0;
      final service = serviceWith((_) async {
        attempts++;
        throw error;
      });
      expect(
        run(() => service.upload(recording, 'test-rig')),
        failsWith(message),
      );
      expect(attempts, 3);
    }
  });

  test('times out when the server never answers', () {
    final service = serviceWith((_) => Completer<http.Response>().future);
    expect(
      run(() => service.upload(recording, 'test-rig')),
      failsWith('did not respond'),
    );
  });

  test('does not retry a refused recording and shows the reason', () {
    var attempts = 0;
    final service = serviceWith((_) async {
      attempts++;
      return http.Response('{"detail": "No such site"}', 404);
    });
    expect(
      run(() => service.upload(recording, 'nowhere')),
      failsWith('No such site'),
    );
    expect(attempts, 1);
  });

  test('reports a success response that is not a result', () {
    final service = serviceWith((_) async => http.Response('<html>', 200));
    expect(
      run(() => service.upload(recording, 'test-rig')),
      failsWith('unexpected response'),
    );
  });

  test('polls until the backend reports an outcome', () {
    var polls = 0;
    final service = serviceWith((request) async {
      expect(request.url.path, '/api/results/abc');
      return ++polls < 3
          ? reply('processing')
          : reply('rejected', detail: 'Too short');
    });
    const accepted = ProcessingResult(
      id: 'abc',
      status: ResultStatus.processing,
    );

    final result = run(() => service.waitForOutcome(accepted));

    expect(polls, 3);
    expect((result! as ProcessingResult).detail, 'Too short');
  });

  test('stops polling after about a minute', () {
    final service = serviceWith((_) async => reply('processing'));
    const accepted = ProcessingResult(
      id: 'abc',
      status: ResultStatus.processing,
    );
    final result = run(
      () => service.waitForOutcome(accepted),
      allow: const Duration(seconds: 61),
    );
    expect((result! as ProcessingResult).status, ResultStatus.processing);
  });
}
