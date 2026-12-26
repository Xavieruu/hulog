import 'package:timezone/timezone.dart' as tz;

import 'period.dart';

List<DateTime> nextDates(Map<String, dynamic> r, DateTime after) {
  final zone = r['zone'] ?? manila;
  DateTime day(String d) => DateTime.parse('${d}T00:00:00Z');
  final start = day(localDay(after.millisecondsSinceEpoch.toString(), zone));
  final anchor = day(r['anchor'] ?? '1970-01-01');
  final location = zone == 'UTC' ? tz.UTC : tz.getLocation(zone);
  final dates = <int>{};
  if ((r['snooze'] ?? 0) > after.millisecondsSinceEpoch) dates.add(r['snooze']);
  for (int i = -1; i < 99 && dates.length < 3; i++) {
    final d = start.add(Duration(days: i)),
        last = DateTime.utc(d.year, d.month + 1, 0).day,
        diff = d.difference(anchor).inDays;
    if (r['interval'] != null
        ? diff < 0 || diff % r['interval'] != 0
        : !(r['days'] as List).any((v) => (v > last ? last : v) == d.day)) {
      continue;
    }
    int hour = r['hour'], minute = r['minute'] ?? 0, offset = 0;
    if (r['quiet'] != null) {
      final from = r['quiet'][0], to = r['quiet'][1];
      if (from > to ? hour >= from || hour < to : hour >= from && hour < to) {
        if (from > to && hour >= from) offset = 1;
        hour = to;
        minute = 0;
      }
    }
    final n = tz.TZDateTime(
      location,
      d.year,
      d.month,
      d.day + offset,
      hour,
      minute,
    ).millisecondsSinceEpoch;
    if (n > after.millisecondsSinceEpoch && n != r['skip']) dates.add(n);
  }
  return (dates.toList()..sort())
      .take(2)
      .map((n) => DateTime.fromMillisecondsSinceEpoch(n, isUtc: true))
      .toList();
}
