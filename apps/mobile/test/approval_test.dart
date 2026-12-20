import 'package:flutter_test/flutter_test.dart';
import 'package:hulog/withdrawal.dart';

const roles = {'a': 'owner', 'b': 'admin', 'c': 'member', 'd': 'viewer'};
WithdrawalContext context(
  String actor, {
  int balance = 100000,
  bool online = true,
  bool approval = true,
  bool members = false,
  Map<String, String> active = roles,
}) => WithdrawalContext(
  actor: actor,
  roles: active,
  balance: balance,
  confirmedMinor: online ? balance : null,
  now: '2026-12-21T01:00:00.000Z',
  requireApproval: approval,
  memberWithdrawal: members,
);

void main() {
  test('approval', () {
    final jar = Withdrawals('jar', shared: true);
    expect(
      jar.submit(context('a'), 'first', '800', 'Trip').value?.status,
      'PENDING',
    );
    final self = jar.decide(context('a'), 'first', 'approve');
    final stale = jar.decide(context('b', balance: 90000), 'first', 'approve');
    expect(jar.approval('first')?.state, 'PENDING');
    expect(
      jar
          .submit(context('a', balance: 90000), 'second', '800', 'Trip')
          .value
          ?.status,
      'PENDING',
    );
    final posted = jar.decide(
      context('b', balance: 90000),
      'second',
      'approve',
    );
    expect(
      [self.error, stale.error, posted.value?.status],
      ['SELF_DENIED', 'STALE', 'POSTED'],
    );
    expect(jar.approval('second')?.decisionBy, 'b');
    expect(jar.approval('second')?.requesterId, 'a');
    expect(jar.approval('second')?.state, 'APPROVED');
    expect(jar.decide(context('b'), 'second', 'approve').error, 'CLOSED');
  });
  test('personal withdrawals work offline within the balance', () {
    final jar = Withdrawals('personal', shared: false);
    final ctx = context('a', online: false);
    expect(jar.submit(ctx, 'one', '1000.01').error, 'INSUFFICIENT');
    expect(jar.submit(ctx, 'one', '0').error, 'INVALID_INTEGER');
    final entry = jar.submit(ctx, 'one', '1000').value!;
    expect(entry.type, 'withdrawal');
    expect(entry.status, 'POSTED');
    expect(entry.amountMinor, '100000');
    expect(jar.submit(ctx, 'one', '1').error, 'INVALID_ID');
  });
  test('shared withdrawals require confirmation, a reason and permission', () {
    final jar = Withdrawals('jar', shared: true);
    final ctx = context('c', approval: false, members: true);
    expect(jar.submit(context('c'), 'x', '1', 'Trip').error, 'DENIED');
    expect(jar.submit(ctx, 'x', '1', ' ').error, 'REASON_REQUIRED');
    expect(
      jar.submit(context('a', online: false), 'x', '1', 'Trip').error,
      'OFFLINE',
    );
    final stale = WithdrawalContext(
      actor: 'a',
      roles: roles,
      balance: 100000,
      confirmedMinor: 500,
      now: ctx.now,
    );
    expect(jar.submit(stale, 'x', '1', 'Trip').error, 'STALE');
    final entry = jar.submit(ctx, 'x', '1.25', ' Trip ').value!;
    expect(entry.status, 'POSTED');
    expect(entry.amountMinor, '125');
    expect(entry.note, 'Trip');
  });
  test(
    'recheck both participants and close cancelled or rejected requests',
    () {
      final jar = Withdrawals('jar', shared: true);
      final solo = context('a', active: {'a': 'owner', 'd': 'viewer'});
      expect(jar.submit(solo, 'x', '1', 'Trip').error, 'NEED_TWO');
      jar.submit(context('a'), 'x', '1', 'Trip');
      jar.submit(context('a'), 'y', '1', 'Trip');
      final removed = context('b', active: {'b': 'admin'});
      for (final ctx in [removed, context('d'), context('c')]) {
        expect(jar.decide(ctx, 'x', 'approve').error, 'DENIED');
      }
      expect(
        jar.decide(context('b', online: false), 'x', 'approve').error,
        'OFFLINE',
      );
      expect(jar.decide(context('b'), 'x', 'cancel').error, 'DENIED');
      expect(
        jar.decide(context('a'), 'x', 'cancel').value?.status,
        'CANCELLED',
      );
      expect(jar.decide(context('b'), 'y', 'reject').value?.status, 'REJECTED');
      for (final id in ['x', 'y']) {
        expect(jar.decide(context('b'), id, 'approve').error, 'CLOSED');
      }
    },
  );
}
