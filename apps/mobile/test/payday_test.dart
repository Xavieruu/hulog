import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/schedule.dart';

void main() {
  test('payday', () {
    List<String> days(int year, List<int> days) => nextDates(
      {'days': days, 'hour': 12},
      DateTime.utc(year, 2),
    ).map((n) => n.toUtc().toIso8601String().substring(0, 10)).toList();
    expect(days(2028, [15, 30]), ['2028-02-15', '2028-02-29']);
    expect(days(2027, [30, 31]), ['2027-02-28', '2027-03-30']);
    final start = DateTime.utc(2028, 2);
    final rule = {
      'interval': 14,
      'anchor': '2028-02-01',
      'hour': 23,
      'quiet': [22, 7],
    };
    final first = nextDates(rule, start);
    expect(first.first, DateTime.utc(2028, 2, 1, 23));
    expect(
      nextDates({
        ...rule,
        'skip': first.first.millisecondsSinceEpoch,
      }, start).first,
      first.last,
    );
    expect(
      nextDates({
        'interval': 1,
        'zone': 'UTC',
        'hour': 12,
        'snooze': start.millisecondsSinceEpoch + 1,
      }, start).first.millisecondsSinceEpoch,
      start.millisecondsSinceEpoch + 1,
    );
  });
}
