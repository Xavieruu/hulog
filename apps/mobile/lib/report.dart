import 'models.dart';
import 'period.dart';

class Bucket {
  int gross = 0, out = 0, balance = 0;
}

class Report {
  int gross = 0, out = 0, count = 0, largest = 0, days = 0, balance = 0;
  int get net => gross - out;
  int get average => count == 0 ? 0 : (gross / count).round();
  final members = <String, int>{};
  final shares = <String, double>{};
  final buckets = <String, Bucket>{};
}

Report summarize(
  Iterable<Entry> entries, {
  String from = '',
  String to = '',
  String zone = manila,
  String? jarId,
  int opening = 0,
  bool local = false,
}) {
  final r = Report()..balance = opening;
  final daily = <String, Bucket>{};
  final active = <String>{};
  for (final e in entries) {
    if ((jarId != null && e.jarId != jarId) ||
        (e.status != 'POSTED' && !(local && e.status == 'pending'))) {
      continue;
    }
    final day = localDay(e.effectiveAt, zone);
    if (to.isNotEmpty && day.compareTo(to) >= 0) continue;
    final amount = int.parse(e.amountMinor);
    RangeError.checkValueInInterval(amount, 0, 9007199254740991);
    if (day.compareTo(from) < 0) {
      r.balance += e.type == 'withdrawal' ? -amount : amount;
      continue;
    }
    final point = daily.putIfAbsent(day, Bucket.new);
    if (e.type == 'opening') {
      point.balance += amount;
      continue;
    }
    if (e.type == 'withdrawal') {
      r.out += amount;
      point.out += amount;
      continue;
    }
    r.gross += amount;
    point.gross += amount;
    r.count++;
    active.add(day);
    if (amount > r.largest) r.largest = amount;
    final id = e.contributorId;
    if (id != null) r.members[id] = (r.members[id] ?? 0) + amount;
  }
  r.days = active.length;
  for (final n in [r.gross, r.out, r.balance]) {
    RangeError.checkValueInInterval(n, 0, 9007199254740991);
  }
  if (r.gross > 0) {
    for (final m in r.members.entries) {
      r.shares[m.key] = 100 * m.value / r.gross;
    }
  }
  final keys = daily.keys.toList()..sort();
  if (keys.isEmpty && from.isEmpty) return r;
  final first = from.isEmpty ? keys.first : from;
  final end = to.isEmpty ? (keys.isEmpty ? first : shift(keys.last, 1)) : to;
  final span = civil(end).difference(civil(first)).inDays;
  final width = span > 730
      ? 4
      : span > 62 || from.isEmpty
      ? 7
      : 10;
  for (var d = civil(first); d.isBefore(civil(end));) {
    r.buckets[isoDay(d).substring(0, width)] = Bucket();
    d = switch (width) {
      10 => d.add(const Duration(days: 1)),
      7 => DateTime.utc(d.year, d.month + 1),
      _ => DateTime.utc(d.year + 1),
    };
  }
  for (final day in keys) {
    final point = daily[day]!, bucket = r.buckets[day.substring(0, width)]!;
    bucket.gross += point.gross;
    bucket.out += point.out;
    bucket.balance += point.balance;
  }
  for (final point in r.buckets.values) {
    r.balance += point.balance + point.gross - point.out;
    RangeError.checkValueInInterval(r.balance, 0, 9007199254740991);
    point.balance = r.balance;
  }
  return r;
}
