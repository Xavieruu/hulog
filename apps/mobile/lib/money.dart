import 'result.dart';

typedef Minor = int;
const _maxTotal = 9007199254740991;
final _amount = RegExp(r'^([0-9]{1,9})(?:\.([0-9]{1,2}))?$');

Result<Minor> parseMinor(String text) {
  final match = _amount.firstMatch(text);
  if (match != null) {
    final value = int.parse(match[1]! + (match[2] ?? '').padRight(2, '0'));
    if (value > 0) return Result.success(value);
  }
  return const Result.failure('INVALID_INTEGER');
}

bool isLarge(Minor value) => value >= 10000000;

String formatMinor(Minor value) {
  RangeError.checkValueInInterval(value, 0, _maxTotal);
  final whole = (value ~/ 100).toString().replaceAllMapped(
    RegExp(r'(\d)(?=(\d{3})+$)'),
    (m) => '${m[1]},',
  );
  final fraction = value % 100;
  return fraction == 0
      ? '₱$whole'
      : '₱$whole.${fraction.toString().padLeft(2, '0')}';
}

Minor sumMinor(Iterable<Minor> deltas) {
  var total = BigInt.zero;
  final limit = BigInt.from(_maxTotal);
  for (final delta in deltas) {
    total += BigInt.from(delta);
    if (total.isNegative || total > limit) {
      throw RangeError('Balance out of range');
    }
  }
  return total.toInt();
}
