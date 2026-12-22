import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

/// A failure with a message that can be shown to the user.
class ApiException implements Exception {
  final String message;

  const ApiException(this.message);

  @override
  String toString() => message;
}

/// The backend did not accept the credentials or the session.
class UnauthorisedException extends ApiException {
  const UnauthorisedException()
    : super('Your session has ended. Sign in again.');
}

/// Sends requests to the backend with the current session's token.
class ApiClient {
  final http.Client _client;
  final Uri _base;

  /// Null while signed out.
  String? token;

  /// Called when the backend refuses the current token.
  VoidCallback? onSessionEnded;

  ApiClient({required String apiBase, http.Client? client})
    : _base = Uri.parse(apiBase),
      _client = client ?? http.Client();

  /// Sends the request made by [build] and converts the JSON reply with [parse].
  ///
  /// Network faults, timeouts and server errors are tried up to [attempts] times, waiting
  /// 1 s and then 2 s. A request can only be sent once, so [build] runs for each attempt.
  Future<T> send<T>(
    String path,
    http.BaseRequest Function(Uri url) build,
    T Function(Object? json) parse, {
    int attempts = 3,
    Duration timeout = const Duration(seconds: 10),
  }) async {
    final sentToken = token;
    for (var attempt = 1; ; attempt++) {
      String failure;
      try {
        final request = build(_base.resolve(path));
        if (sentToken != null) {
          request.headers['Authorization'] = 'Bearer $sentToken';
        }
        final response = await _client
            .send(request)
            .then(http.Response.fromStream)
            .timeout(timeout);
        if (response.statusCode == 401) {
          // An old request must not end a session that has started since.
          if (sentToken != null && sentToken == token) onSessionEnded?.call();
          throw const UnauthorisedException();
        }
        if (response.statusCode < 300) return _parse(response, parse);
        if (response.statusCode < 500) throw ApiException(_detail(response));
        failure = 'The server returned an error (${response.statusCode}).';
      } on TimeoutException {
        failure = 'The server did not respond in time.';
      } on http.ClientException {
        failure = 'The server could not be reached.';
      } on IOException {
        // TLS failures are not wrapped by package:http.
        failure = 'A secure connection could not be made.';
      }
      if (attempt == attempts) throw ApiException(failure);
      debugPrint('$failure Retrying.');
      await Future<void>.delayed(Duration(seconds: 1 << (attempt - 1)));
    }
  }

  static T _parse<T>(http.Response response, T Function(Object? json) parse) {
    try {
      return parse(response.body.isEmpty ? null : jsonDecode(response.body));
    } on Object {
      throw const ApiException('The server sent an unexpected response.');
    }
  }

  static String _detail(http.Response response) {
    try {
      final body = jsonDecode(response.body);
      if (body case {'detail': final String detail}) return detail;
    } on FormatException {
      // Fall through to the status code.
    }
    return 'The server refused the request (${response.statusCode}).';
  }
}
