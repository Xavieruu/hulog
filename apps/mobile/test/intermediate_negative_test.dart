import 'dart:io';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/ledger.dart';

void main() {
  test('switching to direct closes outstanding withdrawals', () {
    final ledger = project(
      List<Map<String, dynamic>>.from(
        jsonDecode(File('../../contracts/mode-change.json').readAsStringSync()),
      ),
    );
    expect(
      [ledger.total, ledger.pending.length, ledger.error],
      [100000, 0, 'CLOSED'],
    );
  });
  final rows = List<Map<String, dynamic>>.from(
    jsonDecode(File('../../contracts/ledger.json').readAsStringSync()),
  );
  test('intermediate_negative', () {
    final result = project(rows.take(4));
    expect(
      [result.error, result.value.first.amountMinor],
      ['NEGATIVE_AT_WITHDRAWAL', '100000'],
    );
    expect(result.affected, 'trip');
    expect(result.total, 70000);
  });
  test('audit, delegated credit, concurrent edits and restore', () {
    final result = project(rows);
    expect(result.errors, {
      'low': 'NEGATIVE_AT_WITHDRAWAL',
      'race': 'CONFLICT',
    });
    final first = result.value.first;
    expect(
      [
        first.recorderId,
        first.contributorId,
        first.amountMinor,
        first.revision,
      ],
      ['a', 'm', '90000', 2],
    );
    expect(result.versions['first']!.first.amountMinor, '100000');
    expect(result.activity.map((r) => r['id']), ['fix', 'void', 'restore']);
    expect(project(rows.take(7)).total, 10000);
    expect(result.total, 60000);
  });
  test('member cannot change a delegated credit, missing reason and backdating are checked', () {
    final edit = rows[4];
    String? replay(Map<String, dynamic> patch) => project([
      ...rows.take(3),
      {...edit, ...patch},
    ]).error;
    expect(replay({'actor': 'm', 'role': 'member'}), 'DENIED');
    expect(
      replay({
        'data': <String, dynamic>{...edit['data'], 'reason': ' '},
      }),
      'REASON_REQUIRED',
    );
    expect(
      replay({
        'data': <String, dynamic>{...edit['data'], 'effective': '250'},
      }),
      'NEGATIVE_AT_WITHDRAWAL',
    );
  });
  test('backdated debits check history after ordered deposits', () {
    final events = List<LedgerRow>.generate(
      300,
      (i) => {
        ...rows[0],
        'id': 'd$i',
        'seq': i + 1,
        'data': <String, dynamic>{...rows[0]['data'], 'at': '${100 + i}'},
      },
    );
    final result = project([
      ...events,
      {
        ...rows[1],
        'seq': 301,
        'data': <String, dynamic>{...rows[1]['data'], 'at': '99'},
      },
    ]);
    expect(result.error, 'NEGATIVE_AT_WITHDRAWAL');
    expect(result.total, 30000000);
  });
}
