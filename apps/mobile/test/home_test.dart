import 'dart:convert';
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/guest.dart';
import 'package:hulog/ledger.dart';
import 'package:hulog/dashboard.dart';

void main() {
  final entries = project(
    List<Map<String, dynamic>>.from(
      jsonDecode(File('../../contracts/gross.json').readAsStringSync()),
    ),
  ).value;
  testWidgets('home', (t) async {
    final jars = List.generate(
      4,
      (i) => JarData('$i', 'Jar $i', 0, 0, '2026-01-01', ''),
    );
    JarData? chosen;
    await t.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: Dashboard(
              jars,
              [...entries, ...entries],
              (j) => chosen = j,
              false,
              total: 0,
              balance: (_) => 0,
              toggle: () {},
              cards: const SizedBox(),
            ),
          ),
        ),
      ),
    );
    expect(find.text('Jar 0'), findsOneWidget);
    expect(find.byType(ListTile), findsNWidgets(5));
    expect(find.text('Maghulog'), findsOneWidget);
    await t.tap(find.text('Maghulog'));
    expect(chosen, jars.first);
    await t.tap(find.text('Jar 0'));
    await t.pumpAndSettle();
    await t.tap(find.text('Jar 3'));
    await t.pumpAndSettle();
    await t.tap(find.text('Maghulog'));
    expect(chosen, jars.last);
    await t.tap(find.text('See all'));
    await t.pumpAndSettle();
    expect(find.byType(ListTile), findsNWidgets(6));
  });
  testWidgets('gross shares', (t) async {
    await t.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: Stats(entries, actor: 'former', label: (id) => id),
          ),
        ),
      ),
    );
    await t.tap(find.text('Month'));
    await t.pumpAndSettle();
    await t.tap(find.text('All time').last);
    await t.pumpAndSettle();
    await t.ensureVisible(find.text('Members'));
    await t.tap(find.text('Members'));
    await t.pumpAndSettle();
    expect(find.text('₱6,000 · 60.0%'), findsOneWidget);
  });
}
