import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'deposit.dart';
import 'models.dart' show Entry;
import 'guest.dart';
import 'recovery.dart';
import 'money.dart';
import 'vault.dart';

const _icons = [
  Icons.shield_outlined,
  Icons.flight_takeoff,
  Icons.phone_android,
  Icons.favorite_border,
  Icons.card_giftcard,
  Icons.savings_outlined,
];
const _gap = SizedBox(height: 16);

class Welcome extends StatefulWidget {
  final Widget art;
  final Future<Vault> Function() open;
  final ThemeMode mode;
  final ValueChanged<ThemeMode> onTheme;
  final SharedPreferences? prefs;
  const Welcome({
    super.key,
    required this.art,
    this.open = openGuestVault,
    required this.mode,
    required this.onTheme,
    this.prefs,
  });
  @override
  State<Welcome> createState() => _WelcomeState();
}

class _WelcomeState extends State<Welcome> {
  Vault? vault;
  List<Entry> entries = [];
  int balance(JarData jar) => sumMinor([
    jar.opening,
    for (final e in entries.reversed)
      if (e.jarId == jar.id)
        (e.type == 'withdrawal' ? -1 : 1) * int.parse(e.amountMinor),
  ]);
  Future<void> deposit(JarData jar, {bool withdraw = false}) async {
    final body = Deposit(
      guest: guest!,
      jar: jar,
      vault: vault!,
      entries: entries,
      withdraw: withdraw,
      total: withdraw ? balance(jar) : sumMinor(guest!.jars.map(balance)),
    );
    final result = MediaQuery.sizeOf(context).width < 720
        ? await showModalBottomSheet<Entry>(
            context: context,
            isScrollControlled: true,
            useSafeArea: true,
            isDismissible: false,
            enableDrag: false,
            builder: (_) => body,
          )
        : await showDialog<Entry>(
            context: context,
            barrierDismissible: false,
            builder: (_) => Dialog(child: SizedBox(width: 440, child: body)),
          );
    if (mounted && result != null) {
      setState(() => entries.insert(0, result));
    }
  }

  Guest? guest;
  bool busy = false;
  late bool hidden = widget.prefs?.getBool('hidden') ?? false;
  String? error;
  String page = 'loading';
  int choice = 5;
  final form = GlobalKey<FormState>();
  final name = TextEditingController(),
      goal = TextEditingController(),
      opening = TextEditingController();
  String opened = manilaDay(), deadline = '';
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final db = await widget.open();
      if (!mounted) {
        await db.close();
        return;
      }
      vault = db;
      final saved = await db.readProfile();
      entries = await db.readDrafts();
      entries.sort(
        (a, b) => int.parse(b.recordedAt).compareTo(int.parse(a.recordedAt)),
      );
      if (mounted) {
        setState(() {
          guest = saved;
          page = saved == null ? 'welcome' : 'home';
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          page = 'error';
          error = 'Could not unlock local storage. Restart Hulog without clearing app data.';
        });
      }
    }
  }

  @override
  void dispose() {
    vault?.close();
    name.dispose();
    goal.dispose();
    opening.dispose();
    super.dispose();
  }

  void go(String next) => setState(() {
    page = next;
    error = null;
    choice = 5;
    name.clear();
    goal.clear();
    opening.clear();
    opened = manilaDay();
    deadline = '';
  });
  Future<void> save() async {
    if (busy || !form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    final setup = page == 'setup';
    try {
      final next = setup
          ? Guest(name.text.trim())
          : Guest(
              guest!.nickname,
              presets: guest!.presets,
              jars: [
                ...guest!.jars,
                JarData.create(
                  name.text,
                  goal.text,
                  opening.text,
                  opened,
                  deadline,
                ),
              ],
            );
      sumMinor(next.jars.map(balance));
      await vault!.saveProfile(next);
      if (!mounted) return;
      guest = next;
      go(setup ? 'jar' : 'home');
    } on FormatException catch (e) {
      error = e.message;
    } catch (_) {
      error = 'Could not save. Check available space and try again.';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> date(bool due) async {
    final today = DateTime.parse(manilaDay());
    final value = await showDatePicker(
      context: context,
      initialDate: due && deadline.isNotEmpty
          ? DateTime.parse(deadline)
          : due
          ? today
          : DateTime.parse(opened),
      firstDate: DateTime(1900),
      lastDate: due ? DateTime(2200) : today,
    );
    if (value == null || !mounted) return;
    final result = value.toIso8601String().substring(0, 10);
    setState(() {
      if (due) {
        deadline = result;
      } else {
        opened = result;
      }
    });
  }

  String show(int n) => hidden ? '••••' : formatMinor(n);
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final text = Theme.of(context).textTheme;
    final setup = page == 'setup',
        home = page == 'home',
        start = page == 'welcome';
    final g = guest;
    final archived = widget.prefs?.getBool('guestArchived') ?? false;
    Future<void> archive(bool value) async {
      if (await widget.prefs?.setBool('guestArchived', value) != true) {
        throw StateError('Could not archive');
      }
      if (mounted) setState(() {});
    }

    final brand = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        CircleAvatar(
          radius: 16,
          backgroundColor: Theme.of(context)
              .filledButtonTheme
              .style!
              .backgroundColor!
              .resolve({}),
          foregroundColor: Theme.of(context)
              .filledButtonTheme
              .style!
              .foregroundColor!
              .resolve({}),
          child: const Text('H', style: TextStyle(fontWeight: FontWeight.w800)),
        ),
        const SizedBox(width: 8),
        Text(
          'Hulog',
          style: text.titleLarge?.copyWith(fontWeight: FontWeight.bold),
        ),
      ],
    );
    Widget heading(String title) => Semantics(
      header: true,
      child: Text(
        title,
        style: text.headlineMedium,
        textAlign: start ? TextAlign.center : TextAlign.start,
      ),
    );
    Widget panel(List<Widget> children, {bool tint = false}) => Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: tint ? colors.secondaryContainer : colors.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: colors.outlineVariant),
      ),
      child: Material(
        type: MaterialType.transparency,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: children,
        ),
      ),
    );
    return PopScope(
      canPop: start || home || page == 'error',
      onPopInvokedWithResult: (popped, _) {
        if (!popped && !busy && (setup || page == 'jar')) {
          go(setup ? 'welcome' : 'home');
        }
      },
      child: Scaffold(
        body: SafeArea(
          child: Align(
            alignment: start ? Alignment.center : Alignment.topCenter,
            child: SingleChildScrollView(
              key: ValueKey(page),
              padding: const EdgeInsets.all(20),
              child: ConstrainedBox(
                constraints: BoxConstraints(maxWidth: start ? 380 : 560),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Wrap(
                      alignment: start
                          ? WrapAlignment.center
                          : WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      children: [
                        brand,
                        if (accountsEnabled && (start || home))
                          TextButton(
                            onPressed: () => Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => Recovery(
                                  vault: vault!,
                                  source: g == null || archived
                                      ? []
                                      : [
                                          for (final j in g.jars) j.toJson(),
                                          ...entries.reversed.map(entryData),
                                        ],
                                  archive: () => archive(true),
                                ),
                              ),
                            ),
                            child: const Text('Account'),
                          ),
                        if (setup || page == 'jar')
                          TextButton(
                            onPressed: busy
                                ? null
                                : () => go(setup ? 'welcome' : 'home'),
                            child: Text(setup ? 'Back' : 'Skip for now'),
                          ),
                        if (home)
                          DropdownButton<ThemeMode>(
                            value: widget.mode,
                            onChanged: (m) => widget.onTheme(m!),
                            items: [
                              for (final m in ThemeMode.values)
                                DropdownMenuItem(
                                  value: m,
                                  child: Text(
                                    m.name[0].toUpperCase() +
                                        m.name.substring(1),
                                  ),
                                ),
                            ],
                          ),
                      ],
                    ),
                    _gap,
                    if (page == 'loading')
                      const Center(child: CircularProgressIndicator()),
                    if (start) ...[
                      Center(child: widget.art),
                      _gap,
                      heading('One hulog at a time.'),
                      _gap,
                      const Text(
                        'Track your savings in Ipon Jars and see how close you are to each goal.',
                        textAlign: TextAlign.center,
                      ),
                      _gap,
                      FilledButton(
                        onPressed: () => go('setup'),
                        child: const Text('Get started'),
                      ),
                      _gap,
                      const Text(
                        'Save on this device without an account',
                        textAlign: TextAlign.center,
                      ),
                    ],
                    if (home && archived) ...[
                      heading('Guest copy archived'),
                      OutlinedButton(
                        onPressed: () async {
                          try {
                            await archive(false);
                          } catch (_) {
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text('Could not restore. Retry.'),
                                ),
                              );
                            }
                          }
                        },
                        child: const Text('Restore guest copy'),
                      ),
                    ] else if (home && g != null) ...[
                      heading('Hi, ${g.nickname}'),
                      _gap,
                      panel([
                        Row(
                          children: [
                            const Expanded(child: Text('Personal balance')),
                            IconButton(
                              tooltip: hidden ? 'Show amounts' : 'Hide amounts',
                              onPressed: () {
                                setState(() => hidden = !hidden);
                                widget.prefs?.setBool('hidden', hidden);
                              },
                              icon: Icon(
                                hidden
                                    ? Icons.visibility_off_outlined
                                    : Icons.visibility_outlined,
                              ),
                            ),
                          ],
                        ),
                        Text(
                          show(sumMinor(g.jars.map(balance))),
                          style: text.headlineLarge,
                        ),
                      ], tint: true),
                      _gap,
                      Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text('Ipon Jars', style: text.titleLarge),
                          if (g.jars.isNotEmpty)
                            TextButton.icon(
                              onPressed: () => go('jar'),
                              icon: const Icon(Icons.add),
                              label: const Text('New jar'),
                            ),
                        ],
                      ),
                      _gap,
                      if (g.jars.isEmpty)
                        FilledButton(
                          onPressed: () => go('jar'),
                          child: const Text('Create a jar'),
                        ),
                      for (final j in g.jars) ...[
                        panel([
                          Text(j.name, style: text.titleMedium),
                          Text(show(balance(j)), style: text.headlineMedium),
                          if (j.goal > 0) ...[
                            _gap,
                            if (!hidden)
                              LinearProgressIndicator(
                                value: (balance(j) / j.goal).clamp(0, 1),
                              ),
                            Text('Goal ${show(j.goal)}'),
                          ] else
                            const Text('Open-ended'),
                          if (j.deadline.isNotEmpty)
                            Text('Target date · ${j.deadline}'),
                          _gap,
                          FilledButton(
                            onPressed: () => deposit(j),
                            child: const Text('Maghulog'),
                          ),
                          OutlinedButton(
                            onPressed: balance(j) == 0
                                ? null
                                : () => deposit(j, withdraw: true),
                            child: const Text('Withdraw'),
                          ),
                          ExpansionTile(
                            tilePadding: EdgeInsets.zero,
                            title: const Text('Activity'),
                            children: [
                              for (final e in entries)
                                if (e.jarId == j.id)
                                  ListTile(
                                    contentPadding: EdgeInsets.zero,
                                    title: Text(
                                      '${e.type == 'withdrawal' ? '−' : '+'}${show(int.parse(e.amountMinor))}',
                                    ),
                                    subtitle: Text(
                                      [
                                        manilaDay(
                                          DateTime.fromMillisecondsSinceEpoch(
                                            int.parse(e.effectiveAt),
                                          ),
                                        ),
                                        if (e.note?.isNotEmpty ?? false)
                                          e.note!,
                                        if (e.reference?.isNotEmpty ?? false)
                                          'Ref · ${e.reference}',
                                      ].join('\n'),
                                    ),
                                  ),
                              ListTile(
                                contentPadding: EdgeInsets.zero,
                                title: Text(
                                  'Opening balance · ${show(j.opening)}',
                                ),
                                subtitle: Text(j.opened),
                              ),
                            ],
                          ),
                        ]),
                        _gap,
                      ],
                    ],
                    if (setup || page == 'jar')
                      Form(
                        key: form,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            heading(
                              setup
                                  ? 'Set up your Personal space'
                                  : 'Create an Ipon Jar',
                            ),
                            _gap,
                            if (setup)
                              panel([
                                Text(
                                  'Saved on this device',
                                  style: text.titleMedium,
                                ),
                                const Text(
                                  'Uninstalling Hulog, clearing app data or losing this device can erase your records permanently.',
                                ),
                              ], tint: true)
                            else
                              Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: [
                                  for (int i = 0; i < templates.length; i++)
                                    ChoiceChip(
                                      avatar: Icon(_icons[i], size: 18),
                                      label: Text(templates[i]),
                                      selected: choice == i,
                                      onSelected: (_) => setState(() {
                                        choice = i;
                                        name.text = i == 5 ? '' : templates[i];
                                      }),
                                    ),
                                ],
                              ),
                            _gap,
                            TextFormField(
                              controller: name,
                              maxLength: setup ? 36 : 48,
                              validator: (v) =>
                                  v!.trim().isEmpty ? 'Enter a name' : null,
                              decoration: InputDecoration(
                                labelText: setup ? 'Nickname' : 'Jar name',
                                border: const OutlineInputBorder(),
                              ),
                            ),
                            if (!setup) ...[
                              for (final pair in [
                                (goal, 'Goal in pesos (optional)'),
                                (
                                  opening,
                                  'Opening balance in pesos (optional)',
                                ),
                              ]) ...[
                                _gap,
                                TextFormField(
                                  controller: pair.$1,
                                  keyboardType:
                                      const TextInputType.numberWithOptions(
                                        decimal: true,
                                      ),
                                  decoration: InputDecoration(
                                    labelText: pair.$2,
                                    border: const OutlineInputBorder(),
                                  ),
                                ),
                              ],
                              _gap,
                              OutlinedButton(
                                onPressed: () => date(false),
                                child: Text('Opening date · $opened'),
                              ),
                              _gap,
                              OutlinedButton(
                                onPressed: () => date(true),
                                child: Text(
                                  deadline.isEmpty
                                      ? 'Add deadline (optional)'
                                      : 'Deadline · $deadline',
                                ),
                              ),
                              if (deadline.isNotEmpty)
                                TextButton(
                                  onPressed: () =>
                                      setState(() => deadline = ''),
                                  child: const Text('Remove deadline'),
                                ),
                            ],
                            _gap,
                            FilledButton(
                              onPressed: busy ? null : save,
                              child: Text(
                                busy
                                    ? 'Saving…'
                                    : setup
                                    ? 'Continue'
                                    : 'Create jar',
                              ),
                            ),
                          ],
                        ),
                      ),
                    if (error != null)
                      Semantics(
                        liveRegion: true,
                        child: Text(
                          error!,
                          style: TextStyle(color: colors.error),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
