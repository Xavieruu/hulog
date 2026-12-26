import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';

import 'crypto.dart';
import 'device_keys.dart';
import 'guest.dart';
import 'models.dart';
import 'money.dart';
import 'rotation.dart';
import 'sync.dart';
import 'vault.dart';

({List<Json> pending, int count, int total, bool verified}) preview(
  List<Json> source,
  List<Json> remote,
) {
  final index = {for (final item in remote) item['id']: item};
  if (index.length != remote.length ||
      source.map((item) => item['id']).toSet().length != source.length) {
    throw StateError('Duplicate record');
  }
  final pending = source.where((item) {
    final old = index[item['id']];
    if (old != null && jsonEncode(old) != jsonEncode(item)) {
      throw StateError('Conflicting record');
    }
    return old == null;
  }).toList();
  return (
    pending: pending,
    count: source.where((r) => r['jarId'] != null).length,
    total: sumMinor(
      source.map<int>(
        (r) =>
            r['opening'] ??
            (r['type'] == 'withdrawal' ? -1 : 1) * int.parse(r['amountMinor']),
      ),
    ),
    verified: source.isNotEmpty && pending.isEmpty,
  );
}

Envelope decodeEnvelope(Json e) => (
  version: e['version'],
  space: e['space'],
  event: e['event'],
  device: e['device'],
  actor: e['actor'],
  epoch: e['epoch'],
  policyVersion: e['policyVersion'],
  baseHead: e['baseHead'],
  nonce: e['nonce'],
  ciphertext: e['ciphertext'],
  signature: e['signature'],
);
Json encodeEnvelope(Envelope e) => {
  'version': e.version,
  'space': e.space,
  'event': e.event,
  'device': e.device,
  'actor': e.actor,
  'epoch': e.epoch,
  'policyVersion': e.policyVersion,
  'baseHead': e.baseHead,
  'nonce': e.nonce,
  'ciphertext': e.ciphertext,
  'signature': e.signature,
};

Future<List<Json>> syncAccount(
  AccountClient c,
  Uint8List secrets,
  Vault vault,
  List<Json> source,
  bool confirm,
  bool Function() alive,
) async {
  const path = '/v1/spaces';
  final spaces = (await c.call(path))['items'] as List;
  for (final item in spaces) {
    if (item['rotating'] == true && item['role'] == 'owner' && alive()) {
      try {
        await rotate(c, item['id'], alive);
      } on ApiError catch (e) {
        if (e.status != 409) rethrow;
      }
    }
  }
  Json? space = spaces.where((s) => s['kind'] == 'personal').firstOrNull;
  if (space == null) {
    if (!confirm) return [];
    space = await c.call(
      path,
      method: 'POST',
      data: {'space': guestId(), 'actor': guestId(), 'kind': 'personal'},
    );
  }
  final id = space['id'],
      actor = space['actor'],
      epoch = space['epoch'],
      policy = space['policyVersion'];
  final endpoint = '$path/$id/events', scope = '${c.user}/$id/${c.device}';
  var disk = await vault.loadLog(scope);
  final root = c.pair(secrets.sublist(0, 32));
  final public = root.publicKey;
  root.dispose();
  final spaceKey = c.epochKey(secrets, epoch);
  final records = <String, Json>{};
  try {
    final verified = Set<Json>.identity();
    Future<bool> verify(Json row) async {
      if (verified.contains(row)) return alive();
      final box = decodeEnvelope(row['box']);
      if (!alive() ||
          box.space != id ||
          box.actor != actor ||
          row['user'] != c.user ||
          box.epoch > epoch ||
          box.policyVersion != policy) {
        return false;
      }
      final signed = jsonEncode([
        'hulog-device-v1',
        c.user,
        box.device,
        row['signingPublic'],
        row['boxPublic'],
      ]);
      if (!c.sodium.crypto.sign.verifyDetached(
        message: bytes(signed),
        signature: decode(row['certificate']),
        publicKey: public,
      )) {
        return false;
      }
      final historical = c.epochKey(secrets, box.epoch);
      final opened = await openEvent(
        box,
        Keys(
          sodium: c.sodium,
          spaceKey: historical,
          verifyKey: decode(row['signingPublic']),
        ),
      ).whenComplete(historical.dispose);
      final payload = opened.value?.payload;
      if (payload == null || payload['kind'] != 'guest-v1') return false;
      final Json r = jsonDecode(payload['data']);
      if (r['id'] != box.event) return false;
      if (r['type'] == 'deposit' || r['type'] == 'withdrawal') {
        if (records[r['jarId']]?['name'] == null ||
            int.tryParse(r['effectiveAt']) == null ||
            int.tryParse(r['amountMinor']) == null) {
          return false;
        }
      } else if (r['name'] is! String ||
          r['opening'] is! int ||
          r['opened'] is! String) {
        return false;
      }
      verified.add(row);
      records[box.event] = r;
      return true;
    }

    Future<void> deliver([Json? next]) => flush(
      disk,
      next,
      verify: verify,
      save: (state) async {
        await vault.saveLog(scope, state);
        disk = state;
      },
      pull: (after) => c.call('$endpoint?after=$after'),
      send: (box) async {
        if (!alive()) throw StateError('Locked');
        try {
          return await c.call(
            endpoint,
            method: 'POST',
            data: box,
            requestId: box['event'],
          );
        } on ApiError catch (e) {
          if (e.status == 409) {
            if (box['epoch'] < epoch) {
              await vault.saveLog(scope, {
                'rows': disk['rows'],
                'pending': null,
              });
            }
            return null;
          }
          rethrow;
        }
      },
    );
    await deliver();
    if (confirm) {
      for (final item in preview(source, records.values.toList()).pending) {
        if (!alive()) throw StateError('Locked');
        if (preview([item], records.values.toList()).pending.isEmpty) continue;
        final box = await sealEvent(
          (
            header: (
              version: 1,
              space: id as String,
              event: item['id'] as String,
              device: c.device!,
              actor: actor as String,
              epoch: epoch as int,
              policyVersion: policy as int,
              baseHead: '${disk['rows'].length}',
            ),
            payload: {'kind': 'guest-v1', 'data': jsonEncode(item)},
          ),
          Keys(
            sodium: c.sodium,
            spaceKey: spaceKey,
            verifyKey: c.signing!.publicKey,
            signingKey: c.signing!.secretKey,
          ),
        );
        await deliver(encodeEnvelope(box));
      }
    }
    final result = records.values.toList();
    preview(result, result);
    return result;
  } finally {
    spaceKey.dispose();
  }
}

class Migration extends StatefulWidget {
  final AccountClient client;
  final Uint8List secrets;
  final Vault vault;
  final List<Json> source;
  final Future<void> Function() archive;
  const Migration({
    super.key,
    required this.client,
    required this.secrets,
    required this.vault,
    required this.source,
    required this.archive,
  });
  @override
  State<Migration> createState() => _MigrationState();
}

class _MigrationState extends State<Migration> {
  bool busy = false, failed = false, archived = false;
  List<Json> remote = [];
  late final Timer poll;
  @override
  void initState() {
    super.initState();
    refresh();
    poll = Timer.periodic(const Duration(seconds: 30), (_) => refresh());
  }

  @override
  void dispose() {
    poll.cancel();
    super.dispose();
  }

  Future<void> refresh([bool confirm = false]) async {
    final client = widget.client;
    if (busy || client.syncing || client.signingOut) return;
    client.syncing = true;
    setState(() {
      busy = true;
      failed = false;
    });
    try {
      final rows = await syncAccount(
        widget.client,
        widget.secrets,
        widget.vault,
        widget.source,
        confirm,
        () => mounted,
      );
      preview(widget.source, rows);
      if (mounted) remote = rows;
    } catch (_) {
      failed = true;
    } finally {
      client.syncing = false;
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final plan = preview(widget.source, remote);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Account jars', style: Theme.of(context).textTheme.titleLarge),
        for (final jar in remote.where((r) => r['name'] != null)) jarView(jar),
        if (remote.isEmpty && !busy && !failed)
          const Text('No account jars yet.'),
        OutlinedButton(
          onPressed: busy ? null : () => refresh(),
          child: Text(busy ? 'Syncing…' : 'Sync now'),
        ),
        if (failed)
          const Text(
            'Sync paused. Check your connection and retry. Your guest copy is safe.',
          ),
        if (!archived && widget.source.isNotEmpty) ...[
          Text(
            plan.verified ? 'Guest copy verified' : 'Merge preview',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          Text(
            '${widget.source.length - plan.count} jars · ${plan.count} entries · ${formatMinor(plan.total)} including opening balances',
          ),
          if (plan.verified)
            OutlinedButton(
              onPressed: busy || failed
                  ? null
                  : () async {
                      try {
                        await widget.archive();
                        if (mounted) setState(() => archived = true);
                      } catch (_) {
                        if (mounted) setState(() => failed = true);
                      }
                    },
              child: const Text('Archive guest copy on this device'),
            )
          else ...[
            Text(
              'Copy ${plan.pending.length} new records to this account. Existing records stay in place.',
            ),
            FilledButton(
              onPressed: busy || failed ? null : () => refresh(true),
              child: const Text('Confirm merge'),
            ),
          ],
        ],
        const Divider(),
      ],
    );
  }

  Widget jarView(Json jar) {
    final entries = remote.where((e) => e['jarId'] == jar['id']);
    final amount = sumMinor([
      jar['opening'],
      for (final e in entries)
        (e['type'] == 'withdrawal' ? -1 : 1) * int.parse(e['amountMinor']),
    ]);
    return ExpansionTile(
      title: Text("${jar['name']} · ${formatMinor(amount)}"),
      children: [
        Text("Opened ${jar['opened']} · ${formatMinor(jar['opening'])}"),
        for (final e in entries)
          Text(
            "${manilaDay(DateTime.fromMillisecondsSinceEpoch(int.parse(e['effectiveAt'])))} · ${e['type'] == 'withdrawal' ? '−' : ''}${formatMinor(int.parse(e['amountMinor']))} ${e['note'] ?? ''}",
          ),
      ],
    );
  }
}
