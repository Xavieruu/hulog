import 'dart:io';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/period.dart';

void main() {
  test('manila', () {
    for (final r in jsonDecode(
      File('../../contracts/period.json').readAsStringSync(),
    )) {
      expect(period(r[0], r[1], r[2], r[3]), (from: r[4], to: r[5]));
    }
    expect(custom('2024-02-29', '2024-02-29').to, '2024-03-01');
    expect(() => custom('2024-02-30', '2024-03-01'), throwsFormatException);
    expect(period('0', 'UTC', 'all').from, '');
  });
}
