import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../models/processing_result.dart';
import '../models/recording.dart';

/// A failure with a message that can be shown to the user.
class UploadException implements Exception {
  final String message;

  const UploadException(this.message);

  @override
  String toString() => message;
}

/// Uploads recordings and follows them until the backend reports an outcome.
class UploadService {
  static const _maxAttempts = 3;
  static const _uploadTimeout = Duration(seconds: 60);
  static const _pollTimeout = Duration(seconds: 10);
  static const _pollInterval = Duration(seconds: 1);
  static const _maxPolls = 60;

  final http.Client _client;
  final Uri _base;
  final String _uploadKey;

  UploadService({
    required String apiBase,
    required String uploadKey,
    http.Client? client,
  }) : _base = Uri.parse(apiBase),
       _uploadKey = uploadKey,
       _client = client ?? http.Client();

  Map<String, String> get _headers => {'X-API-Key': _uploadKey};

  /// Uploads [recording] and returns the backend's acknowledgement.
  Future<ProcessingResult> upload(Recording recording, String bridgeId) {
    final payload = recording.encode();
    return _withRetry(() async {
      // A MultipartRequest can only be sent once, so each attempt builds its own.
      final request = http.MultipartRequest('POST', _base.resolve('/upload'))
        ..headers.addAll(_headers)
        ..fields['bridge_id'] = bridgeId
        ..fields['recording_id'] = recording.id
        ..files.add(
          http.MultipartFile.fromBytes(
            'file',
            payload,
            filename: 'recording.jsonl.gz',
          ),
        );
      final response = await _client.send(request);
      return http.Response.fromStream(response);
    }, _uploadTimeout);
  }

  /// Polls until processing ends. The result is still `processing` if it does not end
  /// within about a minute.
  Future<ProcessingResult> waitForOutcome(ProcessingResult accepted) async {
    var result = accepted;
    for (
      var poll = 0;
      result.status == ResultStatus.processing && poll < _maxPolls;
      poll++
    ) {
      await Future<void>.delayed(_pollInterval);
      result = await _withRetry(
        () => _client.get(
          _base.resolve('/results/${accepted.id}'),
          headers: _headers,
        ),
        _pollTimeout,
      );
    }
    return result;
  }

  void close() => _client.close();

  /// Retries network faults, timeouts and server errors, waiting 1 s and then 2 s.
  Future<ProcessingResult> _withRetry(
    Future<http.Response> Function() send,
    Duration timeout,
  ) async {
    for (var attempt = 1; ; attempt++) {
      String failure;
      try {
        final response = await send().timeout(timeout);
        if (response.statusCode < 300) return _parse(response);
        if (response.statusCode < 500) {
          throw UploadException(_clientError(response));
        }
        failure = 'The server returned an error (${response.statusCode}).';
      } on TimeoutException {
        failure = 'The server did not respond in time.';
      } on http.ClientException {
        failure = 'The server could not be reached.';
      } on IOException {
        // TLS failures are not wrapped by package:http.
        failure = 'A secure connection could not be made.';
      }
      if (attempt == _maxAttempts) throw UploadException(failure);
      debugPrint('$failure Retrying.');
      await Future<void>.delayed(Duration(seconds: 1 << (attempt - 1)));
    }
  }

  static ProcessingResult _parse(http.Response response) {
    try {
      return ProcessingResult.fromJson(
        jsonDecode(response.body) as Map<String, dynamic>,
      );
    } on Object {
      throw const UploadException('The server sent an unexpected response.');
    }
  }

  static String _clientError(http.Response response) {
    if (response.statusCode == 401) {
      return 'The server did not accept this app\'s upload key.';
    }
    try {
      final body = jsonDecode(response.body);
      if (body case {'detail': final String detail}) return detail;
    } on FormatException {
      // Fall through to the status code.
    }
    return 'The server refused the recording (${response.statusCode}).';
  }
}
