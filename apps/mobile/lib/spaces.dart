import 'dart:async';
import 'dart:convert';

import 'history.dart';
import 'dashboard.dart';
import 'ledger.dart' show JarLedger;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:qr_flutter/qr_flutter.dart';

import 'device_keys.dart';
import 'money.dart';
import 'shared.dart';
import 'sync.dart';
import 'vault.dart';

class Spaces extends StatefulWidget {
  final AccountClient client;
  final Uint8List secrets;
  final Vault vault;
  const Spaces(this.client, this.secrets, this.vault, {super.key});
  @override
  State<Spaces> createState() => _SpacesState();
}

class _SpacesState extends State<Spaces> {
  late final api = Shared(widget.client, widget.secrets, widget.vault);
  late final Timer timer;
  List<Json> spaces = [], requests = [];
  SharedView? view;
  List<Json> controls = [], backups = [], inbox = [];
  Future<void> refreshControls() async {
    final panel = await api.call('/v1/lifecycle');
    controls = rows(panel['items']);
    backups = rows(panel['backups']);
    inbox = rows((await api.call('/v1/inbox'))['items']);
  }

  Widget control(
    String id,
    String member,
    String action,
    String title,
  ) => TextButton(
    onPressed: busy
        ? null
        : () => confirm(
            title,
            'Space ${id.substring(0, 8)}. ${action == "purge" ? "This cannot be undone." : "Confirm to continue."}',
            () async {
              await api.call('/v1/spaces/$id/lifecycle', {
                'action': action,
                'member': member,
              });
              await refreshControls();
            },
          ),
    child: Text(title),
  );
  Json? invite;
  String? draft, selected;
  String note = '';
  bool busy = false, online = true;
  bool alive() => mounted && !api.c.signingOut;
  @override
  void initState() {
    super.initState();
    timer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (ModalRoute.of(context)?.isCurrent == true) run();
    });
    run();
  }

  @override
  void dispose() {
    timer.cancel();
    view?.dispose();
    super.dispose();
  }

  Future<void> run([
    Future<dynamic> Function()? action,
    bool snapshot = false,
  ]) async {
    if (!alive() || api.c.sharing || busy) return;
    api.c.sharing = true;
    setState(() {
      busy = true;
      note = '';
    });
    try {
      await action?.call();
      if (!alive()) return;
      final list = await api.list();
      draft = await api.drain(list);
      online = true;
      spaces = list;
      final s =
          spaces.where((i) => i['id'] == selected).firstOrNull ??
          spaces.firstOrNull;
      if (s == null || s['id'] != view?.s['id']) {
        view?.dispose();
        view = null;
      }
      selected = s?['id'];
      requests = rows((await api.call('/v1/my-requests'))['items']);
      if (s != null && alive()) {
        final next = await api.read(s, alive, snapshot);
        if (snapshot &&
            view != null &&
            view!.s['head'] == s['head'] &&
            view!.s['policyVersion'] == s['policyVersion'] &&
            view!.ledger.jars.map((j) => j['total']).join(',') !=
                next.ledger.jars.map((j) => j['total']).join(',')) {
          next.dispose();
          throw StateError('Balance mismatch');
        }
        if (snapshot) {
          note = 'Restored and synced';
        }
        if (!alive()) {
          next.dispose();
          return;
        }
        view?.dispose();
        view = next;
      }
    } on ApiError catch (e) {
      if (e.status == 403) {
        view?.dispose();
        view = null;
      }
      note = switch (e.status) {
        403 => 'Access changed. Refresh your spaces.',
        404 => 'Code unavailable. Ask for a new invitation.',
        409 => 'The space changed. Refresh and check before retrying.',
        429 => 'Too many attempts. Try again later.',
        _ => 'Could not sync. Please retry.',
      };
    } on LedgerError catch (e) {
      note = e.message;
    } on StateError catch (e) {
      note = e.message == 'Missing keys'
          ? 'Ask a manager to share history with this device.'
          : 'Check your pending draft and refresh the space.';
    } catch (_) {
      online = false;
      note = 'Sync paused. Saved drafts stay on this device. Retry when connected.';
    } finally {
      if (view != null && selected != view!.s['id']) {
        view!.dispose();
        view = null;
      }
      if (!spaces.any((item) => item['id'] == selected)) selected = null;
      api.c.sharing = false;
      if (mounted) setState(() => busy = false);
    }
  }

  String short(String id) => id.substring(0, 8);
  String label(String id) => id == view!.s['actor']
      ? 'You'
      : '${view!.former.any((m) => m['id'] == id) ? 'Former' : 'Member'} · ${short(id)}';
  Future<String?> prompt(
    String title, {
    String? hint,
    List<String>? choices,
    bool amount = false,
  }) async {
    var value = choices?.first ?? '';
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (hint != null) Text(hint),
            if (choices != null)
              DropdownButtonFormField<String>(
                initialValue: value,
                items: [
                  for (final item in choices)
                    DropdownMenuItem(value: item, child: Text(item)),
                ],
                onChanged: (v) => value = v!,
              )
            else if (hint == null)
              TextField(
                autofocus: true,
                maxLength: amount ? 12 : 80,
                keyboardType: amount
                    ? const TextInputType.numberWithOptions(decimal: true)
                    : TextInputType.text,
                decoration: InputDecoration(labelText: title),
                onChanged: (v) => value = v.trim(),
              ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () {
              if (hint == null && choices == null && value.length > 80) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Please shorten the name.')),
                );
                return;
              }
              if (value.isNotEmpty || hint != null) Navigator.pop(ctx, value);
            },
            child: const Text('Confirm'),
          ),
        ],
      ),
    );
  }

  Future<void> confirm(
    String title,
    String hint,
    Future<dynamic> Function() action,
  ) async {
    if (await prompt(title, hint: hint) != null) await run(action);
  }

  Future<void> deposit(SharedView v, Json j) async {
    final input = await prompt('Amount in pesos', amount: true);
    if (input == null) return;
    final amount = parseMinor(input).value;
    if (!mounted || amount == null) {
      if (mounted) {
        setState(
          () => note = 'Enter a positive peso amount with up to two decimals.',
        );
      }
      return;
    }
    final people = {for (final m in v.members) label(m['id']): m['id']};
    var credit = v.s['actor'];
    if (manage(v.s['role'])) {
      final pick = await prompt(
        'Credit to',
        choices: ['You', ...people.keys.where((name) => name != 'You')],
      );
      if (pick == null || !mounted) return;
      credit = people[pick];
    }
    await confirm(
      'Record ${formatMinor(amount)}?',
      '${j['name']} · ${label(credit)}',
      () => v.post({
        'kind': 'deposit',
        'jar': j['id'],
        'credit': credit,
        'amount': '$amount',
        'at': '${DateTime.now().millisecondsSinceEpoch}',
      }),
    );
  }

  Widget approval(SharedView v, Json request) {
    final id = request['id'];
    final targets = v.targets.where((t) => t['member'] == id).toList();
    final String? root = targets.firstOrNull?['rootPublic'];
    final fingerprint = root == null
        ? 'Unavailable'
        : decode(root)
              .take(8)
              .map((b) => b.toRadixString(16).padLeft(2, '0'))
              .join()
              .toUpperCase();
    final path = '/v1/join-requests/$id/decision';
    return Column(
      children: [
        Text('Request ${short(id)} · $fingerprint'),
        Wrap(
          children: [
            FilledButton(
              onPressed: !v.ready || root == null
                  ? null
                  : () async {
                      final role = await prompt(
                        'Verify fingerprint',
                        hint:
                            'Compare $fingerprint with the applicant. Approval shares all past and future jar records.',
                        choices: [
                          'member',
                          'viewer',
                          if (v.s['role'] == 'owner') 'admin',
                        ],
                      );
                      if (role != null) {
                        await run(
                          () => api.call(path, {
                            'accept': true,
                            'role': role,
                            'verifiedKey': root,
                            'grants': v.grant(targets),
                          }),
                        );
                      }
                    },
              child: const Text('Approve'),
            ),
            TextButton(
              onPressed: () => run(
                () => api.call(path, {'accept': false, 'role': 'member'}),
              ),
              child: const Text('Decline'),
            ),
          ],
        ),
      ],
    );
  }

  Widget member(SharedView v, Json m) {
    final id = m['id'], self = id == v.s['actor'], role = v.s['role'];
    final path = '${v.base}/members/$id';
    Future<void> change(Json patch) => run(
      () =>
          api.call(path, {'version': v.s['policyVersion'], ...patch}, 'PATCH'),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            CircleAvatar(
              radius: 6,
              backgroundColor: HSLColor.fromAHSL(
                1,
                (137.5 * m['colorSlot']) % 360,
                .6,
                .48,
              ).toColor(),
            ),
            const SizedBox(width: 8),
            Flexible(child: Text('${label(id)} · ${m['role']}')),
          ],
        ),
        Wrap(
          children: [
            if (self)
              TextButton(
                onPressed: () async {
                  final slot = await prompt(
                    'My color',
                    choices: [
                      for (var i = 0; i < 20; i++)
                        if (!v.members.any(
                          (x) => x['id'] != id && x['colorSlot'] == i,
                        ))
                          'Color ${i + 1}',
                    ],
                  );
                  if (slot != null) {
                    await change({'slot': int.parse(slot.split(' ').last) - 1});
                  }
                },
                child: const Text('My color'),
              ),
            if (!self && role == 'owner')
              TextButton(
                onPressed: () async {
                  final next = await prompt(
                    'Change role',
                    choices: ['member', 'viewer', 'admin'],
                  );
                  if (next != null) await change({'role': next});
                },
                child: const Text('Change role'),
              ),
            if (manage(role) && v.ready)
              TextButton(
                onPressed: () => run(
                  () => api.call('${v.base}/history-keys', {
                    'member': id,
                    'grants': v.grant(
                      v.devices.where((t) => t['member'] == id),
                    ),
                  }),
                ),
                child: const Text('Share history with devices'),
              ),
            if (m['role'] != 'owner' &&
                (self ||
                    role == 'owner' ||
                    (role == 'admin' && m['role'] != 'admin')))
              TextButton(
                onPressed: () => confirm(
                  'End membership?',
                  'Past contributions stay in the jars.',
                  () => api.call(path, null, 'DELETE'),
                ),
                child: Text(self ? 'Leave space' : 'Remove'),
              ),
          ],
        ),
      ],
    );
  }

  Widget invitation(Json i) {
    const host = String.fromEnvironment(
      'HULOG_WEB_URL',
      defaultValue: 'http://127.0.0.1:3298',
    );
    final link = '$host/#join=${i['code']}';
    return Column(
      children: [
        QrImageView(data: link, size: 180, backgroundColor: Colors.white),
        SelectableText('${i['code']} · Single use · 24 hours'),
        Wrap(
          children: [
            TextButton(
              onPressed: () => Clipboard.setData(ClipboardData(text: link)),
              child: const Text('Copy link'),
            ),
            TextButton(
              onPressed: () => run(() async {
                await api.call('/v1/invites/${i['id']}', null, 'DELETE');
                invite = null;
              }),
              child: const Text('Revoke invitation'),
            ),
          ],
        ),
      ],
    );
  }

  List<Widget> content(SharedView v) {
    final Json? local = draft == null ? null : jsonDecode(draft!);
    final l = v.ledger, role = v.s['role'], canPost = v.ready && draft == null;
    return [
      Text(
        '${l.name} · ${v.members.length}/20 members',
        style: Theme.of(context).textTheme.titleMedium,
      ),
      Text(
        'Collective balance · ${formatMinor(sumMinor(l.jars.map<int>((j) => j['total'])))}',
        style: Theme.of(context).textTheme.headlineMedium,
      ),
      Text(
        "My gross contributions · ${formatMinor(sumMinor([for (final j in l.jars)
          for (final e in (j['ledger'] as JarLedger).value)
            if (e.status == 'POSTED' && e.type == 'deposit' && e.contributorId == v.s['actor']) int.parse(e.amountMinor)]))}",
      ),
      if (!v.ready)
        const Text('Waiting for the owner to refresh the shared keys.'),
      if (manage(role)) ...[
        Wrap(
          children: [
            TextButton(
              onPressed: () => run(() async {
                invite = {
                  ...await api.call('${v.base}/invites', {
                    'expiresInHours': 24,
                  }),
                  'space': selected,
                };
              }),
              child: const Text('Create invitation'),
            ),
            TextButton(
              onPressed: !canPost
                  ? null
                  : () async {
                      final name = await prompt('New shared jar');
                      if (name != null) {
                        await run(() => v.post({'kind': 'jar', 'name': name}));
                      }
                    },
              child: const Text('Add jar'),
            ),
          ],
        ),
        if (invite?['space'] == selected) invitation(invite!),
        for (final r in v.requests) approval(v, r),
      ],
      for (final j in l.jars) ...[
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(j['name']),
          subtitle: Text(formatMinor(j['total'])),
          onLongPress: role == 'owner'
              ? () => confirm(
                  'Move jar to Trash?',
                  'Restore within 30 days.',
                  () async {
                    await api.call('${v.base}/lifecycle', {
                      'action': 'hide',
                      'member': j['id'],
                    });
                    await refreshControls();
                  },
                )
              : null,
          trailing: role == 'viewer'
              ? null
              : FilledButton(
                  onPressed: canPost ? () => deposit(v, j) : null,
                  child: const Text('Maghulog'),
                ),
        ),
        ExpansionTile(
          key: ValueKey('report-${j['id']}'),
          title: Text("Stats · ${j['name']}"),
          tilePadding: EdgeInsets.zero,
          children: [
            Stats(
              (j['ledger'] as JarLedger).value,
              actor: v.s['actor'],
              label: label,
            ),
          ],
        ),
        ExpansionTile(
          key: ValueKey(j['id']),
          tilePadding: EdgeInsets.zero,
          title: Text("History and withdrawals · ${j['name']}"),
          children: [
            History(
              ledger: j['ledger'],
              role: role,
              actor: v.s['actor'],
              label: label,
              online:
                  online &&
                  v.ready &&
                  (draft == null || local?['jar'] == j['id']),
              managers: v.members.where((m) => manage(m['role'])).length,
              conflict:
                  local?['space'] == v.s['id'] &&
                      local?['jar'] == j['id'] &&
                      ['correct', 'void', 'restore'].contains(local?['kind'])
                  ? local
                  : null,
              discard: () => run(api.clear),
              send: (change, replace) => run(
                () => v.post({
                  'kind': change['kind'],
                  'jar': j['id'],
                  'at': '${DateTime.now().millisecondsSinceEpoch}',
                  for (final k in ['target', 'previous', 'reason', 'amount'])
                    if (change[k] != null) k: change[k],
                }, replaceId: replace ? (local?['event']) : null),
              ),
            ),
          ],
        ),
      ],
      ExpansionTile(
        tilePadding: EdgeInsets.zero,
        title: const Text('Members and permissions'),
        children: [for (final m in v.members) member(v, m)],
      ),
      Text(
        'Deposit notifications',
        style: Theme.of(context).textTheme.titleMedium,
      ),
      if (l.activity.isEmpty) const Text('No deposits yet.'),
      for (final r in l.activity)
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(
            '${r['data']['credit'] == v.s['actor'] && r['actor'] != v.s['actor'] ? 'You were credited · ' : ''}${label(r['data']['credit'])} · ${formatMinor(int.parse(r['data']['amount']))} · ${l.jars.firstWhere((j) => j['id'] == r['data']['jar'])['name']}',
          ),
          subtitle: Text(
            'Recorded by ${label(r['actor'])} · ${DateTime.fromMillisecondsSinceEpoch(int.parse(r['data']['at']), isUtc: true).add(const Duration(hours: 8)).toString().substring(0, 16)} PHT',
          ),
        ),
    ];
  }

  @override
  Widget build(BuildContext context) => AbsorbPointer(
    absorbing: busy,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'Shared spaces',
                style: Theme.of(context).textTheme.titleLarge,
              ),
            ),
            if (view != null)
              IconButton(
                tooltip: 'Restore latest shared backup',
                onPressed: () => run(null, true),
                icon: const Icon(Icons.restore),
              ),
            IconButton(
              tooltip: 'Refresh',
              onPressed: () => run(),
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        ExpansionTile(
          title: const Text('Inbox · Ownership & Trash'),
          onExpansionChanged: (open) {
            if (open) {
              run(refreshControls);
            }
          },
          children: [
            for (final i in inbox)
              ListTile(
                leading: Icon(
                  i['read_at'] == null
                      ? Icons.mark_email_unread_outlined
                      : Icons.mail_outline,
                ),
                title: Text(i['kind']),
                subtitle: i['space'] == null
                    ? null
                    : Text(i['space'].substring(0, 8)),
                onTap: i['space'] == null
                    ? null
                    : () => run(() async {
                        selected = i['space'];
                      }),
              ),
            if (inbox.isNotEmpty)
              TextButton(
                onPressed: () => run(() async {
                  await api.call('/v1/inbox/read', {'all': true});
                  await refreshControls();
                }),
                child: const Text('Mark all read'),
              ),
            for (final b in backups)
              ListTile(
                title: Text('Backup · ${b['space'].substring(0, 8)}'),
                subtitle: Text(b['day'] ?? 'Waiting for first backup'),
              ),
            for (final i in controls) ...[
              ListTile(
                title: Text('Space ${i['id'].substring(0, 8)}'),
                subtitle: i['eligible_at'] == null
                    ? null
                    : Text('Eligible from ${i['eligible_at']}'),
              ),
              for (final a in i['actions'])
                control(i['id'], a['member'], a['action'], a['title']),
            ],
          ],
        ),
        if (busy) const LinearProgressIndicator(),
        if (note.isNotEmpty) Text(note),
        if (draft != null) ...[
          const Text(
            'Private draft · upload declined. Check history before recording again.',
          ),
          TextButton(
            onPressed: () => confirm(
              'Copy private draft?',
              'The clipboard will contain unencrypted details.',
              () => Clipboard.setData(ClipboardData(text: draft!)),
            ),
            child: const Text('Copy private draft'),
          ),
          TextButton(
            onPressed: () => confirm(
              'Discard draft?',
              'This deletes your private copy.',
              api.clear,
            ),
            child: const Text('Discard draft'),
          ),
        ],
        Wrap(
          children: [
            OutlinedButton(
              onPressed: draft != null
                  ? null
                  : () async {
                      final name = await prompt('Space name');
                      if (name != null) {
                        await run(() async {
                          selected = await api.create(name, alive);
                        });
                      }
                    },
              child: const Text('Create space'),
            ),
            TextButton(
              onPressed: () async {
                final code = await prompt('Invite code or link');
                if (code != null) {
                  await run(
                    () => api.call('/v1/join-requests', {
                      'code': code.split('#join=').last,
                      'confirm': true,
                    }),
                  );
                }
              },
              child: const Text('Request to join'),
            ),
          ],
        ),
        for (final r in requests)
          Text(
            'Request ${short(r['id'])} · ${r['status']}${r['status'] == 'pending' ? '\nYour fingerprint ${r['fingerprint'].substring(0, 16).toUpperCase()}' : ''}',
          ),
        if (spaces.isNotEmpty)
          DropdownButton<String>(
            isExpanded: true,
            value: selected,
            items: [
              for (final s in spaces)
                DropdownMenuItem<String>(
                  value: s['id'],
                  child: Text('Space ${short(s['id'])} · ${s['role']}'),
                ),
            ],
            onChanged: (value) => run(() async {
              selected = value;
            }),
          ),
        if (view != null) ...content(view!),
        const Divider(),
      ],
    ),
  );
}
