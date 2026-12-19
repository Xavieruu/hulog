import 'dart:io';
import 'dart:ffi';

import 'package:flutter_test/flutter_test.dart';
import 'package:sodium/sodium.dart';
import 'package:hulog/device_keys.dart';

void main() {
  test('lost_device', () async {
    final sodium = await SodiumInit.init(
      () => DynamicLibrary.open(
        Platform.environment['HULOG_SODIUM'] ?? 'libsodium.so',
      ),
    );
    final keys = DeviceKeys(sodium, 'user');
    final code = keys.createCode();
    final secrets = keys.createSecrets();
    final box = keys.wrap(code, secrets);
    final next = keys.rotateSecrets(secrets), replacement = keys.createCode();
    final newBox = keys.wrap(replacement, next);
    expect(keys.unlock(replacement, newBox), next);
    expect(() => keys.unlock(code, newBox), throwsFormatException);
    expect(next.sublist(0, 64), secrets);
    expect(() => keys.epochKey(secrets, 2), throwsFormatException);
    expect(keys.unlock('', box), isNull);
    expect(keys.unlock(code, box), secrets);
    expect(() => keys.unlock(keys.createCode(), box), throwsFormatException);
    expect(keys.unlock(code, box), secrets);
  });
}
