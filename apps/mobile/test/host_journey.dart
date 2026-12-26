import 'dart:ffi';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sodium/sodium.dart';

import '../test_support/journey.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  // The host fixture talks to a disposable loopback API, not the widget HTTP stub.
  HttpOverrides.global = null;
  FlutterSecureStorage.setMockInitialValues({});
  test('isolated Flutter host journey', () async {
    final sodium = await SodiumInit.init(
      () => DynamicLibrary.open(
        Platform.environment['HULOG_SODIUM'] ?? 'libsodium.so',
      ),
    );
    await exercise(sodium, physical: false);
  });
}
