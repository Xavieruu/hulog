import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:sodium/sodium.dart';

import 'guest.dart';

String encode(List<int> bytes) => base64Url.encode(bytes).replaceAll('=', '');
Uint8List decode(String data) => base64Url.decode(base64Url.normalize(data));
Uint8List bytes(String input) => utf8.encode(input);

class ApiError implements Exception {
  final int status;
  ApiError(this.status);
}

class DeviceKeys {
  final Sodium sodium;
  final String user;
  DeviceKeys(this.sodium, this.user);
  Uint8List createSecrets() => sodium.randombytes.buf(64);
  Uint8List rotateSecrets(Uint8List raw) =>
      Uint8List.fromList([...raw, ...sodium.randombytes.buf(32)]);
  SecureKey epochKey(Uint8List raw, int epoch) {
    if (epoch < 1 || raw.length < 32 * (epoch + 1)) {
      throw const FormatException('Unlock with the replacement key');
    }
    return sodium.secureCopy(raw.sublist(32 * epoch, 32 * (epoch + 1)));
  }

  String createCode() {
    final key = sodium.randombytes.buf(32);
    return encode([...key, ...sha256.convert(key).bytes.take(4)]);
  }

  SecureKey parse(String code) {
    final key = decode(code.trim()).sublist(0, 32);
    if (encode([...key, ...sha256.convert(key).bytes.take(4)]) != code.trim()) {
      throw const FormatException('BAD_KEY');
    }
    return sodium.secureCopy(key);
  }

  String wrap(String code, Uint8List secrets) {
    final key = parse(code);
    final nonce = sodium.randombytes.buf(24);
    try {
      final cipher = sodium.crypto.aeadXChaCha20Poly1305IETF.encrypt(
        message: secrets,
        nonce: nonce,
        key: key,
        additionalData: bytes(user),
      );
      return encode([...nonce, ...cipher]);
    } finally {
      key.dispose();
    }
  }

  Uint8List? unlock(String code, String box) {
    if (code.isEmpty) return null;
    try {
      final all = decode(box);
      if (all.length < 104 || (all.length - 40) % 32 != 0) {
        throw const FormatException();
      }
      final key = parse(code);
      try {
        return sodium.crypto.aeadXChaCha20Poly1305IETF.decrypt(
          cipherText: all.sublist(24),
          nonce: all.sublist(0, 24),
          key: key,
          additionalData: bytes(user),
        );
      } finally {
        key.dispose();
      }
    } catch (_) {
      throw const FormatException('BAD_KEY');
    }
  }

  KeyPair pair(Uint8List seed, {bool box = false}) {
    final key = sodium.secureCopy(seed);
    try {
      return box
          ? sodium.crypto.box.seedKeyPair(key)
          : sodium.crypto.sign.seedKeyPair(key);
    } finally {
      key.dispose();
    }
  }

  String sign(List<dynamic> message, KeyPair key) => encode(
    sodium.crypto.sign.detached(
      message: bytes(jsonEncode(message)),
      secretKey: key.secretKey,
    ),
  );
}

class AccountClient extends DeviceKeys {
  final String api;
  final String Function() token;
  AccountClient(super.sodium, super.user, this.api, this.token);
  final http = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  String? device;
  bool syncing = false;
  bool sharing = false;
  late String boxSeedEncoded;
  bool signingOut = false;
  KeyPair? signing;
  void close() {
    signing?.dispose();
    http.close(force: true);
  }

  Future<Map<String, dynamic>> call(
    String path, {
    String method = 'GET',
    Object? data,
    bool proof = true,
    String? requestId,
  }) async {
    final body = data == null ? '' : jsonEncode(data);
    final headers = <String, String>{'Authorization': 'Bearer ${token()}'};
    if (proof) {
      final challenge = await call(
        '/v1/devices/challenge',
        method: 'POST',
        proof: false,
      );
      final id = requestId ?? guestId();
      headers.addAll({
        'x-device': device!,
        'x-challenge': challenge['nonce'],
        'idempotency-key': id,
        'x-proof': sign([
          challenge['nonce'],
          device,
          id,
          method,
          path,
          encode(sha256.convert(bytes(body)).bytes),
        ], signing!),
      });
    }
    final req = await http.openUrl(method, Uri.parse(api + path));
    req.followRedirects = false;
    headers.forEach(req.headers.set);
    if (data != null) {
      req.headers.contentType = ContentType.json;
      req.add(bytes(body));
    }
    final response = await req.close().timeout(const Duration(seconds: 20));
    final text = await utf8.decoder
        .bind(response)
        .join()
        .timeout(const Duration(seconds: 20));
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiError(response.statusCode);
    }
    return text.isEmpty ? {} : jsonDecode(text);
  }

  Future<void> enroll(
    Uint8List secrets,
    String code,
    Map<String, dynamic>? account,
  ) async {
    final root = pair(secrets.sublist(0, 32));
    const store = FlutterSecureStorage(
      aOptions: AndroidOptions(resetOnError: false),
    );
    final name = 'hulog.device.$user';
    try {
      if (account != null && account['rootPublic'] != encode(root.publicKey)) {
        throw const FormatException('BAD_KEY');
      }
      final local = await store.read(key: name);
      if (local != null && account != null) {
        final existing = jsonDecode(local);
        device = existing['id'];
        boxSeedEncoded = existing['box'];
        signing = pair(decode(existing['seed']));
        try {
          await call('/v1/devices');
          return;
        } on ApiError catch (e) {
          if (e.status != 403) rethrow;
          signing!.dispose();
          signing = null;
        }
      }
      device = guestId();
      final seed = sodium.randombytes.buf(32),
          boxSeed = sodium.randombytes.buf(32);
      signing = pair(seed);
      final box = pair(boxSeed, box: true);
      boxSeedEncoded = encode(boxSeed);
      final pub = encode(signing!.publicKey), boxPublic = encode(box.publicKey);
      box.dispose();
      final certificate = sign([
        'hulog-device-v1',
        user,
        device,
        pub,
        boxPublic,
      ], root);
      await call(
        account == null ? '/v1/accounts/bootstrap' : '/v1/devices',
        method: 'POST',
        data: {
          'signingPublic': pub,
          'boxPublic': boxPublic,
          'certificate': certificate,
          if (account == null) ...{
            'rootPublic': encode(root.publicKey),
            'recoveryBox': wrap(code, secrets),
          },
        },
      );
      await store.write(
        key: name,
        value: jsonEncode({
          'id': device,
          'seed': encode(seed),
          'box': encode(boxSeed),
        }),
      );
    } finally {
      root.dispose();
    }
  }
}
