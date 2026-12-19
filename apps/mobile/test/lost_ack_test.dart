import 'dart:io';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/sync.dart';

void main() {
  test('lost_ack', () async {
    final box = jsonDecode(
      File('../../contracts/sync.json').readAsStringSync(),
    ) as Json;
    Json disk = {
      'rows': List.generate(
        6,
        (i) => {
          'seq': '${i + 1}',
          'box': {...box, 'event': '$i', 'baseHead': '$i'},
        },
      ),
      'pending': null,
    };
    final server = List<Json>.from(disk['rows']);
    int attempts = 0;
    Future<void> run([Json? next]) => flush(
      disk,
      next,
      save: (s) async {
        disk = jsonDecode(jsonEncode(s));
      },
      send: (e) async {
        expect(e, box);
        if (attempts++ == 0) {
          server.add({'seq': '7', 'box': e});
          throw StateError('offline');
        }
        return {'seq': '7', 'event': e['event']};
      },
      pull: (n) async => {
        'items': server.skip(n).toList(),
        'head': '${server.length}',
      },
      verify: (r) async => true,
    );
    await expectLater(run(box), throwsStateError);
    expect(disk['pending'], box);
    await run();
    expect(
      [
        server.last['seq'],
        disk['rows'].last['seq'],
        server.where((r) => r['box']['event'] == box['event']).length,
      ],
      ['7', '7', 1],
    );
    expect(attempts, 2);
    expect(disk['pending'], isNull);
    disk['rows'][2]['seq'] = '8';
    await expectLater(run(), throwsStateError);
  });
}
