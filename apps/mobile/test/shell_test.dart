import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/shell.dart';
import 'package:hulog/routes.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  const home = Context(route: 'home', preview: true);
  testWidgets('shell', (tester) async {
    Future<List<String>> run(String name) async {
      await tester.pumpWidget(const Shell(ctx: home));
      return tester
          .widgetList<Text>(
            find.descendant(
              of: find.byType(NavigationRail),
              matching: find.byType(Text),
            ),
          )
          .map((t) => t.data!)
          .toList();
    }

    expect(await run("shell"), equals(["Home", "Spaces", "Stats", "Me"]));
  });
  for (final width in [320.0, 1280.0]) {
    testWidgets('preview deposit at $width', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = Size(width, 720);
      addTearDown(tester.view.reset);
      await tester.pumpWidget(const Shell(ctx: home));
      Future<void> tap(String text) async {
        await tester.tap(find.text(text).first);
        await tester.pumpAndSettle();
      }

      await tap('Maghulog');
      await tap('₱500');
      await tap('₱100');
      await tap('Confirm ₱600');
      expect(find.text('₱25,100'), findsOneWidget);
      await tester.tap(find.byTooltip('Hide amounts'));
      await tester.pumpAndSettle();
      expect(find.text('₱25,100'), findsNothing);
      await tap('Me');
      await tap('Dark');
      expect(
        Theme.of(tester.element(find.text('Dark'))).brightness,
        Brightness.dark,
      );
    });
  }
  testWidgets('denies private and unknown paths', (tester) async {
    for (final ctx in [
      const Context(route: 'home', preview: false),
      const Context(route: 'jar/unknown', preview: true),
    ]) {
      await tester.pumpWidget(Shell(key: UniqueKey(), ctx: ctx));
      expect(find.text('Preview unavailable'), findsOneWidget);
      expect(find.text('Personal balance'), findsNothing);
    }
  });
}
