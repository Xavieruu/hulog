import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/money.dart';

void main() {
  test('bounds', () {
    final cases = jsonDecode(
      File('../../contracts/money.json').readAsStringSync(),
    );
    for (final row in cases['valid']) {
      final result = parseMinor(row[0]);
      expect(result.value, row[1]);
      expect(formatMinor(result.value!), row[2]);
      expect(isLarge(result.value!), row[3]);
    }
    for (final text in cases['invalid']) {
      expect(parseMinor(text).error, 'INVALID_INTEGER');
    }
  });

  test('aggregate bounds apply at every step', () {
    const max = 9007199254740991;
    expect(sumMinor([max - 1, 1]), max);
    expect(formatMinor(max), '₱90,071,992,547,409.91');
    expect(sumMinor([100, -100]), 0);
    expect(() => sumMinor([max, 1, -1]), throwsRangeError);
    expect(() => sumMinor([-1, 1]), throwsRangeError);
  });
}
