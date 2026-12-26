import 'models.dart';
import 'withdrawal.dart';

typedef LedgerRow = Map<String, dynamic>;
bool _manager(String role) => role == 'owner' || role == 'admin';
String? _instant(dynamic s) => s is String && RegExp(r'^\d{1,15}$').hasMatch(s)
    ? DateTime.fromMillisecondsSinceEpoch(
        int.parse(s),
        isUtc: true,
      ).toIso8601String()
    : null;

class JarLedger {
  final versions = <String, List<Entry>>{};
  final _order = <String, int>{};
  final activity = <LedgerRow>[];
  final pending = <String, ({LedgerRow row, int basis})>{};
  final _approved = <String>{}, _seen = <String>{};
  final errors = <String, String>{};
  String _latest = '';
  int total = 0;
  bool requireApproval = false;
  String? affected;
  String? get error => errors.values.firstOrNull;
  bool get ok => errors.isEmpty;
  final String jar;
  JarLedger(this.jar);
  List<Entry> get value =>
      versions.values.map((v) => v.last).toList()..sort(_byTime);
  int _byTime(Entry a, Entry b) {
    final cmp = a.effectiveAt.compareTo(b.effectiveAt);
    return cmp != 0 ? cmp : _order[a.id]!.compareTo(_order[b.id]!);
  }

  // Only the verified wrapper supplies identity, policy and sequence.
  String? _apply(LedgerRow event) {
    final LedgerRow data = event['data'];
    final String who = event['actor'];
    final action = data['kind'];
    if (jar.isEmpty ||
        data['jar'] != jar ||
        !_seen.add(event['id']) ||
        _instant(data['at']) == null ||
        data.values.any((v) => v is! String)) {
      return 'INVALID_EVENT';
    }
    if (!_manager(event['role']) && event['role'] != 'member') return 'DENIED';
    if (action == 'dual' || action == 'direct') {
      if (!_manager(event['role'])) return 'DENIED';
      requireApproval = action == 'dual';
      if (!requireApproval) {
        pending.removeWhere(
          (_, request) => request.row['data']['kind'] == 'withdrawal',
        );
      }
      activity.add(event);
      return null;
    }
    final deciding = ['approve', 'reject', 'cancel'].contains(action);
    final request = deciding ? pending[data['target']] : null;
    if (deciding) {
      if (request == null) return 'CLOSED';
      if (action == 'cancel'
          ? who != request.row['actor']
          : who == request.row['actor'] || !_manager(event['role'])) {
        return 'DENIED';
      }
      if (action != 'approve') {
        pending.remove(request.row['id']);
        activity.add(event);
        return null;
      }
      if (request.basis != total || request.row['policy'] != event['policy']) {
        return 'STALE';
      }
    }
    final row = request?.row ?? event;
    final String actor = row['actor'], role = row['role'], id = row['id'];
    final LedgerRow d = row['data'];
    final at = _instant(d['at'])!, time = _instant(data['at'])!;
    final edit = ['correct', 'void', 'restore'].contains(d['kind']);
    if (edit &&
        d['kind'] != 'correct' &&
        (d.containsKey('amount') || d.containsKey('effective'))) {
      return 'INVALID_EVENT';
    }
    final String amount = d['amount'] ?? '';
    if (d['kind'] != 'deposit' &&
        (d['reason'] as String? ?? '').trim().isEmpty) {
      return 'REASON_REQUIRED';
    }
    if ((!edit || d['kind'] == 'correct') &&
        !RegExp(r'^[1-9][0-9]{0,10}$').hasMatch(amount)) {
      return 'INVALID_INTEGER';
    }
    late final Entry candidate;
    if (edit) {
      final old = versions[d['target']]?.last;
      if (old == null) return 'MISSING';
      if (!_manager(role) &&
          (old.recorderId != actor || old.type != 'deposit')) {
        return 'DENIED';
      }
      if (d['previous'] != '${old.revision}') return 'CONFLICT';
      if ((old.status == 'VOID') != (d['kind'] == 'restore')) {
        return 'INVALID_STATE';
      }
      final effective = d['effective'] == null
          ? old.effectiveAt
          : _instant(d['effective']);
      if (effective == null ||
          (d['effective'] != null && effective.compareTo(at) > 0)) {
        return 'INVALID_TIME';
      }
      final correcting = d['kind'] == 'correct';
      candidate = (
        id: old.id,
        jarId: jar,
        type: old.type,
        amountMinor: correcting ? amount : old.amountMinor,
        recorderId: old.recorderId,
        contributorId: old.contributorId,
        effectiveAt: correcting ? effective : old.effectiveAt,
        recordedAt: old.recordedAt,
        note: old.note,
        reference: old.reference,
        denominations: old.denominations,
        status: d['kind'] == 'void' ? 'VOID' : 'POSTED',
        revision: old.revision + 1,
      );
    } else if (d['kind'] == 'withdrawal') {
      final n = int.parse(amount);
      final pesos = '${n ~/ 100}.${(n % 100).toString().padLeft(2, '0')}';
      final posted = Withdrawals(jar, shared: true).submit(
        WithdrawalContext(
          actor: actor,
          roles: {actor: role},
          balance: total,
          confirmedMinor: total,
          now: time,
        ),
        id,
        pesos,
        d['reason'],
      );
      if (!posted.ok) return posted.error;
      final e = posted.value!;
      candidate = (
        id: id,
        jarId: jar,
        type: e.type,
        amountMinor: e.amountMinor,
        recorderId: actor,
        contributorId: null,
        effectiveAt: time,
        recordedAt: at,
        note: e.note,
        reference: null,
        denominations: null,
        status: e.status,
        revision: 1,
      );
    } else if (d['kind'] == 'deposit') {
      if ((d['credit'] ?? '') == '' ||
          (!_manager(role) && d['credit'] != actor)) {
        return 'DENIED';
      }
      candidate = (
        id: id,
        jarId: jar,
        type: 'deposit',
        amountMinor: amount,
        recorderId: actor,
        contributorId: d['credit'],
        effectiveAt: at,
        recordedAt: at,
        note: d['note'] ?? '',
        reference: d['reference'] ?? '',
        denominations: null,
        status: 'POSTED',
        revision: 1,
      );
    } else {
      return 'INVALID_EVENT';
    }

    // Never replace the accepted version until every running balance is valid.
    if (!edit) _order[id] = event['seq'];
    // A new entry at the end cannot change any earlier balance.
    final append = !edit && candidate.effectiveAt.compareTo(_latest) >= 0;
    final proposed = append
        ? [candidate]
        : (versions.values
              .map((v) => v.last)
              .where((e) => e.id != candidate.id)
              .toList()
            ..add(candidate)
            ..sort(_byTime));
    var balance = append ? total : 0;
    for (final entry in proposed) {
      if (entry.status == 'VOID') continue;
      balance +=
          (entry.type == 'withdrawal' ? -1 : 1) * int.parse(entry.amountMinor);
      if (balance < 0) {
        affected = entry.id;
        return 'NEGATIVE_AT_WITHDRAWAL';
      }
      if (balance > 9007199254740991) return 'OVERFLOW';
    }
    if (request == null &&
        candidate.type == 'withdrawal' &&
        (requireApproval || _approved.contains(candidate.id))) {
      pending[id] = (row: row, basis: total);
      activity.add(row);
      return null;
    }
    if (request != null) {
      pending.remove(id);
      _approved.add(candidate.id);
      activity.add(event);
    } else if (edit) {
      activity.add(row);
    }
    if (candidate.effectiveAt.compareTo(_latest) > 0) {
      _latest = candidate.effectiveAt;
    }
    total = balance;
    (versions[candidate.id] ??= []).add(candidate);
    return null;
  }
}

JarLedger project(Iterable<LedgerRow> events) {
  final ledger = JarLedger(events.firstOrNull?['data']['jar'] ?? '');
  for (final row in events) {
    final error = ledger._apply(row);
    if (error != null) ledger.errors[row['id']] = error;
  }
  return ledger;
}
