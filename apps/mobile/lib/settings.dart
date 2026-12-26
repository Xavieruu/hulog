import 'dart:convert';
import 'dart:io';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sodium/sodium.dart' show Sodium;
import 'package:sodium_libs/sodium_libs.dart' show SodiumInit;

import 'restore.dart';
import 'schedule.dart';
import 'vault.dart';
import 'guest.dart';

Future<String> safeExit(
  Vault vault,
  String user,
  Sodium sodium,
  Future<bool> Function(Backup) confirm, [
  VoidCallback? blocked,
]) async {
  if (!await vault.clearAccount(user)) {
    blocked?.call();
    final logs = await vault.pendingLogs(user);
    if (logs.isEmpty ||
        !await confirm(
          backup(sodium, 'pending', {'user': user, 'logs': logs}),
        )) {
      return 'BLOCKED';
    }
    if (jsonEncode(logs) != jsonEncode(await vault.pendingLogs(user))) {
      return 'BLOCKED';
    }
    await vault.clearAccount(user, discard: true);
  }
  return 'LOCKED';
}

Future<bool> showBackup(
  BuildContext context,
  Backup file, {
  bool pending = false,
}) async {
  bool copied = false;
  return await showDialog<bool>(
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, set) => AlertDialog(
            title: Text(pending ? 'Save pending uploads' : 'Encrypted backup'),
            content: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    pending
                        ? 'Sync first if possible. This export preserves queued encrypted records for manual recovery. Signing out removes this device’s account copy.'
                        : 'Paste the encrypted text into a file outside Hulog. Store the key separately. You need both to restore.',
                  ),
                  OutlinedButton.icon(
                    onPressed: () async {
                      await Clipboard.setData(ClipboardData(text: file.data));
                      if (ctx.mounted) set(() => copied = true);
                    },
                    icon: const Icon(Icons.copy),
                    label: Text(
                      copied ? 'Copied backup' : 'Copy encrypted text',
                    ),
                  ),
                  if (copied) ...[
                    const Text('Separate recovery key'),
                    SelectableText(file.key),
                  ],
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Cancel'),
              ),
              if (copied)
                FilledButton(
                  onPressed: () => Navigator.pop(ctx, true),
                  child: Text(pending ? 'Saved both · Sign out' : 'Done'),
                ),
            ],
          ),
        ),
      ) ??
      false;
}

Future<bool> restoreGuest(BuildContext context, Vault vault) async {
  String data = '', key = '', error = '';
  bool busy = false;
  return await showDialog<bool>(
        barrierDismissible: false,
        context: context,
        builder: (ctx) => StatefulBuilder(
          builder: (ctx, set) => AlertDialog(
            title: const Text('Restore backup'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    onChanged: (v) => data = v,
                    decoration: const InputDecoration(
                      labelText: 'Encrypted guest backup',
                    ),
                  ),
                  TextField(
                    obscureText: true,
                    onChanged: (v) => key = v,
                    decoration: const InputDecoration(
                      labelText: 'Recovery key',
                    ),
                  ),
                  if (error.isNotEmpty) Text(error),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: busy ? null : () => Navigator.pop(ctx),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: busy
                    ? null
                    : () async {
                        set(() => busy = true);
                        try {
                          await importGuest(await SodiumInit.init(), vault, (
                            data: data,
                            key: key,
                          ));
                          if (ctx.mounted) Navigator.pop(ctx, true);
                        } catch (_) {
                          if (ctx.mounted) {
                            set(() {
                              busy = false;
                              error = 'Could not restore. Check both values and use an empty guest profile.';
                            });
                          }
                        }
                      },
                child: const Text('Restore'),
              ),
            ],
          ),
        ),
      ) ??
      false;
}

const reminderKey = 'personalReminder';
Document? reminder(SharedPreferences? prefs) {
  final data = prefs?.getString(reminderKey);
  return data == null ? null : jsonDecode(data);
}

bool due(SharedPreferences? prefs) =>
    (reminder(prefs)?['next'] ?? double.infinity) <=
    DateTime.now().millisecondsSinceEpoch;
const patterns = [
  'Off',
  'Daily',
  'Weekly',
  'Fortnightly',
  'Monthly',
  '15th and 30th',
  '15th and month end',
  'Custom dates',
];

class Settings extends StatefulWidget {
  final SharedPreferences? prefs;
  final Vault vault;
  final ThemeMode mode;
  final ValueChanged<ThemeMode> onTheme;
  final bool hidden;
  final VoidCallback toggle;
  final String api;
  final bool inbox;
  final bool canSave;
  const Settings({
    super.key,
    required this.prefs,
    required this.vault,
    required this.mode,
    required this.onTheme,
    required this.hidden,
    required this.toggle,
    required this.api,
    required this.inbox,
    required this.canSave,
  });
  @override
  State<Settings> createState() => _SettingsState();
}

class _SettingsState extends State<Settings> {
  late ThemeMode mode = widget.mode;
  late bool hidden = widget.hidden;
  late Document? rule = reminder(widget.prefs);
  late int pattern = rule?['pattern'] ?? 0;
  late int hour = rule?['hour'] ?? 9, minute = rule?['minute'] ?? 0;
  late bool quiet = rule?['quiet'] != null;
  late String dates = (rule?['days'] as List?)?.join(', ') ?? '15';
  String query = '', feedback = '', contact = '', category = 'general';
  bool diagnostic = false;
  late final help = rootBundle
      .loadString('contracts/help.en.json')
      .then((s) => jsonDecode(s) as Document);
  void note(String text) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
    }
  }

  Future<void> save({bool snooze = false, bool skip = false}) async {
    final prefs = widget.prefs;
    if (prefs == null) {
      note('Preferences unavailable');
      return;
    }
    if (pattern == 0) {
      await prefs.remove(reminderKey);
      rule = null;
    } else {
      final days = switch (pattern) {
        4 => [DateTime.now().toUtc().add(const Duration(hours: 8)).day],
        5 => [15, 30],
        6 => [15, 31],
        _ => dates.split(',').map((s) => int.tryParse(s.trim()) ?? 0).toList(),
      };
      if (pattern == 7 && days.any((n) => n < 1 || n > 31)) {
        note('Enter days from 1 to 31 separated by commas.');
        return;
      }
      final now = DateTime.now();
      final next = (skip || snooze)
          ? Document.from(rule!)
          : <String, dynamic>{
              'pattern': pattern,
              'anchor': manilaDay(),
              'hour': hour,
              'minute': minute,
              if (quiet) 'quiet': [22, 7],
              if (pattern <= 3)
                'interval': [0, 1, 7, 14][pattern]
              else
                'days': days,
            };
      next['next'] = snooze
          ? now.add(const Duration(hours: 1)).millisecondsSinceEpoch
          : nextDates(next, now).first.millisecondsSinceEpoch;
      await prefs.setString(reminderKey, jsonEncode(next));
      rule = next;
    }
    if (mounted) setState(() {});
    note(pattern == 0 ? 'Reminders off' : 'Reminder updated');
  }

  Future<void> submit() async {
    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 10);
    try {
      final request = await client.postUrl(
        Uri.parse('${widget.api}/v1/feedback'),
      );
      request.headers.contentType = ContentType.json;
      request.write(
        jsonEncode({
          'message': feedback,
          'contact': contact,
          'diagnostics': diagnostic ? 'android' : '',
          'category': category,
        }),
      );
      final response = await request.close();
      await response.drain();
      note(
        response.statusCode == 200
            ? 'Feedback sent'
            : 'Could not send feedback',
      );
    } catch (_) {
      note('Could not connect');
    } finally {
      client.close();
    }
  }

  @override
  Widget build(BuildContext context) {
    final nowDue = due(widget.prefs);
    Widget section(IconData icon, String title, List<Widget> children) =>
        ExpansionTile(
          leading: Icon(icon),
          title: Text(title),
          childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
          children: children,
        );
    return Scaffold(
      appBar: AppBar(title: Text(widget.inbox ? 'Inbox' : 'Settings')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(12),
          children: [
            if (widget.inbox) ...[
              ListTile(
                leading: const Icon(Icons.notifications_none),
                title: Text(
                  nowDue ? 'Time for a hulog' : 'You’re all caught up',
                ),
                subtitle: const Text('Reminders never move money.'),
              ),
              if (nowDue) ...[
                if (widget.canSave)
                  FilledButton(
                    onPressed: () async {
                      await save(skip: true);
                      if (context.mounted) Navigator.pop(context, true);
                    },
                    child: const Text('Choose jar and amount'),
                  ),
                OutlinedButton(
                  onPressed: () => save(snooze: true),
                  child: const Text('Snooze 1 hour'),
                ),
                TextButton(
                  onPressed: () => save(skip: true),
                  child: const Text('Skip this time'),
                ),
              ],
            ] else ...[
              section(Icons.person_outline, 'Account', [
                Text(
                  widget.api.isEmpty ? 'Guest · Savings stay on this device.' : 'Use Account on Home for devices, recovery, sync and shared spaces.',
                ),
              ]),
              section(Icons.contrast, 'Appearance', [
                SegmentedButton<ThemeMode>(
                  segments: [
                    for (final m in ThemeMode.values)
                      ButtonSegment(value: m, label: Text(m.name)),
                  ],
                  selected: {mode},
                  onSelectionChanged: (v) {
                    widget.onTheme(v.first);
                    setState(() => mode = v.first);
                  },
                ),
              ]),
              section(Icons.notifications_none, 'Notifications', [
                const Text(
                  'In-app reminders · Manila time. Check the bell on Home.',
                ),
                DropdownButton<int>(
                  isExpanded: true,
                  value: pattern,
                  items: [
                    for (int i = 0; i < patterns.length; i++)
                      DropdownMenuItem(value: i, child: Text(patterns[i])),
                  ],
                  onChanged: (i) => setState(() => pattern = i!),
                ),
                if (pattern != 0) ...[
                  if (pattern == 7)
                    TextFormField(
                      initialValue: dates,
                      onChanged: (v) => dates = v,
                      decoration: const InputDecoration(
                        labelText: 'Days, e.g. 5, 20',
                      ),
                    ),
                  ListTile(
                    title: const Text('Time'),
                    trailing: Text(
                      TimeOfDay(hour: hour, minute: minute).format(context),
                    ),
                    onTap: () async {
                      final time = await showTimePicker(
                        context: context,
                        initialTime: TimeOfDay(hour: hour, minute: minute),
                      );
                      if (time != null && mounted) {
                        setState(() {
                          hour = time.hour;
                          minute = time.minute;
                        });
                      }
                    },
                  ),
                  SwitchListTile(
                    value: quiet,
                    onChanged: (v) => setState(() => quiet = v),
                    title: const Text('Quiet from 10 PM to 7 AM'),
                  ),
                ],
                if (rule != null)
                  Text(
                    'Next · ${DateTime.fromMillisecondsSinceEpoch(rule!['next'], isUtc: true).add(const Duration(hours: 8)).toString().substring(0, 16)}',
                  ),
                FilledButton(
                  onPressed: save,
                  child: const Text('Save reminder'),
                ),
              ]),
              section(Icons.lock_outline, 'Privacy & Security', [
                SwitchListTile(
                  title: const Text('Hide amounts'),
                  value: hidden,
                  onChanged: (v) {
                    widget.toggle();
                    setState(() => hidden = v);
                  },
                ),
                const Text('Notification previews exclude financial details.'),
              ]),
              section(Icons.storage_outlined, 'Data & Storage', [
                const Text(
                  'Restore on a fresh installation. Save a new backup after making changes.',
                ),
                OutlinedButton.icon(
                  icon: const Icon(Icons.lock_outline),
                  label: const Text('Export guest backup'),
                  onPressed: () async {
                    try {
                      final file = await exportGuest(
                        await SodiumInit.init(),
                        widget.vault,
                      );
                      if (context.mounted) await showBackup(context, file);
                    } catch (_) {
                      note('Backup unavailable');
                    }
                  },
                ),
              ]),
              section(Icons.help_outline, 'Help & About', [
                TextField(
                  decoration: const InputDecoration(
                    labelText: 'Search offline help',
                  ),
                  onChanged: (v) => setState(() => query = v.toLowerCase()),
                ),
                FutureBuilder<Document>(
                  future: help,
                  builder: (ctx, s) => Column(
                    children: [
                      for (final e in (s.data ?? {}).entries)
                        if ('${e.key} ${e.value}'.toLowerCase().contains(query))
                          ExpansionTile(
                            title: Text(e.key),
                            children: [Text(e.value)],
                          ),
                    ],
                  ),
                ),
                if (widget.api.isNotEmpty) ...[
                  DropdownButton<String>(
                    value: category,
                    items: [
                      for (final k in ['general', 'bug', 'feature'])
                        DropdownMenuItem(value: k, child: Text(k)),
                    ],
                    onChanged: (v) => setState(() => category = v!),
                  ),
                  TextField(
                    maxLength: 1200,
                    onChanged: (v) => setState(() => feedback = v),
                    decoration: const InputDecoration(
                      labelText: 'Feedback · omit private details',
                    ),
                  ),
                  TextField(
                    maxLength: 160,
                    onChanged: (v) => contact = v,
                    decoration: const InputDecoration(
                      labelText: 'Optional contact',
                    ),
                  ),
                  CheckboxListTile(
                    value: diagnostic,
                    onChanged: (v) => setState(() => diagnostic = v!),
                    title: const Text('Include platform name'),
                  ),
                  OutlinedButton(
                    onPressed: feedback.trim().isEmpty ? null : submit,
                    child: const Text('Send feedback'),
                  ),
                ],
              ]),
            ],
          ],
        ),
      ),
    );
  }
}
