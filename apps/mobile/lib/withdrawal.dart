import 'models.dart';
import 'money.dart';
import 'result.dart';

// Read from a verified jar projection for each event. Shared writers must
// append against that same head. A null confirmation means offline.
class WithdrawalContext {
  final String actor, now;
  final Map<String, String> roles;
  final int balance;
  final int? confirmedMinor;
  final bool requireApproval, memberWithdrawal;
  const WithdrawalContext({
    required this.actor,
    required this.now,
    required this.roles,
    required this.balance,
    required this.confirmedMinor,
    this.requireApproval = false,
    this.memberWithdrawal = false,
  });
}

// Replay in log order, one instance per jar. Only POSTED entries debit the ledger.
class Withdrawals {
  final String jarId;
  final bool shared;
  final _records = <String, ({Entry entry, int basis, Approval? approval})>{};
  Withdrawals(this.jarId, {required this.shared});

  Approval? approval(String id) => _records[id]?.approval;

  bool _eligible(WithdrawalContext ctx, String id) {
    final role = ctx.roles[id];
    return role == 'owner' ||
        (shared &&
            (role == 'admin' || (role == 'member' && ctx.memberWithdrawal)));
  }

  String? _checkBalance(WithdrawalContext ctx, int amount) {
    if (ctx.balance < 0 ||
        ctx.balance > 9007199254740991 ||
        (shared && ctx.confirmedMinor != ctx.balance)) {
      return 'STALE';
    }
    return amount > ctx.balance ? 'INSUFFICIENT' : null;
  }

  Result<Entry> submit(
    WithdrawalContext ctx,
    String id,
    String amount, [
    String reason = '',
  ]) {
    if (id.trim().isEmpty || _records.containsKey(id)) {
      return const Result.failure('INVALID_ID');
    }
    if (!_eligible(ctx, ctx.actor)) return const Result.failure('DENIED');
    if (shared && ctx.confirmedMinor == null) {
      return const Result.failure('OFFLINE');
    }
    if (shared && reason.trim().isEmpty) {
      return const Result.failure('REASON_REQUIRED');
    }
    final parsed = parseMinor(amount);
    if (!parsed.ok) return Result.failure(parsed.error!);
    final error = _checkBalance(ctx, parsed.value!);
    if (error != null) return Result.failure(error);
    final pending = shared && ctx.requireApproval;
    if (pending &&
        !ctx.roles.keys.any(
          (other) => other != ctx.actor && _eligible(ctx, other),
        )) {
      return const Result.failure('NEED_TWO');
    }
    final Entry entry = (
      id: id,
      jarId: jarId,
      type: 'withdrawal',
      amountMinor: parsed.value.toString(),
      recorderId: ctx.actor,
      effectiveAt: ctx.now,
      recordedAt: ctx.now,
      note: reason.trim(),
      status: pending ? 'PENDING' : 'POSTED',
      revision: 1,
      contributorId: null,
      reference: null,
      denominations: null,
    );
    final Approval? request = pending
        ? (
            id: id,
            entryId: id,
            revision: 1,
            requesterId: ctx.actor,
            state: 'PENDING',
            decisionBy: null,
            decidedAt: null,
          )
        : null;
    _records[id] = (entry: entry, basis: ctx.balance, approval: request);
    return Result.success(entry);
  }

  Result<Entry> decide(WithdrawalContext ctx, String id, String action) {
    final record = _records[id];
    final request = record?.approval;
    if (record == null || request == null || request.state != 'PENDING') {
      return const Result.failure('CLOSED');
    }
    if (ctx.confirmedMinor == null) return const Result.failure('OFFLINE');
    final self = ctx.actor == request.requesterId;
    if (action == 'cancel') {
      if (!self || !ctx.roles.containsKey(ctx.actor)) {
        return const Result.failure('DENIED');
      }
    } else {
      if (action != 'approve' && action != 'reject') {
        return const Result.failure('DENIED');
      }
      if (self) return const Result.failure('SELF_DENIED');
      if (!_eligible(ctx, ctx.actor)) return const Result.failure('DENIED');
      if (action == 'approve') {
        if (!ctx.requireApproval || !_eligible(ctx, request.requesterId)) {
          return const Result.failure('DENIED');
        }
        if (record.basis != ctx.balance) return const Result.failure('STALE');
        final error = _checkBalance(ctx, int.parse(record.entry.amountMinor));
        if (error != null) return Result.failure(error);
      }
    }
    final state = action == 'approve'
        ? 'APPROVED'
        : action == 'reject'
        ? 'REJECTED'
        : 'CANCELLED';
    final Approval decision = (
      id: id,
      entryId: id,
      revision: request.revision,
      requesterId: request.requesterId,
      state: state,
      decisionBy: ctx.actor,
      decidedAt: ctx.now,
    );
    final old = record.entry;
    final Entry entry = (
      id: id,
      jarId: jarId,
      type: old.type,
      amountMinor: old.amountMinor,
      recorderId: old.recorderId,
      effectiveAt: action == 'approve' ? ctx.now : old.effectiveAt,
      recordedAt: old.recordedAt,
      note: old.note,
      status: action == 'approve' ? 'POSTED' : state,
      revision: old.revision,
      contributorId: null,
      reference: null,
      denominations: null,
    );
    _records[id] = (entry: entry, basis: record.basis, approval: decision);
    return Result.success(entry);
  }
}
