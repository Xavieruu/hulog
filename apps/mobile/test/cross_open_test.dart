import 'dart:io';
import 'dart:ffi';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:sodium/sodium.dart';
import 'package:hulog/models.dart';
import 'package:hulog/crypto.dart';

Uint8List decode(String s) => base64Url.decode(base64Url.normalize(s));
String encode(Uint8List bytes) => base64Url.encode(bytes).replaceAll('=', '');
final data = jsonDecode(File('../../contracts/crypto.json').readAsStringSync());
late Keys keys;

Future<List<String>> run(String name) async {
  final f = data[name], v = f['vectors'][0], h = f['header'];
  Envelope box(String cipher, String signature) => (
    version: h['version'],
    space: h['space'],
    event: h['event'],
    device: h['device'],
    actor: h['actor'],
    epoch: h['epoch'],
    policyVersion: h['policyVersion'],
    baseHead: h['baseHead'],
    nonce: v['nonce'],
    ciphertext: cipher,
    signature: signature,
  );
  final good = await openEvent(box(v['ciphertext'], v['signature']), keys);
  expect(good.value?.payload, f['payload']);
  final tag = await openEvent(box(v['badTag'], v['badTagSignature']), keys);
  final wrong = await openEvent(box(v['ciphertext'], v['wrongSigner']), keys);
  return [good.value!.payload['amountMinor'], tag.error!, wrong.error!];
}

void main() {
  final f = data['cross_open'], v = f['vectors'][1], h = f['header'];
  final Header header = (
    version: h['version'],
    space: h['space'],
    event: h['event'],
    device: h['device'],
    actor: h['actor'],
    epoch: h['epoch'],
    policyVersion: h['policyVersion'],
    baseHead: h['baseHead'],
  );
  setUpAll(() async {
    final sodium = await SodiumInit.init(
      () => DynamicLibrary.open(
        Platform.environment['HULOG_SODIUM'] ?? 'libsodium.so',
      ),
    );
    final seed = sodium.secureCopy(decode(f['seed']));
    final pair = sodium.crypto.sign.seedKeyPair(seed);
    seed.dispose();
    keys = Keys(
      sodium: sodium,
      spaceKey: sodium.secureCopy(decode(f['spaceKey'])),
      verifyKey: decode(f['verifyKey']),
      signingKey: pair.secretKey,
    );
  });
  tearDownAll(() {
    keys.spaceKey.dispose();
    keys.signingKey!.dispose();
  });

  Envelope fixture(Uint8List bytes, Uint8List nonce) {
    final fields = [...h.values];
    final cipher = keys.sodium.crypto.aeadXChaCha20Poly1305IETF.encrypt(
      message: bytes,
      nonce: nonce,
      key: keys.spaceKey,
      additionalData: utf8.encode(jsonEncode(fields)),
    );
    final signature = keys.sodium.crypto.sign.detached(
      message: utf8.encode(
        jsonEncode([...fields, encode(nonce), encode(cipher)]),
      ),
      secretKey: keys.signingKey!,
    );
    return (
      version: header.version,
      space: header.space,
      event: header.event,
      device: header.device,
      actor: header.actor,
      epoch: header.epoch,
      policyVersion: header.policyVersion,
      baseHead: header.baseHead,
      nonce: encode(nonce),
      ciphertext: encode(cipher),
      signature: encode(signature),
    );
  }

  test('cross_open', () async {
    expect(
      await run('cross_open'),
      equals(['50000', 'BAD_TAG', 'BAD_SIGNATURE']),
    );
  });
  test('Dart produces exact JS-readable bytes', () {
    final box = fixture(
      utf8.encode(jsonEncode(f['payload'])),
      decode(v['nonce']),
    );
    expect(box.ciphertext, v['ciphertext']);
    expect(box.signature, v['signature']);
  });
  test('production sealing uses fresh nonces', () async {
    final Event event = (header: header, payload: f['payload']);
    final box = await sealEvent(event, keys);
    expect(
      box,
      fixture(utf8.encode(jsonEncode(event.payload)), decode(box.nonce)),
    );
    expect(box.nonce, isNot((await sealEvent(event, keys)).nonce));
    expect((await openEvent(box, keys)).value?.payload, event.payload);
  });
  test('reject ambiguous authenticated payloads', () async {
    for (final bytes in [
      for (final raw in data['invalidPayloads']) utf8.encode(raw),
      Uint8List.fromList([123, 34, 255, 34, 58, 49, 125]),
    ]) {
      final box = fixture(bytes, keys.sodium.randombytes.buf(24));
      expect((await openEvent(box, keys)).error, 'INVALID_JSON');
    }
  });
  test('refuse unsafe nested values before sealing', () async {
    for (final raw in data['invalidPayloads'].skip(1)) {
      final Event event = (header: header, payload: jsonDecode(raw));
      await expectLater(sealEvent(event, keys), throwsArgumentError);
    }
  });
}
