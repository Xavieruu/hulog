import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:sodium/sodium.dart';

import 'device_keys.dart';
import 'guest.dart';
import 'vault.dart';

typedef Document = Map<String, dynamic>;
typedef Backup = ({String key, String data});
Backup backup(Sodium sodium, String purpose, Object value) {
  final raw = sodium.randombytes.buf(32), nonce = sodium.randombytes.buf(24);
  final key = sodium.secureCopy(raw);
  try {
    final cipher = sodium.crypto.aeadXChaCha20Poly1305IETF.encrypt(
      message: bytes(jsonEncode(value)),
      nonce: nonce,
      key: key,
      additionalData: bytes('hulog-backup-v1:$purpose'),
    );
    return (key: encode(raw), data: encode([...nonce, ...cipher]));
  } finally {
    key.dispose();
    raw.fillRange(0, raw.length, 0);
  }
}

Document unpack(Sodium sodium, String purpose, Backup file) {
  final raw = decode(file.key.trim()), data = decode(file.data.trim());
  final key = sodium.secureCopy(raw);
  raw.fillRange(0, raw.length, 0);
  try {
    final plain = sodium.crypto.aeadXChaCha20Poly1305IETF.decrypt(
      cipherText: data.sublist(24),
      nonce: data.sublist(0, 24),
      key: key,
      additionalData: bytes('hulog-backup-v1:$purpose'),
    );
    try {
      return jsonDecode(utf8.decode(plain));
    } finally {
      plain.fillRange(0, plain.length, 0);
    }
  } finally {
    key.dispose();
  }
}

Future<Document> restore(
  String account,
  String space,
  String archive,
  Future<Document> Function() live,
  Future<Document> Function(List) verifyAndReplay,
) async {
  final current = await live();
  if (current['account'] != account || current['space'] != space) {
    throw const FormatException('ACCESS');
  }
  if (encode(sha256.convert(bytes(archive)).bytes) != current['digest']) {
    throw const FormatException('BAD_DIGEST');
  }
  final rows = jsonDecode(archive) as List;
  final staged = await verifyAndReplay([...rows, ...current['suffix']]);
  if (staged['total'] != current['total']) {
    throw const FormatException('BAD_TOTAL');
  }
  return {
    'jars': [
      for (final jar in staged['jars'])
        if (!current['hidden'].contains(jar['id'])) jar,
    ],
    'grants': current['grants'],
  };
}

Future<Backup> exportGuest(Sodium sodium, Vault vault) => vault.transaction(
  () async => backup(sodium, 'guest', {
    'profile': (await vault.readProfile())!.toJson(),
    'entries': (await vault.readDrafts()).map(entryData).toList(),
  }),
);
Future<void> importGuest(Sodium sodium, Vault vault, Backup file) async {
  final data = unpack(sodium, 'guest', file),
      guest = Guest.fromJson(data['profile']);
  final ids = guest.jars.map((j) => j.id).toSet();
  if (ids.length != guest.jars.length ||
      data['profile']['currency'] != 'PHP' ||
      guest.presets.any((p) => p <= 0)) {
    throw const FormatException();
  }
  await vault.transaction(() async {
    if (await vault.readProfile() != null ||
        (await vault.readDrafts()).isNotEmpty) {
      throw StateError('Not empty');
    }
    for (final e in data['entries'] as List) {
      if (!ids.contains(e['jarId']) ||
          !['deposit', 'withdrawal'].contains(e['type']) ||
          !RegExp(r'^[1-9]\d{0,10}$').hasMatch(e['amountMinor'])) {
        throw const FormatException();
      }
      await vault.customStatement('INSERT INTO drafts VALUES (?,?)', [
        e['id'],
        jsonEncode(e),
      ]);
      await vault.customStatement('INSERT INTO pending VALUES (?)', [e['id']]);
    }
    await vault.readDrafts();
    await vault.saveProfile(guest);
  });
}
