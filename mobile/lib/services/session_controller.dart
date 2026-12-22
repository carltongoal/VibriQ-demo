import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

import '../models/site.dart';
import 'api_client.dart';
import 'token_store.dart';

enum SessionStatus {
  restoring,
  signedOut,
  signedIn,

  /// Signed in, but the sites could not be loaded.
  unavailable,
}

/// Signs in and out, and restores the session when the app starts.
class SessionController extends ChangeNotifier {
  final ApiClient _api;
  final TokenStore _store;

  SessionStatus status = SessionStatus.restoring;

  /// Explains [SessionStatus.unavailable], or why the user is signed out.
  String? message;

  /// The sites that the user can record at.
  List<Site> sites = const [];

  SessionController({
    required ApiClient api,
    TokenStore store = const TokenStore(),
  }) : _api = api,
       _store = store {
    _api.onSessionEnded = () =>
        unawaited(_forget(message: const UnauthorisedException().message));
  }

  Future<void> restore() async {
    try {
      _api.token = await _store.read();
    } on PlatformException {
      // The key can be lost, for example when Android's screen lock is reset.
      await _forget();
      return;
    }
    if (_api.token == null) {
      _set(SessionStatus.signedOut);
    } else {
      await loadSites();
    }
  }

  /// Throws an [ApiException] if the user could not be signed in.
  Future<void> signIn(String email, String password) async {
    final String token;
    try {
      // One attempt, because the backend limits how many each account may make.
      token = await _api.send(
        '/api/auth/token',
        (url) => http.Request('POST', url)
          ..headers['Content-Type'] = 'application/json'
          ..body = jsonEncode({'email': email.trim(), 'password': password}),
        (json) => (json! as Map<String, dynamic>)['token'] as String,
        attempts: 1,
      );
    } on UnauthorisedException {
      throw const ApiException('The email or password is incorrect.');
    }
    _api.token = token;
    try {
      await _store.write(token);
    } on PlatformException catch (e) {
      debugPrint('Signed in only until the app closes: ${e.code}');
    }
    await loadSites();
  }

  Future<void> loadSites() async {
    _set(SessionStatus.restoring);
    try {
      final all = await _api.send(
        '/api/sites',
        (url) => http.Request('GET', url),
        (json) => [
          for (final site in json! as List)
            Site.fromJson(site as Map<String, dynamic>),
        ],
      );
      sites = [
        for (final site in all)
          if (site.canRecord) site,
      ];
      _set(SessionStatus.signedIn);
    } on UnauthorisedException {
      // The API client has already ended the session.
    } on ApiException catch (e) {
      _set(SessionStatus.unavailable, message: e.message);
    }
  }

  /// Removes the token from this phone even if the backend cannot be told.
  Future<void> signOut() async {
    String? message;
    try {
      await _api.send(
        '/api/auth/session',
        (url) => http.Request('DELETE', url),
        (_) {},
        attempts: 1,
      );
    } on UnauthorisedException {
      return;
    } on ApiException {
      message =
          'Signed out on this phone. The server could not be reached, so the '
          'session there stays open until it expires.';
    }
    await _forget(message: message);
  }

  Future<void> _forget({String? message}) async {
    _api.token = null;
    sites = const [];
    _set(SessionStatus.signedOut, message: message);
    try {
      await _store.delete();
    } on PlatformException catch (e) {
      debugPrint('The stored session could not be deleted: ${e.code}');
    }
  }

  void _set(SessionStatus value, {String? message}) {
    status = value;
    this.message = message;
    notifyListeners();
  }
}
