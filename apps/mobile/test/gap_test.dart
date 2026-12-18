import 'dart:io';
import 'dart:ffi';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:sodium/sodium.dart';
import 'package:hulog/crypto.dart';
import 'package:hulog/replay.dart';

Uint8List decode(String s) => base64Url.decode(base64Url.normalize(s));
final data = jsonDecode(File('../../contracts/crypto.json').readAsStringSync());
late Keys keys;
final f = data['cross_open'], h = f['header'];
Grant policy(String seq, {bool granted = true, String role = 'member'}) => (
  actor: h['actor'],
  device: h['device'],
  policyVersion: 1,
  epoch: 1,
  granted: granted,
  role: role,
  keys: keys,
);
Future<Item> post(int n, String amount) async {
  final Header header = (
    version: 1,
    space: h['space'],
    event: (h['event'] as String).replaceRange(34, 36, (10 + n).toString()),
    device: h['device'],
    actor: h['actor'],
    epoch: 1,
    policyVersion: 1,
    baseHead: (n - 1).toString(),
  );
  final box = await sealEvent((
    header: header,
    payload: {'type': 'deposit', 'amountMinor': amount},
  ), keys);
  return (seq: n.toString(), box: box);
}

Future<List<String>> run(String name) async {
  final fixture = jsonDecode(
    File('../../contracts/replay.json').readAsStringSync(),
  )[name];
  final amounts = fixture['amounts'];
  final one = await post(1, amounts[0]),
      two = await post(2, amounts[1]),
      three = await post(3, amounts[2]);
  final client = Replay(h['space'], policy);
  final first = await client.replay([one, three], '0');
  expect(first.error, isNull);
  expect(first.value!.balanceMinor, '10000');
  final next = await client.replay([two], '1');
  expect(next.value!.digest, fixture['digest']);
  final last = await client.replay([three], '3');
  expect(last.value!.digest, next.value!.digest);
  return [first.value!.status, next.value!.balanceMinor];
}

void main() {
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
  test('gap', () async {
    expect(await run('gap'), equals(['WAIT_FOR_2', '50000']));
  });
  test('quarantine bad amounts and historical permissions', () async {
    final client = Replay(
      h['space'],
      (seq) => policy(
        seq,
        granted: seq != '3',
        role: seq == '4' ? 'viewer' : 'member',
      ),
    );
    final amounts = ['01', '100000000000', '1', '1', '99999999999'];
    final result = await client.replay([
      for (var i = 0; i < amounts.length; i++) await post(i + 1, amounts[i]),
    ], '0');
    expect(result.value!.balanceMinor, '99999999999');
    expect(result.value!.appliedSeq, '5');
    expect(result.value!.quarantine, [
      ['1', 'INVALID_AMOUNT'],
      ['2', 'INVALID_AMOUNT'],
      ['3', 'UNAUTHORIZED'],
      ['4', 'UNAUTHORIZED'],
    ]);
  });
  test('pause missing keys and unsupported versions', () async {
    final one = await post(1, '1'), b = one.box;
    final future = (
      seq: '1',
      box: (
        version: 2,
        space: b.space,
        event: b.event,
        device: b.device,
        actor: b.actor,
        epoch: b.epoch,
        policyVersion: b.policyVersion,
        baseHead: b.baseHead,
        nonce: b.nonce,
        ciphertext: b.ciphertext,
        signature: b.signature,
      ),
    );
    final missing = await Replay(h['space'], (_) => null).replay([one], '0');
    expect(missing.value!.status, 'MISSING_KEYS');
    final unsupported = await Replay(h['space'], policy).replay([future], '0');
    expect(unsupported.value!.status, 'UNSUPPORTED_VERSION');
    expect(unsupported.value!.appliedSeq, '0');
  });

  test('overflow from a checkpoint preserves the previous balance', () async {
    final ReplayView checkpoint = (
      id: h['space'],
      appliedSeq: '0',
      balanceMinor: '9007199254740990',
      quarantine: [],
      status: 'READY',
      digest: '',
    );
    final client = Replay(h['space'], policy, checkpoint: checkpoint);
    final result = await client.replay([
      await post(1, '1'),
      await post(2, '1'),
    ], '0');
    expect(result.value!.balanceMinor, '9007199254740991');
    expect(result.value!.quarantine, [
      ['2', 'OVERFLOW'],
    ]);
  });
}
