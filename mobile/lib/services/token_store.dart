import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Keeps the session token in the Android Keystore or the iOS Keychain.
class TokenStore {
  static const _key = 'session_token';

  // The token is not copied to another device by a backup.
  static const _storage = FlutterSecureStorage(
    iOptions: IOSOptions(
      accessibility: KeychainAccessibility.first_unlock_this_device,
    ),
  );

  const TokenStore();

  Future<String?> read() => _storage.read(key: _key);

  Future<void> write(String token) => _storage.write(key: _key, value: token);

  Future<void> delete() => _storage.delete(key: _key);
}
