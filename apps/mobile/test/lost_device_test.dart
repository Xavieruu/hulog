import 'dart:io';
import 'dart:ffi';

import 'package:flutter_test/flutter_test.dart';
import 'package:sodium/sodium.dart';
import 'package:hulog/device_keys.dart';
import 'package:hulog/rotation.dart';

void main() {
  test('lost_device', () async {
    final sodium = await SodiumInit.init(
      () => DynamicLibrary.open(
        Platform.environment['HULOG_SODIUM'] ?? 'libsodium.so',
      ),
    );
    final keys = DeviceKeys(sodium, 'user');
    final client = AccountClient(sodium, 'user', '', () => '');
    addTearDown(client.close);
    client.device = 'owner';
    client.signing = client.pair(sodium.randombytes.buf(32));
    final root = client.pair(sodium.randombytes.buf(32));
    final boxPair = client.pair(sodium.randombytes.buf(32), box: true);
    addTearDown(root.dispose);
    addTearDown(boxPair.dispose);
    final pub = encode(client.signing!.publicKey),
        boxPub = encode(boxPair.publicKey);
    final recipient = {
      'device': 'owner',
      'user': 'user',
      'member': 'member',
      'rootPublic': encode(root.publicKey),
      'signingPublic': pub,
      'boxPublic': boxPub,
      'certificate': client.sign([
        'hulog-device-v1',
        'user',
        'owner',
        pub,
        boxPub,
      ], root),
    };
    final grant = rotationBatch(client, 'space', 2, [recipient]).single;
    expect(
      sodium.crypto.box.sealOpen(
        cipherText: decode(grant['box']),
        publicKey: boxPair.publicKey,
        secretKey: boxPair.secretKey,
      ),
      hasLength(32),
    );
    expect(
      () => rotationBatch(client, 'space', 2, [
        {...recipient, 'user': 'other'},
      ]),
      throwsStateError,
    );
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
