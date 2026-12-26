import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path_provider/path_provider.dart';
import 'package:sqlite3/sqlite3.dart' show sqlite3;

import 'models.dart';
import 'guest.dart';
import 'result.dart';

// Serialize first use so concurrent callers never replace each other's key.
Future<String>? _openingKey;
Future<String> _loadKey(File file) async {
  const storage = FlutterSecureStorage(
    aOptions: AndroidOptions(resetOnError: false),
  );
  const name = 'hulog.guest.v1';
  final stored = await storage.read(key: name);
  if (stored != null) return stored;
  if (await file.exists()) throw StateError('LOCKED');
  final random = Random.secure();
  final key = List.generate(
    32,
    (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
  await storage.write(key: name, value: key);
  if (await storage.read(key: name) != key) throw StateError('LOCKED');
  return key;
}

Future<Vault> openGuestVault() async {
  final dir = await getApplicationSupportDirectory();
  final file = File('${dir.path}/guest-v1.db');
  final key = await (_openingKey ??= _loadKey(file)
      .whenComplete(() => _openingKey = null));
  return Vault.open(file, key);
}

class Vault extends GeneratedDatabase {
  Vault._(super.executor);
  @override
  int get schemaVersion => 2;
  @override
  Iterable<TableInfo> get allTables => const [];
  @override
  MigrationStrategy get migration => MigrationStrategy(
    onUpgrade: (_, from, to) async {
      if (from < 2) await _createProfile();
    },
    onCreate: (_) async {
      await _createProfile();
      await customStatement(
        'CREATE TABLE drafts(id TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL)',
      );
      await customStatement(
        'CREATE TABLE pending(id TEXT PRIMARY KEY NOT NULL REFERENCES drafts(id))',
      );
    },
  );

  Future<void> _createProfile() => customStatement(
    'CREATE TABLE profile(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)',
  );
  Future<void> _createLog() => customStatement(
    'CREATE TABLE IF NOT EXISTS account_sync(scope TEXT PRIMARY KEY, body TEXT NOT NULL)',
  );
  Future<Map<String, dynamic>> loadLog(String scope) async {
    await _createLog();
    final row = await customSelect(
      'SELECT body FROM account_sync WHERE scope=?',
      variables: [Variable.withString(scope)],
    ).getSingleOrNull();
    return row == null
        ? {'rows': [], 'pending': null}
        : jsonDecode(row.read<String>('body'));
  }

  Future<List<Map<String, dynamic>>> pendingLogs(String user) async {
    await loadLog('$user/');
    final rows = await customSelect(
      'SELECT scope,body FROM account_sync WHERE instr(scope,?)=1',
      variables: [Variable.withString('$user/')],
    ).get();
    return [
      for (final row in rows)
        if (jsonDecode(row.read<String>('body'))['pending'] != null)
          {
            'scope': row.read<String>('scope'),
            'state': jsonDecode(row.read<String>('body')),
          },
    ];
  }

  Future<bool> clearAccount(String user, {bool discard = false}) =>
      transaction(() async {
        await loadLog('$user/');
        final scopes = await customSelect(
          'SELECT scope,body FROM account_sync WHERE instr(scope,?)=1',
          variables: [Variable.withString('$user/')],
        ).get();
        if (!discard &&
            scopes.any(
              (r) => jsonDecode(r.read<String>('body'))['pending'] != null,
            )) {
          return false;
        }
        await customStatement(
          'DELETE FROM account_sync WHERE instr(scope,?)=1',
          ['$user/'],
        );
        return true;
      });
  Future<void> saveLog(String scope, Map<String, dynamic> state) async {
    await _createLog();
    await customStatement('INSERT OR REPLACE INTO account_sync VALUES (?,?)', [
      scope,
      jsonEncode(state),
    ]);
  }

  Future<Guest?> readProfile() async {
    final row = await customSelect('SELECT body FROM profile')
        .getSingleOrNull();
    return row == null
        ? null
        : Guest.fromJson(jsonDecode(row.read<String>('body')));
  }

  Future<void> saveProfile(Guest guest) => customStatement(
    'INSERT OR REPLACE INTO profile VALUES (1, ?)',
    [jsonEncode(guest)],
  );

  static Future<Vault> open(File file, String key) async {
    if (!RegExp(r'^[a-f0-9]{64}$').hasMatch(key)) throw StateError('LOCKED');
    final db = sqlite3.open(file.path);
    try {
      // Stock SQLite ignores unknown pragmas. Require a positive cipher check.
      db.execute("PRAGMA cipher = 'chacha20'");
      if (db.select('PRAGMA cipher').single.values.first != 'chacha20') {
        throw StateError('LOCKED');
      }
      db.execute("PRAGMA key = '$key'");
      db.select('SELECT count(*) FROM sqlite_master');
      db.execute('PRAGMA foreign_keys = ON');
      db.execute('PRAGMA temp_store = MEMORY');
      db.execute('PRAGMA secure_delete = ON');
    } catch (_) {
      db.close();
      throw StateError('LOCKED');
    }
    final vault = Vault._(NativeDatabase.opened(db));
    try {
      await vault.customSelect('SELECT id FROM drafts LIMIT 0').get();
      return vault;
    } catch (_) {
      await vault.close();
      rethrow;
    }
  }

  Future<List<Entry>> readDrafts() async {
    final rows = await customSelect('SELECT body FROM drafts ORDER BY rowid')
        .get();
    return rows.map((row) {
      final m = jsonDecode(row.read<String>('body')) as Map<String, dynamic>;
      return (
        id: m['id'] as String,
        jarId: m['jarId'] as String,
        type: m['type'] as String,
        amountMinor: m['amountMinor'] as String,
        contributorId: m['contributorId'] as String?,
        recorderId: m['recorderId'] as String,
        effectiveAt: m['effectiveAt'] as String,
        recordedAt: m['recordedAt'] as String,
        note: m['note'] as String?,
        reference: m['reference'] as String?,
        denominations: (m['denominations'] as Map?)?.cast<String, int>(),
        status: m['status'] as String,
        revision: m['revision'] as int,
      );
    }).toList();
  }
}

Future<Result<UUID>> commitDraft(Vault ctx, Entry draft) async {
  try {
    final body = jsonEncode(entryData(draft));
    await ctx.transaction(() async {
      await ctx.customStatement('INSERT INTO drafts VALUES (?, ?)', [
        draft.id,
        body,
      ]);
      await ctx.customStatement('INSERT INTO pending VALUES (?)', [draft.id]);
    });
    return Result.success(draft.id);
  } catch (_) {
    return const Result.failure('WRITE_FAILED');
  }
}

Map<String, dynamic> entryData(Entry draft) => {
  'id': draft.id,
  'jarId': draft.jarId,
  'type': draft.type,
  'amountMinor': draft.amountMinor,
  'contributorId': draft.contributorId,
  'recorderId': draft.recorderId,
  'effectiveAt': draft.effectiveAt,
  'recordedAt': draft.recordedAt,
  'note': draft.note,
  'reference': draft.reference,
  'denominations': draft.denominations,
  'status': draft.status,
  'revision': draft.revision,
};
