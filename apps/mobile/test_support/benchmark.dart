import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:hulog/ledger.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('host ledger replay · 20 members and 10,000 deposits', () {
    final rows = List<LedgerRow>.generate(10000, (i) {
      final actor = '${i % 20}';
      return {
        'id': '$i',
        'actor': actor,
        'seq': i + 1,
        'role': 'member',
        'data': {
          'kind': 'deposit',
          'jar': 'fixture',
          'credit': actor,
          'amount': '${i + 1}',
          'at': '${1767225600000 + i}',
        },
      };
    });
    final samples = <double>[];
    String? digest;
    for (int i = 0; i < 30; i++) {
      final clock = Stopwatch()..start();
      final ledger = project(rows);
      final entries = ledger.value;
      samples.add(clock.elapsedMicroseconds / 1000);
      expect(ledger.ok, isTrue);
      expect(ledger.total, 50005000);
      expect(entries.length, 10000);
      final state = entries
          .map((e) => [e.id, e.contributorId, e.amountMinor, e.effectiveAt])
          .toList();
      final next = sha256.convert(utf8.encode(jsonEncode(state))).toString();
      digest ??= next;
      expect(next, digest);
    }
    samples.sort();

    // ignore: avoid_print
    print(
      jsonEncode({
        'scope': 'flutter-host-replay',
        'samples': 30,
        'ms': {'p50': samples[14], 'p95': samples[28], 'worst': samples.last},
        'digest': digest,
      }),
    );
  }, timeout: const Timeout(Duration(minutes: 2)));
}
