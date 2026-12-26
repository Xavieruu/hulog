import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/guest.dart';
import 'package:hulog/shell.dart';
import 'package:hulog/vault.dart';
import 'package:hulog/welcome.dart';

void main() {
  testWidgets('stack', (t) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(320, 720);
    addTearDown(t.view.reset);
    final dir = Directory.systemTemp.createTempSync();
    addTearDown(() => dir.deleteSync(recursive: true));
    Future<Vault> open() => Vault.open(File('${dir.path}/guest.db'), 'ab' * 32);
    final db = await open();
    await db.saveProfile(
      Guest('Ana', jars: [JarData.create('Trip', '', '200', '2026-01-01', '')]),
    );
    await db.close();
    Widget launch() => MaterialApp(
      theme: theme(false),
      home: Welcome(
        art: const SizedBox(),
        mode: ThemeMode.light,
        onTheme: (_) {},
        open: open,
      ),
    );
    await t.pumpWidget(launch());
    await t.pumpAndSettle();
    Future<void> tap(String name) async {
      final item = name.startsWith('₱')
          ? find.widgetWithText(OutlinedButton, name)
          : name == 'Add'
          ? find.widgetWithText(TextButton, 'Add')
          : find.text(name).first;
      await t.ensureVisible(item);
      await t.pumpAndSettle();
      await t.tap(item);
      await t.pumpAndSettle();
    }

    for (final name in [
      'Maghulog',
      '₱20',
      'Undo',
      '₱50',
      'Reset',
      '₱100',
      '₱100',
      '₱100',
      '₱50',
      '₱50',
    ]) {
      await tap(name);
    }
    final confirm = find.text('Confirm ₱400');
    await t.ensureVisible(confirm);
    await t.pumpAndSettle();
    await t.tap(confirm);
    await t.tap(confirm);
    await t.pumpAndSettle();
    await t.pumpWidget(const SizedBox());
    await t.pumpAndSettle();
    final next = await open();
    final rows = await next.readDrafts();
    expect(
      [
        rows.single.amountMinor,
        rows.length,
        20000 + int.parse(rows.single.amountMinor),
      ],
      ['40000', 1, 60000],
    );
    await next.close();
    await t.pumpWidget(launch());
    await t.pumpAndSettle();
    expect(find.text('₱600'), findsNWidgets(2));
    await tap('Maghulog');
    await t.enterText(find.byType(TextField).first, '400');
    await tap('Add');
    await tap('Confirm ₱400');
    expect(find.textContaining('acknowledge'), findsOneWidget);
    expect(find.byType(CheckboxListTile), findsOneWidget);
    await tap('Reset');
    await t.enterText(find.byType(TextField).first, '0.01');
    await tap('Add');
    await tap('Confirm ₱0.01');
    expect(find.text('₱600.01'), findsNWidgets(2));
    await tap('Withdraw');
    await tap('₱1,000');
    await tap('Confirm ₱1,000');
    expect(find.textContaining('exceeds the jar balance'), findsOneWidget);
    await tap('Reset');
    await tap('₱100');
    await tap('Confirm ₱100');
    expect(find.text('₱500.01'), findsNWidgets(2));
    await tap('Jars');
    await t.tap(find.byTooltip('Jar settings for Trip'));
    await t.pumpAndSettle();
    await tap('Archive jar');
    await tap('Reopen');
    await tap('Home');
    await tap('Maghulog');
    await tap('₱50');
    await tap('Confirm ₱50');
    expect(find.text('₱550.01'), findsNWidgets(2));
    await t.pumpWidget(const SizedBox());
  });
}
