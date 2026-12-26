import 'dart:io';
import 'dart:ffi';

import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/vault.dart';
import 'package:hulog/guest.dart';
import 'package:hulog/settings.dart';
import 'package:hulog/restore.dart';
import 'package:sodium/sodium.dart';

void main() {
  test('signout', () async {
    final sodium = await SodiumInit.init(
      () => DynamicLibrary.open(
        Platform.environment['HULOG_SODIUM'] ?? 'libsodium.so',
      ),
    );
    final dir = await Directory.systemTemp.createTemp();
    addTearDown(() => dir.delete(recursive: true));
    bool closed = false;
    final db = await Vault.open(File('${dir.path}/guest.db'), 'ab' * 32);
    addTearDown(() async {
      if (!closed) {
        await db.close();
      }
    });
    await db.saveProfile(Guest('Ana'));
    await db.saveLog('a/s/d', {
      'pending': {'event': 'draft'},
    });
    final states = <String>[];
    states.add(
      await safeExit(db, 'a', sodium, (file) async {
        states.add('EXPORTED');
        expect(unpack(sodium, 'pending', file)['logs'][0]['scope'], 'a/s/d');
        return true;
      }, () => states.add('BLOCKED')),
    );
    expect(states, ['BLOCKED', 'EXPORTED', 'LOCKED']);
    expect((await db.readProfile())!.nickname, 'Ana');
    expect((await db.loadLog('a/s/d'))['pending'], null);
    final file = await exportGuest(sodium, db);
    await db.close();
    closed = true;
    final empty = await Vault.open(File('${dir.path}/fresh.db'), 'cd' * 32);
    addTearDown(empty.close);
    await importGuest(sodium, empty, file);
    expect((await empty.readProfile())!.nickname, 'Ana');
    await expectLater(importGuest(sodium, empty, file), throwsStateError);
  });
}
