import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/migration.dart';

void main() {
  test('resume_merge', () {
    final jar = {
      'id': 'a',
      'opening': 0,
      'name': 'Travel',
      'opened': '2026-01-01',
    };
    final deposit = {
      'id': 'b',
      'jarId': 'a',
      'type': 'deposit',
      'amountMinor': '50000',
      'effectiveAt': '123',
    };
    final source = [jar, deposit], remote = [jar];
    final pending = preview(source, remote).pending;
    expect(pending, [deposit]);
    final result = preview(source, [...remote, ...pending]);
    expect(
      [result.count, '${result.total}', result.verified],
      [1, '50000', true],
    );
    expect(
      () => preview(source, [
        jar,
        {...deposit, 'effectiveAt': '124'},
      ]),
      throwsStateError,
    );
    expect(source[1], deposit);
  });
}
