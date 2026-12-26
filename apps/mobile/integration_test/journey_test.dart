import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:sodium_libs/sodium_libs.dart' show SodiumInit;

import '../test_support/journey.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('isolated Android journey', (tester) async {
    await tester.runAsync(() async {
      await exercise(await SodiumInit.init(), physical: true);
    });
  });
}
