import 'dart:io';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/ledger.dart';
import 'package:hulog/report.dart';

void main() {
  test('gross', () {
    final entries = project(
      List<Map<String, dynamic>>.from(
        jsonDecode(File('../../contracts/gross.json').readAsStringSync()),
      ),
    ).value;
    final r = summarize(entries);
    expect(
      [r.gross, r.out, r.net, r.shares['former']],
      [1000000, 300000, 700000, 60],
    );
    expect([r.average, r.largest, r.count, r.days], [500000, 600000, 2, 2]);
    expect(
      summarize(entries, from: '2027-01-01', to: '2027-01-02').net,
      100000,
    );
    expect(summarize([], opening: 500).gross, 0);
    expect(summarize([]).shares, isEmpty);
  });
}
