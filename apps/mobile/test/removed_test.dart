import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/rotation.dart';

void main() {
  test('removed', () async {
    var posts = 0;
    final saved = <String>[];
    final result = await deliverShared(
      {'member': 'old', 'sealed': 'private'},
      'new',
      () async {
        posts++;
      },
      (s) async {
        saved.add(s);
      },
    );
    expect([result, saved.single == 'private', posts], ['REJECTED', true, 0]);
  });
}
