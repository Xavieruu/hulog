import 'dart:convert';

import 'device_keys.dart';
import 'sync.dart';

Future<String> deliverShared(
  Json draft,
  String? active,
  Future<void> Function() send,
  Future<void> Function(String) reject,
) async {
  if (draft['member'] != active) {
    await reject(draft['sealed']);
    return 'REJECTED';
  }
  await send();
  return 'POSTED';
}

List<Json> rotationBatch(
  AccountClient client,
  String space,
  int epoch,
  List<Json> targets,
) {
  final key = client.sodium.randombytes.buf(32);
  final signer = client.signing!;
  try {
    if (!targets.any(
      (t) =>
          t['device'] == client.device &&
          t['signingPublic'] == encode(signer.publicKey),
    )) {
      throw StateError('Missing owner');
    }
    return targets.map((t) {
      final cert = jsonEncode([
        'hulog-device-v1',
        t['user'],
        t['device'],
        t['signingPublic'],
        t['boxPublic'],
      ]);
      if (!client.sodium.crypto.sign.verifyDetached(
        message: bytes(cert),
        signature: decode(t['certificate']),
        publicKey: decode(t['rootPublic']),
      )) {
        throw StateError('Uncertified device');
      }
      final box = encode(
        client.sodium.crypto.box.seal(
          message: key,
          publicKey: decode(t['boxPublic']),
        ),
      );
      final signature = client.sign([
        'hulog-rotation-v1',
        space,
        epoch,
        t['member'],
        t['device'],
        box,
      ], signer);
      return <String, dynamic>{
        'device': t['device'],
        'box': box,
        'signature': signature,
      };
    }).toList();
  } finally {
    key.fillRange(0, key.length, 0);
  }
}

Future<void> rotate(
  AccountClient client,
  String space,
  bool Function() alive,
) async {
  final path = '/v1/spaces/$space/rotation';
  final response = await client.call(path);
  if (!alive()) return;
  final int epoch = response['epoch'];
  final items = rotationBatch(
    client,
    space,
    epoch,
    List<Json>.from(response['items']),
  );
  await client.call(
    path,
    method: 'POST',
    data: {'epoch': epoch, 'items': items},
  );
}
