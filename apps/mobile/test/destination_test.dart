import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/guest.dart';
import 'package:hulog/shell.dart';
import 'package:hulog/vault.dart';
import 'package:hulog/welcome.dart';
import 'package:hulog/jar_card.dart';

void main() {
  testWidgets(
    'change the deposit destination without losing an amount or changing the default',
    (t) async {
      t.view.devicePixelRatio = 1;
      t.view.physicalSize = const Size(360, 800);
      addTearDown(t.view.reset);
      final dir = Directory.systemTemp.createTempSync();
      addTearDown(() => dir.deleteSync(recursive: true));
      Future<Vault> open() =>
          Vault.open(File('${dir.path}/guest.db'), 'ab' * 32);
      final jars = [
        for (final name in [
          'Travel',
          'Emergency fund',
          'Gadget',
          'Christmas',
          'Old jar',
        ])
          JarData.create(name, '20000', '2500', '2026-01-01', ''),
      ];
      final db = await open();
      await db.saveProfile(
        Guest(
          'Ana',
          jars: jars,
          settings: {
            jars.last.id: {'archived': true},
          },
        ),
      );
      await db.close();
      await t.pumpWidget(
        MaterialApp(
          theme: theme(false),
          home: Welcome(
            art: const SizedBox(),
            mode: ThemeMode.light,
            onTheme: (_) {},
            open: open,
          ),
        ),
      );
      await t.pumpAndSettle();
      Future<void> tap(Finder f) async {
        await t.ensureVisible(f);
        await t.pumpAndSettle();
        await t.tap(f);
        await t.pumpAndSettle();
      }

      expect(find.byType(JarCard), findsNWidgets(3));
      await tap(find.text('Save to'));
      expect(find.text('Old jar'), findsNothing);
      await tap(find.byKey(ValueKey('choose-${jars[3].id}')));
      await tap(find.text('Maghulog'));
      await tap(find.widgetWithText(OutlinedButton, '₱100'));
      expect(find.text('To · Christmas'), findsOneWidget);
      await tap(find.text('Save to').last);
      await tap(find.byKey(ValueKey('choose-${jars[1].id}')));
      expect(find.text('To · Emergency fund'), findsOneWidget);
      await tap(find.text('Confirm ₱100'));
      await t.pumpWidget(const SizedBox());
      await t.pumpAndSettle();
      final reopened = await open();
      final saved = (await reopened.readDrafts()).single;
      expect(saved.jarId, jars[1].id);
      expect(saved.amountMinor, '10000');
      expect((await reopened.readProfile())!.jars.first.id, jars.first.id);
      await reopened.close();
    },
  );
}
