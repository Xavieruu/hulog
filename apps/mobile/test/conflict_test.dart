import 'package:hulog/shared.dart' as shared;

import 'dart:convert';
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/history.dart';
import 'package:hulog/ledger.dart';

void main() {
  final rows = List<LedgerRow>.from(
    jsonDecode(File('../../contracts/ledger.json').readAsStringSync()),
  );
  testWidgets('conflict', (tester) async {
    LedgerRow? sent;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: History(
              ledger: project(rows.take(5)),
              actor: 'o',
              role: 'owner',
              online: true,
              managers: 2,
              label: (s) => s,
              conflict: rows[5]['data'],
              send: (data, replace) {
                expect(replace, true);
                sent = data;
              },
              discard: () {},
            ),
          ),
        ),
      ),
    );
    expect(
      tester
          .widgetList<Text>(
            find.textContaining(RegExp(r'^(ORIGINAL|LOCAL|REMOTE)$')),
          )
          .map((w) => w.data),
      ['ORIGINAL', 'LOCAL', 'REMOTE'],
    );
    expect(sent, isNull);
    await tester.tap(find.text('Apply local edit'));
    expect(sent?['previous'], '2');
    expect(sent?['amount'], '85000');
  });
  testWidgets('offline and denied', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: History(
              ledger: project(rows.take(5)),
              actor: 'other',
              role: 'member',
              online: false,
              managers: 2,
              label: (s) => s,
              send: (data, replace) {},
              discard: () {},
            ),
          ),
        ),
      ),
    );
    expect(find.textContaining('Offline'), findsOneWidget);
    expect(find.text('Correct'), findsNothing);
  });
  test('approval and reapproval do not debit pending changes', () {
    LedgerRow event(
      String kind,
      int seq, [
      String actor = 'a',
      String target = 'trip',
    ]) => {
      'id': '$seq',
      'seq': seq,
      'actor': actor,
      'role': 'admin',
      'policy': 1,
      'data': {
        'kind': kind,
        'at': '${seq * 100}',
        'jar': 'j',
        'target': target,
      },
    };
    final events = <LedgerRow>[
      rows[0],
      event('dual', 2),
      {...rows[1], 'seq': 3, 'policy': 1},
    ];
    expect(project(events).total, 100000);
    expect(project([...events, event('approve', 4, 'o')]).error, 'DENIED');
    expect(
      project([
        ...events,
        {...event('approve', 4), 'policy': 2},
      ]).error,
      'STALE',
    );
    events.addAll([
      event('approve', 4),
      {
        ...rows[4],
        'policy': 1,
        'data': <String, dynamic>{
          ...rows[4]['data'],
          'target': 'trip',
          'amount': '60000',
        },
      },
    ]);
    expect(project(events).total, 20000);
    expect(project([...events, event('approve', 6, 'o', 'fix')]).total, 40000);
  });
  test('shared jar balances use accepted revisions', () {
    final events = <LedgerRow>[
      {
        'id': 'j',
        'seq': 0,
        'actor': 'o',
        'role': 'owner',
        'data': {'kind': 'jar', 'name': 'Trip'},
      },
      ...rows,
    ];
    final jar = shared
        .project(events, [
          {'id': 'm', 'joinedSeq': '0'},
        ])
        .jars
        .single;
    expect(jar['total'], 60000);
    expect(jar['ledger'].versions['later'], hasLength(3));
    expect(jar['ledger'].errors['race'], 'CONFLICT');
  });
  test('void and restore cannot misrepresent the amount', () {
    for (final i in [6, 7]) {
      final row = rows[i];
      final ledger = project([
        ...rows.take(i),
        {
          ...row,
          'data': <String, dynamic>{...row['data'], 'amount': '1'},
        },
      ]);
      expect(ledger.errors[row['id']], 'INVALID_EVENT');
    }
  });
}
