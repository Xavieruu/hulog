import 'dart:convert';
import 'package:flutter/foundation.dart' show listEquals;
import 'dart:typed_data';
import 'package:sodium/sodium.dart';
import 'models.dart';

typedef Header = ({
  int version,
  UUID space,
  UUID event,
  UUID device,
  UUID actor,
  int epoch,
  int policyVersion,
  Decimal baseHead,
});
typedef Event = ({Header header, Map<String, dynamic> payload});

class Keys {
  final Sodium sodium;
  final SecureKey spaceKey;
  final Uint8List verifyKey;
  final SecureKey? signingKey;
  const Keys({
    required this.sodium,
    required this.spaceKey,
    required this.verifyKey,
    this.signingKey,
  });
}

class Result<T> {
  final T? value;
  final String? error;
  const Result.success(T this.value) : error = null;
  const Result.failure(String this.error) : value = null;
  bool get ok => error == null;
}

List<Object> _fields(Header h) => [
  h.version,
  h.space,
  h.event,
  h.device,
  h.actor,
  h.epoch,
  h.policyVersion,
  h.baseHead,
];
Uint8List _bytes(Object value) => utf8.encode(jsonEncode(value));
String _encode(Uint8List bytes) => base64Url.encode(bytes).replaceAll('=', '');
Uint8List _decode(String value) {
  final bytes = base64Url.decode(base64Url.normalize(value));
  if (_encode(bytes) != value) throw FormatException('Invalid base64url');
  return bytes;
}

final _uuid = RegExp(
  r'^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
);
bool _valid(Header h) =>
    h.version == 1 &&
    [h.space, h.event, h.device, h.actor].every(_uuid.hasMatch) &&
    [h.epoch, h.policyVersion].every((i) => i >= 1 && i <= 2147483647) &&
    RegExp(r'^(0|[1-9][0-9]*)$').hasMatch(h.baseHead);

final _numericKey = RegExp(r'^[0-9]+$');
bool _validValue(Object? value, [int depth = 0]) {
  if (value == null || value is String || value is bool) return true;
  if (value is int) {
    return value >= -9007199254740991 && value <= 9007199254740991;
  }
  if (depth >= 32) return false;
  if (value is List) return value.every((item) => _validValue(item, depth + 1));
  if (value is Map) {
    return value.entries.every(
      (entry) =>
          entry.key is String &&
          !_numericKey.hasMatch(entry.key) &&
          _validValue(entry.value, depth + 1),
    );
  }
  return false;
}

Future<Envelope> sealEvent(Event event, Keys keys) async {
  final h = event.header;
  if (!_valid(h)) throw ArgumentError('Invalid header');
  if (!_validValue(event.payload)) throw ArgumentError('Invalid payload');
  final key = keys.signingKey;
  if (key == null) throw ArgumentError('Signing key required');
  final nonce = keys.sodium.randombytes.buf(24);
  final cipher = keys.sodium.crypto.aeadXChaCha20Poly1305IETF.encrypt(
    message: _bytes(event.payload),
    nonce: nonce,
    key: keys.spaceKey,
    additionalData: _bytes(_fields(h)),
  );
  final signature = keys.sodium.crypto.sign.detached(
    message: _bytes([..._fields(h), _encode(nonce), _encode(cipher)]),
    secretKey: key,
  );
  return (
    version: h.version,
    space: h.space,
    event: h.event,
    device: h.device,
    actor: h.actor,
    epoch: h.epoch,
    policyVersion: h.policyVersion,
    baseHead: h.baseHead,
    nonce: _encode(nonce),
    ciphertext: _encode(cipher),
    signature: _encode(signature),
  );
}

Future<Result<Event>> openEvent(Envelope box, Keys keys) async {
  final h = (
    version: box.version,
    space: box.space,
    event: box.event,
    device: box.device,
    actor: box.actor,
    epoch: box.epoch,
    policyVersion: box.policyVersion,
    baseHead: box.baseHead,
  );
  if (!_valid(h)) return const Result.failure('INVALID_ENVELOPE');
  final Uint8List signature, nonce, cipher;
  try {
    signature = _decode(box.signature);
    nonce = _decode(box.nonce);
    cipher = _decode(box.ciphertext);
  } on FormatException {
    return const Result.failure('INVALID_ENVELOPE');
  }
  if (signature.length != 64 || nonce.length != 24 || cipher.length < 16) {
    return const Result.failure('INVALID_ENVELOPE');
  }
  if (!keys.sodium.crypto.sign.verifyDetached(
    message: _bytes([..._fields(h), box.nonce, box.ciphertext]),
    signature: signature,
    publicKey: keys.verifyKey,
  )) {
    return const Result.failure('BAD_SIGNATURE');
  }
  try {
    final bytes = keys.sodium.crypto.aeadXChaCha20Poly1305IETF.decrypt(
      cipherText: cipher,
      nonce: nonce,
      key: keys.spaceKey,
      additionalData: _bytes(_fields(h)),
    );
    final payload = jsonDecode(utf8.decode(bytes));
    if (payload is Map<String, dynamic> &&
        _validValue(payload) &&
        listEquals(bytes, _bytes(payload))) {
      return Result.success((header: h, payload: payload));
    }
    return const Result.failure('INVALID_JSON');
  } on SodiumException {
    return const Result.failure('BAD_TAG');
  } on FormatException {
    return const Result.failure('INVALID_JSON');
  }
}
