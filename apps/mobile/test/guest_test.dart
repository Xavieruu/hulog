import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:hulog/shell.dart';
import 'package:hulog/welcome.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/guest.dart';
import 'package:hulog/vault.dart';

void main() {
  test('guest', () async {
    final dir = await Directory.systemTemp.createTemp();
    addTearDown(() => dir.delete(recursive: true));
    final db = await Vault.open(File('${dir.path}/guest.db'), 'ab' * 32);
    addTearDown(db.close);
    final guest = Guest('Ana');
    await db.saveProfile(guest);
    expect((await db.readProfile())!.jars, isEmpty);
    for (final t in templates) {
      guest.jars.add(JarData.create(t, '', '', '2026-01-01', ''));
    }
    await db.saveProfile(guest);
    final saved = (await db.readProfile())!;
    expect(saved.jars.length, 6);
    expect(
      [saved.space, saved.currency, (await db.readDrafts()).length],
      ['Personal', 'PHP', 0],
    );
    final jar = JarData.create(
      'Trip',
      '500.50',
      '200',
      '2026-01-01',
      '2026-12-01',
    );
    expect([jar.goal, jar.opening, jar.deadline], [50050, 20000, '2026-12-01']);
    expect(
      () => JarData.create('Trip', '', '', '2026-02-01', '2026-01-01'),
      throwsFormatException,
    );
  });

  testWidgets('skip first jar and add a travel jar at 320px', (t) async {
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(320, 720);
    addTearDown(t.view.reset);
    final dir = Directory.systemTemp.createTempSync();
    addTearDown(() => dir.deleteSync(recursive: true));
    await t.pumpWidget(
      MaterialApp(
        theme: theme(true),
        home: Welcome(
          art: const SizedBox(),
          mode: ThemeMode.dark,
          onTheme: (_) {},
          open: () => Vault.open(File('${dir.path}/test.db'), 'cd' * 32),
        ),
      ),
    );
    await t.pumpAndSettle();
    Future<void> tap(String text) async {
      final item = find.text(text);
      await t.ensureVisible(item);
      await t.pumpAndSettle();
      await t.tap(item);
      await t.pumpAndSettle();
    }

    await tap('Get started');
    await t.enterText(find.byType(TextFormField).first, 'Ana');
    await tap('Continue');
    await tap('Skip for now');
    await tap('Create a jar');
    await tap('Travel');
    await tap('Create jar');
    expect(find.text('Hi, Ana'), findsOneWidget);
    expect(find.text('Travel'), findsNWidgets(2));
    expect(find.text('₱0'), findsNWidgets(2));
    await t.tap(find.byTooltip('Settings'));
    await t.pumpAndSettle();
    await tap('Notifications');
    await tap('Off');
    await tap('15th and 30th');
    expect(find.text('Save reminder'), findsOneWidget);
    await tap('Notifications');
    await tap('Help & About');
    await t.pumpAndSettle();
    expect(find.text('How do I start a jar?'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
}
