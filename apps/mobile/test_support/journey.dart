import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/device_keys.dart';
import 'package:hulog/guest.dart';
import 'package:hulog/migration.dart';
import 'package:hulog/vault.dart';
import 'package:sodium/sodium.dart';
import 'package:path_provider/path_provider.dart';

Future<void> exercise(Sodium sodium, {required bool physical}) async {
  const step = String.fromEnvironment('STEP');
  const run = String.fromEnvironment('RUN_ID');
  if (!RegExp(r'^[a-f0-9]{32}$').hasMatch(run)) {
    throw StateError('Missing isolated fixture');
  }
  final directory = physical
      ? await getApplicationSupportDirectory()
      : Directory(const String.fromEnvironment('LAB_DIR'));
  final file = File('${directory.path}/$run.db');
  final vault = await Vault.open(
    file,
    const String.fromEnvironment('LAB_DB_KEY'),
  );
  try {
    if (step == 'save') {
      expect(await vault.readProfile(), isNull);
      final jar = JarData.create('Android fixture', '', '', '2026-01-01', '');
      await vault.saveProfile(Guest('Synthetic', jars: [jar]));
      final result = await commitDraft(vault, (
        id: guestId(),
        jarId: jar.id,
        type: 'deposit',
        amountMinor: '50000',
        contributorId: 'guest',
        recorderId: 'guest',
        recordedAt: '1767225600000',
        effectiveAt: '1767225600000',
        note: 'private-fixture-marker',
        reference: null,
        denominations: null,
        status: 'pending',
        revision: 1,
      ));
      expect(result.ok, isTrue);
      return;
    }
    expect(['upload', 'receive'], contains(step));
    final jar = (await vault.readProfile())!.jars.single;
    final entry = (await vault.readDrafts()).single;
    expect(entry.jarId, jar.id);
    expect(entry.amountMinor, '50000');
    const api = String.fromEnvironment('LAB_API');
    if (!RegExp(r'^http://127\.0\.0\.1:[0-9]+$').hasMatch(api)) {
      throw StateError('Expected loopback');
    }
    final client = AccountClient(
      sodium,
      const String.fromEnvironment('LAB_USER'),
      api,
      () => const String.fromEnvironment('LAB_SESSION'),
    );
    try {
      final account = await client.call('/v1/accounts/me', proof: false);
      const code = String.fromEnvironment('LAB_CODE');
      final secrets = client.unlock(code, account['recoveryBox'])!;
      await client.enroll(secrets, code, account);
      final source = [jar.toJson(), entryData(entry)];
      Future<List<Map<String, dynamic>>> sync(bool send) =>
          syncAccount(client, secrets, vault, source, send, () => true);
      if (step == 'upload') await sync(true);
      final rows = await sync(step == 'upload');
      final deposits = rows.where((r) => r['type'] == 'deposit').toList();
      expect(deposits.where((r) => r['id'] == entry.id).length, 1);
      expect(deposits.length, step == 'upload' ? 1 : 2);
      expect(deposits.every((r) => r['amountMinor'] == '50000'), isTrue);
      secrets.fillRange(0, secrets.length, 0);
    } on ApiError catch (e) {
      throw StateError('API returned ${e.status}');
    } finally {
      client.close();
    }
  } finally {
    await vault.close();
  }
  if (latin1
      .decode(await file.readAsBytes())
      .contains('private-fixture-marker')) {
    throw StateError('Unencrypted fixture');
  }
}
