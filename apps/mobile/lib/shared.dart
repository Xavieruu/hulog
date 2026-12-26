import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart' show sha256;

import 'crypto.dart';
import 'device_keys.dart';
import 'guest.dart';
import 'migration.dart';
import 'ledger.dart' as history;
import 'rotation.dart';
import 'sync.dart';
import 'vault.dart';

bool manage(String role) => role == 'owner' || role == 'admin';
String accessLabel(Json? m) => m == null
    ? 'PENDING'
    : m['leftSeq'] == null
    ? 'FULL_HISTORY'
    : 'FORMER';

class LedgerError implements Exception {
  final String message;
  LedgerError(this.message);
}

typedef Ledger = ({String name, List<Json> jars, List<Json> activity});
List<Json> rows(List data) => List<Json>.from(data);
Ledger project(List<Json> events, List<Json> members) {
  final jars = <Json>[], activity = <Json>[];
  var name = 'Shared space';
  for (final r in events) {
    final Json d = r['data'];
    final int seq = r['seq'];
    final manager = manage(r['role']);
    final String? title = d['name'];
    if (manager && title != null && title.trim().isNotEmpty) {
      if (d['kind'] == 'space') {
        name = title;
        continue;
      }
      if (d['kind'] == 'jar') {
        jars.add({'id': r['id'], 'name': title, 'rows': <Json>[]});
        continue;
      }
    }
    final jar = jars.where((j) => j['id'] == d['jar']).firstOrNull;
    if (jar == null) throw StateError('Unknown jar');
    (jar['rows'] as List<Json>).add(r);
    if (d['kind'] != 'deposit') continue;
    final person = members.where((m) => m['id'] == d['credit']).firstOrNull;
    if (person == null ||
        int.parse(person['joinedSeq']) >= seq ||
        (person['leftSeq'] != null && int.parse(person['leftSeq']) < seq) ||
        (!manager && (r['role'] != 'member' || r['actor'] != d['credit'])) ||
        !RegExp(r'^[1-9][0-9]{0,10}$').hasMatch(d['amount']) ||
        !RegExp(r'^\d{1,15}$').hasMatch(d['at'])) {
      throw StateError('Invalid record');
    }
    activity.add(r);
  }
  for (final jar in jars) {
    final ledger = history.project(jar.remove('rows'));
    jar['ledger'] = ledger;
    jar['total'] = ledger.total;
  }
  return (name: name, jars: jars, activity: activity.reversed.toList());
}

class Shared {
  final AccountClient c;
  final Uint8List secrets;
  final Vault vault;
  Shared(this.c, this.secrets, this.vault);
  String get scope => '${c.user}/shared/${c.device}';
  int get personal => secrets.length ~/ 32 - 1;
  Future<Json> call(String path, [Json? data, String? method]) => c.call(
    path,
    method: method ?? (data == null ? 'GET' : 'POST'),
    data: data,
  );
  Future<List<Json>> list() async =>
      rows((await call('/v1/spaces'))['items'])
          .where((s) => s['kind'] == 'shared')
          .toList();
  Future<void> clear() => vault.saveLog(scope, {'pending': null});
  // Confirm connectivity before queuing. Drain retries only this sealed event.
  Future<void> stage(Json draft, bool conflict) async {
    final active = (await list())
        .where((s) => s['id'] == draft['pending']['space'])
        .firstOrNull;
    if (active == null || active['actor'] != draft['member']) {
      throw LedgerError('Access changed. Refresh your spaces.');
    }
    await vault.saveLog(scope, {...draft, 'rejected': conflict});
  }

  Future<String?> drain(List<Json> spaces) async {
    final draft = await vault.loadLog(scope);
    final Json? pending = draft['pending'];
    if (pending == null) return null;
    final s = spaces.where((i) => i['id'] == pending['space']).firstOrNull;
    Future<void> reject(String _) async {
      draft['rejected'] = true;
      await vault.saveLog(scope, draft);
    }

    if (draft['rejected'] != true) {
      try {
        await deliverShared(draft, s?['actor'], () async {
          final receipt = await c.call(
            '/v1/spaces/${pending['space']}/events',
            method: 'POST',
            data: pending,
            requestId: pending['event'],
          );
          if (int.parse(receipt['seq']) > int.parse(s!['head'])) {
            s['head'] = receipt['seq'];
          }
          await clear();
        }, reject);
      } on ApiError catch (e) {
        if (e.status != 403 && e.status != 409) rethrow;
        await reject(draft['sealed']);
      }
    }
    return draft['rejected'] == true ? draft['sealed'] : null;
  }

  Future<String> create(String name, bool Function() alive) async {
    final s = await call('/v1/spaces', {
      'kind': 'shared',
      'space': guestId(),
      'actor': guestId(),
    });
    await rotate(c, s['id'], alive);
    final view = await read({...s, 'role': 'owner', 'rotating': false}, alive);
    try {
      await view.post({'kind': 'space', 'name': name});
    } finally {
      view.dispose();
    }
    return s['id'];
  }

  Future<SharedView> read(
    Json space,
    bool Function() alive, [
    bool snapshot = false,
  ]) async {
    final view = SharedView(this, space);
    try {
      await view.load(alive, snapshot);
      return view;
    } catch (_) {
      view.dispose();
      rethrow;
    }
  }
}

class SharedView {
  final Shared api;
  final Json s;
  SharedView(this.api, this.s);
  AccountClient get c => api.c;
  String get base => '/v1/spaces/${s['id']}';
  bool get ready => keys.containsKey(s['epoch']) && s['rotating'] == false;
  final keys = <int, Uint8List>{};
  late final List<Json> members, former, devices;
  List<Json> requests = [], targets = [];
  late final Ledger ledger;
  final events = <Json>[];
  int head = 0;
  void dispose() {
    for (final key in keys.values) {
      key.fillRange(0, key.length, 0);
    }
    keys.clear();
  }

  void verify(List message, String signature, String public) {
    if (!c.sodium.crypto.sign.verifyDetached(
      message: bytes(jsonEncode(message)),
      signature: decode(signature),
      publicKey: decode(public),
    )) {
      throw StateError('Invalid signature');
    }
  }

  void certify(Json t) => verify(
    [
      'hulog-device-v1',
      t['user'],
      t['device'],
      t['signingPublic'],
      t['boxPublic'],
    ],
    t['certificate'],
    t['rootPublic'],
  );
  List message(int epoch, String member, String device, String box) => [
    'hulog-rotation-v1',
    s['id'],
    epoch,
    member,
    device,
    box,
  ];
  Uint8List label(int epoch) =>
      bytes(jsonEncode(['shared-key', s['id'], s['actor'], epoch]));
  Future<void> unlock() async {
    final grants = await api.call('$base/grants');
    final aead = c.sodium.crypto.aeadXChaCha20Poly1305IETF;
    for (final b in grants['backups']) {
      final raw = decode(b['sealed']),
          key = c.epochKey(api.secrets, b['personal']);
      try {
        keys[b['epoch']] = aead.decrypt(
          cipherText: raw.sublist(24),
          nonce: raw.sublist(0, 24),
          key: key,
          additionalData: label(b['epoch']),
        );
      } finally {
        key.dispose();
      }
    }
    final pair = c.pair(decode(c.boxSeedEncoded), box: true);
    try {
      for (final g in grants['items']) {
        final int epoch = g['epoch'];
        if (g['recipient'] != c.device || keys.containsKey(epoch)) continue;
        final signer = devices.firstWhere((d) => d['device'] == g['device']);
        certify(signer);
        verify(
          message(epoch, s['actor'], c.device!, g['box']),
          g['signature'],
          signer['signingPublic'],
        );
        final raw = c.sodium.crypto.box.sealOpen(
          cipherText: decode(g['box']),
          publicKey: pair.publicKey,
          secretKey: pair.secretKey,
        );
        keys[epoch] = raw;
        final nonce = c.sodium.randombytes.buf(24),
            key = c.epochKey(api.secrets, api.personal);
        try {
          final cipher = aead.encrypt(
            message: raw,
            nonce: nonce,
            key: key,
            additionalData: label(epoch),
          );
          await api.call('$base/key-backup', {
            'epoch': epoch,
            'personal': api.personal,
            'sealed': encode([...nonce, ...cipher]),
          });
        } finally {
          key.dispose();
        }
      }
    } finally {
      pair.dispose();
    }
  }

  Future<void> load(bool Function() alive, bool snapshot) async {
    if (s['rotating'] == true && s['role'] == 'owner') {
      try {
        await rotate(c, s['id'], alive);
      } on ApiError catch (e) {
        if (e.status != 409) rethrow;
        // Account sync may have published this epoch concurrently.
        final latest = (await api.list()).firstWhere(
          (item) => item['id'] == s['id'],
        );
        if (latest['rotating'] != false || latest['epoch'] != s['epoch']) {
          rethrow;
        }
        s.addAll(latest);
      }
      s['rotating'] = false;
    }
    final dir = await api.call('$base/members');
    members = rows(dir['items']);
    former = rows(dir['former']);
    devices = rows(dir['devices']);
    await unlock();

    List prefix = [];
    if (snapshot) {
      final path = '$base/snapshots';
      final latest = rows((await api.call(path))['items']).firstOrNull;
      if (latest == null) {
        throw StateError('No backup');
      }
      final b = await api.call('$path/${latest['day']}');
      if (b['account'] != c.user ||
          b['space'] != s['id'] ||
          b['currentHead'] != s['head'] ||
          encode(sha256.convert(bytes(b['archive'])).bytes) !=
              latest['digest']) {
        throw StateError('Invalid backup');
      }
      prefix = jsonDecode(b['archive']);
      if (prefix.length != int.parse(latest['head']) ||
          prefix.length > int.parse(s['head'])) {
        throw StateError('Invalid backup');
      }
    }
    while (head < int.parse(s['head'])) {
      if (!alive()) throw StateError('Locked');
      final Json page = head == 0 && prefix.isNotEmpty
          ? {'items': prefix}
          : await api.call('$base/events?after=$head');
      if (page['items'].isEmpty) throw StateError('Missing history');
      for (final r in page['items']) {
        final b = decodeEnvelope(r['box']);
        final signer = devices.firstWhere(
          (d) =>
              d['device'] == b.device &&
              d['member'] == b.actor &&
              d['user'] == r['user'],
        );
        certify(signer);
        if (b.space != s['id'] ||
            b.baseHead != '$head' ||
            r['seq'] != '${head + 1}') {
          throw StateError('Invalid history');
        }
        if (!keys.containsKey(b.epoch)) throw StateError('Missing keys');
        final key = c.sodium.secureCopy(keys[b.epoch]!);
        final opened = await openEvent(
          b,
          Keys(
            sodium: c.sodium,
            spaceKey: key,
            verifyKey: decode(signer['signingPublic']),
          ),
        ).whenComplete(key.dispose);
        events.add({
          'id': b.event,
          'actor': b.actor,
          'role': r['role'],
          'policy': b.policyVersion,
          'seq': ++head,
          'data': opened.value!.payload,
        });
      }
    }
    if (snapshot) {
      final live = (await api.list()).firstWhere((i) => i['id'] == s['id']);
      if (live['actor'] != s['actor'] ||
          live['head'] != s['head'] ||
          live['policyVersion'] != s['policyVersion']) {
        throw StateError('Access changed');
      }
    }
    ledger = project(events, [...members, ...former]);
    final hidden = Set.of(dir['hidden'] as List? ?? []);
    ledger.jars.removeWhere((j) => hidden.contains(j['id']));
    ledger.activity.removeWhere((r) => hidden.contains(r['data']['jar']));
    if (manage(s['role'])) {
      final queue = await api.call('$base/join-requests');
      requests = rows(queue['items']);
      targets = rows(queue['devices']);
    }
  }

  List<Json> grant(Iterable<Json> recipients) {
    final grants = <Json>[];
    for (final t in recipients) {
      if (t['revoked'] == true) continue;
      certify(t);
      for (final entry in keys.entries) {
        final box = encode(
          c.sodium.crypto.box.seal(
            message: entry.value,
            publicKey: decode(t['boxPublic']),
          ),
        );
        grants.add({
          'epoch': entry.key,
          'device': t['device'],
          'box': box,
          'signature': c.sign(
            message(entry.key, t['member'], t['device'], box),
            c.signing!,
          ),
        });
      }
    }
    return grants;
  }

  Future<void> post(Json data, {String? replaceId}) async {
    final draft = await api.vault.loadLog(api.scope);
    final Json? prior = draft['pending'];
    if (!ready ||
        (prior != null &&
            !(draft['rejected'] == true &&
                prior['event'] == replaceId &&
                prior['space'] == s['id']))) {
      throw StateError('Pending draft');
    }
    var conflict = false;
    final immediate = !['space', 'jar', 'deposit'].contains(data['kind']);
    if (immediate) {
      final candidate = project(
        [
          ...events,
          {
            'actor': s['actor'],
            'role': s['role'],
            'id': 'preview',
            'seq': head + 1,
            'policy': s['policyVersion'],
            'data': data,
          },
        ],
        [...members, ...former],
      );
      final history.JarLedger jar = candidate.jars.firstWhere(
        (j) => j['id'] == data['jar'],
      )['ledger'];
      final failure = jar.errors['preview'];
      conflict = failure == 'CONFLICT';
      if (failure != null && !conflict) {
        throw LedgerError(
          failure == 'NEGATIVE_AT_WITHDRAWAL'
              ? 'This change would leave a negative balance at withdrawal ${jar.affected}.'
              : 'Change declined. $failure',
        );
      }
      if ((data['kind'] == 'dual' || jar.pending.containsKey('preview')) &&
          members.where((m) => manage(m['role'])).length < 2) {
        throw LedgerError('Approval needs two managers.');
      }
    }
    final key = c.sodium.secureCopy(keys[s['epoch']]!);
    final box = await sealEvent(
      (
        header: (
          version: 1,
          space: s['id'] as String,
          event: guestId(),
          device: c.device!,
          actor: s['actor'] as String,
          epoch: s['epoch'] as int,
          policyVersion: s['policyVersion'] as int,
          baseHead: '$head',
        ),
        payload: data,
      ),
      Keys(
        sodium: c.sodium,
        spaceKey: key,
        verifyKey: c.signing!.publicKey,
        signingKey: c.signing!.secretKey,
      ),
    ).whenComplete(key.dispose);
    // The private export and outgoing envelope live in the encrypted SQLite vault.
    final outgoing = <String, dynamic>{
      'member': s['actor'],
      'pending': encodeEnvelope(box),
      'sealed': jsonEncode({'space': s['id'], 'event': box.event, ...data}),
    };
    if (immediate) return api.stage(outgoing, conflict);
    await api.vault.saveLog(api.scope, outgoing);
  }
}
