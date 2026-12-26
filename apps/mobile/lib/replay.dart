import 'dart:convert';

import 'package:crypto/crypto.dart';

import 'models.dart';
import 'crypto.dart';

typedef Item = ({String seq, Envelope box});
typedef Grant = ({
  String actor,
  String device,
  int policyVersion,
  int epoch,
  bool granted,
  String role,
  Keys keys,
});
typedef ReplayView = ({
  String id,
  String appliedSeq,
  String balanceMinor,
  List<List<String>> quarantine,
  String status,
  String digest,
});

/// Replay serially per space using trusted sequence wrappers, the local
/// checkpoint and historical grants from outside the envelope. Refetch
/// pending items after restart. This prototype projects deposits only.
class Replay {
  final String space;
  final Grant? Function(String) lookup;
  final _pending = <String, Envelope>{};
  final List<List<String>> _rejected;
  BigInt _head, _balance;
  Replay(this.space, this.lookup, {ReplayView? checkpoint})
    : _head = BigInt.parse(checkpoint?.appliedSeq ?? '0'),
      _balance = BigInt.parse(checkpoint?.balanceMinor ?? '0'),
      _rejected = [
        for (final row in checkpoint?.quarantine ?? const <List<String>>[])
          [...row],
      ] {
    if (checkpoint != null && checkpoint.id != space) {
      throw ArgumentError('Wrong checkpoint space');
    }
  }

  Future<Result<ReplayView>> replay(List<Item> events, String cursor) async {
    if (cursor != _head.toString() ||
        events.any((e) => !RegExp(r'^[1-9][0-9]*$').hasMatch(e.seq))) {
      return const Result.failure('INVALID_INTEGER');
    }
    for (final item in events) {
      if (BigInt.parse(item.seq) > _head) _pending[item.seq] = item.box;
    }
    var status = 'READY';
    while (_pending.isNotEmpty) {
      final seq = (_head + BigInt.one).toString();
      final box = _pending[seq];
      if (box == null) {
        status = 'WAIT_FOR_$seq';
        break;
      }
      if (box.version != 1) {
        status = 'UNSUPPORTED_VERSION';
        break;
      }
      final grant = lookup(seq);
      if (grant == null) {
        status = 'MISSING_KEYS';
        break;
      }
      final error = await _apply(box, grant);
      if (error != null) _rejected.add([seq, error]);
      _head += BigInt.one;
      _pending.remove(seq);
    }
    final appliedSeq = _head.toString(), balanceMinor = _balance.toString();
    final quarantine = [
      for (final row in _rejected) [...row],
    ];
    final digest = sha256
        .convert(
          utf8.encode(
            jsonEncode([space, appliedSeq, balanceMinor, quarantine]),
          ),
        )
        .toString();
    return Result.success((
      id: space,
      appliedSeq: appliedSeq,
      balanceMinor: balanceMinor,
      quarantine: quarantine,
      status: status,
      digest: digest,
    ));
  }

  Future<String?> _apply(Envelope b, Grant g) async {
    if (!RegExp(r'^(0|[1-9][0-9]*)$').hasMatch(b.baseHead)) {
      return 'INVALID_ENVELOPE';
    }
    if (b.space != space ||
        b.baseHead != _head.toString() ||
        b.actor != g.actor ||
        b.device != g.device ||
        b.epoch != g.epoch ||
        b.policyVersion != g.policyVersion ||
        !g.granted ||
        !['owner', 'admin', 'member'].contains(g.role)) {
      return 'UNAUTHORIZED';
    }
    final opened = await openEvent(b, g.keys);
    if (!opened.ok) return opened.error;
    final payload = opened.value!.payload;
    if (payload['type'] != 'deposit') return 'INVALID_ACTION';
    final amount = payload['amountMinor'];
    if (amount is! String || !RegExp(r'^[1-9][0-9]{0,10}$').hasMatch(amount)) {
      return 'INVALID_AMOUNT';
    }
    final total = _balance + BigInt.parse(amount);
    if (total > BigInt.from(9007199254740991)) return 'OVERFLOW';
    _balance = total;
    return null;
  }
}
