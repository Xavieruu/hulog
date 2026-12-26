import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/restore.dart';
import 'package:crypto/crypto.dart';

import 'dart:convert';

void main() {
  test('stale_snapshot', () async {
    const archive = '["jar"]';
    Future<Map<String, dynamic>> run(String input) => restore(
      'u',
      's',
      input,
      () async => {
        'account': 'u',
        'space': 's',
        'digest': base64Url
            .encode(sha256.convert(utf8.encode(archive)).bytes)
            .replaceAll('=', ''),
        'hidden': ['jar'],
        'grants': [],
        'suffix': ['new'],
        'total': '2',
      },
      (rows) async => {
        'jars': [
          for (final id in rows) {'id': id},
        ],
        'total': '2',
      },
    );
    final view = await run(archive);
    expect(view['jars'], [
      {'id': 'new'},
    ]);
    String? error;
    try {
      await run('[]');
    } on FormatException catch (e) {
      error = e.message;
    }
    expect(
      [
        view['jars'].where((j) => j['id'] == 'jar').length,
        view['grants'].length,
        error,
      ],
      [0, 0, 'BAD_DIGEST'],
    );
  });
}
