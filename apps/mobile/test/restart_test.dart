import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/models.dart';
import 'package:hulog/vault.dart';

void main() {
  test('restart', () async {
    final dir = await Directory.systemTemp.createTemp('hulog-');
    addTearDown(() => dir.delete(recursive: true));
    final file = File('${dir.path}/guest.db');
    final key = 'ab' * 32;
    Entry draft(String id) => (
      id: id,
      jarId: 'jar',
      type: 'deposit',
      amountMinor: '12345',
      recorderId: 'guest',
      effectiveAt: '1',
      recordedAt: '1',
      note: 'private test savings',
      status: 'pending',
      revision: 1,
      contributorId: null,
      denominations: null,
      reference: null,
    );
    final first = await Vault.open(file, key);
    expect((await commitDraft(first, draft('a'))).value, 'a');
    await first.customStatement(
      "CREATE TEMP TRIGGER interrupt BEFORE INSERT ON pending BEGIN SELECT RAISE(ABORT, 'interrupt'); END",
    );
    expect((await commitDraft(first, draft('b'))).ok, isFalse);
    await first.close();
    final next = await Vault.open(file, key);
    expect(await next.readDrafts(), [draft('a')]);
    await next.loadLog('a/space/device');
    await next.saveLog('a/space/device', {
      'pending': {'event': 'draft'},
    });
    await next.saveLog('b/space/device', {
      'pending': null,
      'rows': [1],
    });
    expect(await next.clearAccount('a'), false);
    expect((await next.loadLog('a/space/device'))['pending'], isNotNull);
    expect(await next.clearAccount('a', discard: true), true);
    expect((await next.loadLog('a/space/device'))['pending'], isNull);
    expect((await next.loadLog('b/space/device'))['rows'], [1]);
    expect(await next.readDrafts(), [draft('a')]);
    expect(
      (await next.customSelect('SELECT id FROM pending').get()).single
          .read<String>('id'),
      'a',
    );
    expect((await commitDraft(next, draft('a'))).ok, isFalse);
    await next.close();
    final bytes = latin1.decode(await file.readAsBytes());
    expect(bytes, isNot(startsWith('SQLite format')));
    expect(bytes, isNot(contains('private test savings')));
    await expectLater(
      Vault.open(file, 'cd' * 32),
      throwsA(predicate((e) => e.toString().contains('LOCKED'))),
    );
  });
}
