import 'package:timezone/data/latest.dart' as db;
import 'package:timezone/timezone.dart' as tz;

typedef DayRange = ({String from, String to});
const manila = 'Asia/Manila';
bool _ready = false;
String isoDay(DateTime d) => d.toIso8601String().substring(0, 10);
String localDay(String at, [String zone = manila]) {
  if (!_ready) {
    db.initializeTimeZones();
    _ready = true;
  }
  final millis = int.tryParse(at);
  final time = millis == null
      ? DateTime.parse(at)
      : DateTime.fromMillisecondsSinceEpoch(millis, isUtc: true);
  return isoDay(
    tz.TZDateTime.from(time, zone == 'UTC' ? tz.UTC : tz.getLocation(zone)),
  );
}

// Use UTC solely as a calendar for civil dates, even across DST changes.
DateTime civil(String day) => DateTime.parse('${day}T00:00:00Z');
String shift(String day, int n) => isoDay(civil(day).add(Duration(days: n)));
DayRange custom(String from, String last) {
  if (from.compareTo(last) > 0 ||
      isoDay(civil(from)) != from ||
      isoDay(civil(last)) != last) {
    throw const FormatException('Invalid range');
  }
  return (from: from, to: shift(last, 1));
}

DayRange calendar(String day, String kind, [int start = 1]) {
  if (kind == 'all') return (from: '', to: '');
  final d = civil(day);
  switch (kind) {
    case 'day':
      return (from: day, to: shift(day, 1));
    case 'week':
      final from = shift(day, -((d.weekday - start) % 7));
      return (from: from, to: shift(from, 7));
    case 'month':
      return (
        from: isoDay(DateTime.utc(d.year, d.month)),
        to: isoDay(DateTime.utc(d.year, d.month + 1)),
      );
    case 'year':
      return (
        from: isoDay(DateTime.utc(d.year)),
        to: isoDay(DateTime.utc(d.year + 1)),
      );
    default:
      throw const FormatException('Invalid period');
  }
}

DayRange period(String at, String zone, String kind, [int start = 1]) =>
    calendar(localDay(at, zone), kind, start);
