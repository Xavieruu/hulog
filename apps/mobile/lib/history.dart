import 'package:material_ui/material_ui.dart';

import 'ledger.dart';
import 'money.dart';

String _money(String amount) => formatMinor(int.parse(amount));
String _date(String at) =>
    '${DateTime.parse(at).toUtc().add(const Duration(hours: 8)).toString().substring(0, 16)} PHT';

class History extends StatefulWidget {
  final JarLedger ledger;
  final String actor, role;
  final bool online;
  final int managers;
  final String Function(String) label;
  final LedgerRow? conflict;
  final void Function(LedgerRow, bool) send;
  final VoidCallback discard;
  const History({
    super.key,
    required this.ledger,
    required this.actor,
    required this.role,
    required this.online,
    required this.managers,
    required this.label,
    required this.send,
    required this.discard,
    this.conflict,
  });
  @override
  State<History> createState() => _HistoryState();
}

class _HistoryState extends State<History> {
  String query = '', filter = 'All';
  int limit = 10;

  Future<void> change(String kind, [String? target, int? previous]) async {
    final form = GlobalKey<FormState>();
    String reason = '', amount = '';
    final needsAmount = kind == 'withdrawal' || kind == 'correct';
    final accepted = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Confirm $kind'),
        content: SingleChildScrollView(
          child: Form(
            key: form,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (needsAmount)
                  TextFormField(
                    decoration: const InputDecoration(
                      labelText: 'New amount in pesos',
                    ),
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    validator: (s) => parseMinor(s ?? '').ok
                        ? null
                        : 'Enter a positive peso amount',
                    onSaved: (s) => amount = parseMinor(s!).value.toString(),
                  ),
                TextFormField(
                  decoration: const InputDecoration(labelText: 'Reason'),
                  maxLength: 250,
                  validator: (s) =>
                      (s ?? '').trim().isEmpty ? 'Enter a reason' : null,
                  onSaved: (s) => reason = s!.trim(),
                ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Back'),
          ),
          FilledButton(
            onPressed: () {
              if (form.currentState!.validate()) {
                form.currentState!.save();
                Navigator.pop(context, true);
              }
            },
            child: const Text('Confirm'),
          ),
        ],
      ),
    );
    if (accepted == true &&
        mounted &&
        widget.online &&
        widget.conflict == null) {
      widget.send({
        'kind': kind,
        'reason': reason,
        'target': ?target,
        if (previous != null) 'previous': '$previous',
        if (needsAmount) 'amount': amount,
      }, false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.ledger, actor = widget.actor, local = widget.conflict;
    final manager = widget.role == 'owner' || widget.role == 'admin';
    final canWrite = widget.online && local == null && widget.role != 'viewer';
    final remote = l.versions[local?['target']]?.last;
    final previous = int.tryParse(local?['previous'] ?? '') ?? 0;
    final original =
        remote != null && previous > 0 && previous <= remote.revision
        ? l.versions[remote.id]![previous - 1]
        : null;
    final entries = l.value.reversed.where((e) {
      final member = e.contributorId ?? e.recorderId;
      return (filter == 'All' ||
              filter == e.type ||
              (filter == 'Mine' && member == actor)) &&
          [
            widget.label(member),
            widget.label(e.recorderId),
            member,
            e.note,
            e.reference,
            _money(e.amountMinor),
            int.parse(e.amountMinor) / 100,
          ].join(' ').toLowerCase().contains(query.trim().toLowerCase());
    }).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (!widget.online)
          const Text('Offline or waiting for sync. Changes need a connection.'),
        if (widget.role == 'viewer') const Text('View only'),
        if (local != null && remote != null && original != null) ...[
          const Text('Review competing changes'),
          const Text('ORIGINAL'),
          Text('${_money(original.amountMinor)} · ${original.status}'),
          const Text('LOCAL'),
          Text(
            "${local['kind']} ${_money(local['amount'] ?? original.amountMinor)} · ${local['reason']}",
          ),
          const Text('REMOTE'),
          Text('${_money(remote.amountMinor)} · ${remote.status}'),
          Wrap(
            children: [
              TextButton(
                onPressed: widget.discard,
                child: const Text('Keep remote'),
              ),
              TextButton(
                onPressed:
                    widget.online &&
                        (manager ||
                            (widget.role == 'member' &&
                                remote.recorderId == actor))
                    ? () => widget.send({
                        ...local,
                        'previous': '${remote.revision}',
                      }, true)
                    : null,
                child: const Text('Apply local edit'),
              ),
            ],
          ),
        ],
        if (manager)
          Wrap(
            children: [
              TextButton(
                onPressed:
                    canWrite && (!l.requireApproval || widget.managers >= 2)
                    ? () => change('withdrawal')
                    : null,
                child: const Text('Withdraw'),
              ),
              TextButton(
                onPressed:
                    canWrite && (l.requireApproval || widget.managers >= 2)
                    ? () => widget.send({
                        'kind': l.requireApproval ? 'direct' : 'dual',
                      }, false)
                    : null,
                child: Text(
                  l.requireApproval
                      ? 'Switch to direct withdrawals'
                      : 'Require a second approval',
                ),
              ),
              if (widget.managers < 2)
                const Text('Approval needs two active managers.'),
            ],
          ),
        if (l.pending.isNotEmpty) const Text('Awaiting approval'),
        for (final request in l.pending.values)
          Builder(
            builder: (context) {
              final row = request.row;
              final LedgerRow d = row['data'];
              final target = l.versions[d['target']]?.last;
              final stale =
                  request.basis != l.total ||
                  (target != null && '${target.revision}' != d['previous']);
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    "${widget.label(row['actor'])} · ${d['kind']} ${_money(d['amount'] ?? target!.amountMinor)} · ${d['reason']}",
                  ),
                  if (stale)
                    const Text(
                      'Balance or entry changed. Submit a fresh request.',
                    ),
                  Wrap(
                    children: [
                      for (final kind
                          in row['actor'] == actor
                              ? ['cancel']
                              : manager
                              ? ['approve', 'reject']
                              : <String>[])
                        TextButton(
                          onPressed: canWrite && !(kind == 'approve' && stale)
                              ? () => widget.send({
                                  'kind': kind,
                                  'target': row['id'],
                                }, false)
                              : null,
                          child: Text(kind),
                        ),
                    ],
                  ),
                ],
              );
            },
          ),
        Text(
          'Financial history',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        TextField(
          decoration: const InputDecoration(labelText: 'Search history'),
          onChanged: (s) => setState(() {
            query = s;
            limit = 10;
          }),
        ),
        Wrap(
          spacing: 4,
          children: [
            for (final name in ['All', 'Mine', 'deposit', 'withdrawal'])
              ChoiceChip(
                label: Text(name),
                selected: filter == name,
                onSelected: (_) => setState(() {
                  filter = name;
                  limit = 10;
                }),
              ),
          ],
        ),
        if (entries.isEmpty) const Text('No matching entries.'),
        for (final e in entries.take(limit))
          Column(
            key: ValueKey(e.id),
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Divider(),
              Text(
                "${e.type} · ${_money(e.amountMinor)} · ${widget.label(e.contributorId ?? e.recorderId)} ${e.status == 'VOID' ? '· Voided' : ''} ${e.note ?? ''}",
              ),
              Text(
                '${_date(e.effectiveAt)} · Recorded by ${widget.label(e.recorderId)}',
              ),
              if (e.revision > 1)
                ExpansionTile(
                  title: const Text('Revisions'),
                  children: [
                    for (final v in l.versions[e.id]!)
                      Text(
                        'v${v.revision} · ${_money(v.amountMinor)} · ${v.status}',
                      ),
                  ],
                ),
              if (canWrite &&
                  (manager || (e.recorderId == actor && e.type == 'deposit')))
                Wrap(
                  children: [
                    for (final kind
                        in e.status == 'VOID'
                            ? ['restore']
                            : ['correct', 'void'])
                      TextButton(
                        onPressed: () => change(kind, e.id, e.revision),
                        child: Text(kind[0].toUpperCase() + kind.substring(1)),
                      ),
                  ],
                ),
            ],
          ),
        if (entries.length > limit)
          TextButton(
            onPressed: () => setState(() => limit += 10),
            child: const Text('Show more'),
          ),
        ExpansionTile(
          title: Text('Activity (${l.activity.length})'),
          children: [
            for (final r in l.activity.reversed)
              Text(
                "${_date(DateTime.fromMillisecondsSinceEpoch(int.parse(r['data']['at']), isUtc: true).toIso8601String())} · ${widget.label(r['actor'])} · ${r['data']['kind']} ${r['data']['reason'] ?? ''} ${r['data']['target'] ?? ''}",
              ),
          ],
        ),
      ],
    );
  }
}
