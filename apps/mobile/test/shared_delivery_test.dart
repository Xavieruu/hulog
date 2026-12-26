import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/device_keys.dart';
import 'package:hulog/shared.dart';
import 'package:hulog/sync.dart';
import 'package:hulog/vault.dart';

class _Store extends Fake implements Vault {
  Json state = {};
  @override
  Future<Json> loadLog(String scope) async => state;
  @override
  Future<void> saveLog(String scope, Json state) async {
    this.state = state;
  }
}

class _Client extends Fake implements AccountClient {
  @override
  String get user => 'u';
  @override
  String get device => 'd';
  final space = <String, dynamic>{
    'id': 's',
    'actor': 'a',
    'head': '1',
    'kind': 'shared',
  };
  final requests = <String?>[];
  @override
  Future<Json> call(
    String path, {
    String method = 'GET',
    Object? data,
    bool proof = true,
    String? requestId,
  }) async {
    if (path == '/v1/spaces') {
      return {
        'items': [space],
      };
    }
    requests.add(requestId);
    if (requests.length == 1) throw StateError('lost');
    return {'seq': '2'};
  }
}

void main() {
  test('lost acknowledgement retries the same stored event', () async {
    final c = _Client(),
        store = _Store(),
        api = Shared(c, Uint8List(64), store);
    final draft = <String, dynamic>{
      'pending': {'space': 's', 'event': 'e', 'baseHead': '1'},
      'member': 'a',
      'sealed': 'sealed',
    };
    await api.stage(draft, false);
    await expectLater(api.drain([c.space]), throwsStateError);
    expect(store.state['pending']['event'], 'e');
    await api.drain([c.space]);
    expect(c.requests, ['e', 'e']);
    expect(store.state['pending'], isNull);
    await api.stage(draft, true);
    expect(store.state['rejected'], true);
  });
}
