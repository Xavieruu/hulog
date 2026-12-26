import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/shared.dart';

void main() {
  test('invite', () {
    expect(
      [
        accessLabel(null),
        accessLabel({'leftSeq': null}),
        accessLabel({'leftSeq': '2'}),
      ],
      ['PENDING', 'FULL_HISTORY', 'FORMER'],
    );
    final events = [
      {
        'id': 'j',
        'actor': 'o',
        'role': 'owner',
        'seq': 1,
        'data': {'kind': 'jar', 'name': '😀' * 41},
      },
      {
        'id': 'd',
        'actor': 'm',
        'role': 'member',
        'seq': 2,
        'data': {
          'kind': 'deposit',
          'jar': 'j',
          'credit': 'm',
          'amount': '50000',
          'at': '100',
        },
      },
    ];
    expect(
      project(events, [
        {'id': 'm', 'joinedSeq': '0', 'leftSeq': '2'},
      ]).jars.single['total'],
      50000,
    );
    expect(
      () => project(events, [
        {'id': 'm', 'joinedSeq': '0', 'leftSeq': '1'},
      ]),
      throwsStateError,
    );
  });
}
