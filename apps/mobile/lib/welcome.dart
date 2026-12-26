import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'settings.dart';
import 'deposit.dart';
import 'dashboard.dart';
import 'models.dart' show Entry;
import 'guest.dart';
import 'jar_picker.dart';
import 'jar_card.dart';
import 'recovery.dart';
import 'money.dart';
import 'vault.dart';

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
      hidden: hidden,
      balance: balance,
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
      final name = guest!.jars.firstWhere((j) => j.id == result.jarId).name;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            duration: const Duration(seconds: 2),
            behavior: SnackBarBehavior.floating,
            content: Text(
              withdraw ? 'Withdrawal saved · $name' : 'Saved to $name',
            ),
          ),
        );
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
    reminderTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted && page == 'home' && reminder(widget.prefs) != null) {
        setState(() {});
      }
    });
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

  Timer? reminderTimer;
  @override
  void dispose() {
    reminderTimer?.cancel();
    scroll.dispose();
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
              settings: guest!.settings,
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

  String tab = 'Home';
  final scroll = ScrollController();
  void changeTab(String next) {
    if (scroll.hasClients) scroll.jumpTo(0);
    setState(() => tab = next);
  }

  Future<void> jarMenu(JarData j, bool preferred) async {
    final action = await showModalBottomSheet<String>(
      context: context,
      useSafeArea: true,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: JarIcon(j),
                title: Text(j.name, style: Theme.of(ctx).textTheme.titleLarge),
                subtitle: Text(preferred ? 'Default jar' : 'Jar settings'),
              ),
              const Divider(),
              if (!preferred)
                ListTile(
                  leading: const Icon(Icons.push_pin_outlined),
                  title: const Text('Make default jar'),
                  onTap: () => Navigator.pop(ctx, 'default'),
                ),
              if (!hidden)
                ListTile(
                  leading: const Icon(Icons.flag_outlined),
                  title: const Text('Edit target'),
                  onTap: () => Navigator.pop(ctx, 'goal'),
                ),
              ListTile(
                leading: const Icon(Icons.archive_outlined),
                title: const Text('Archive jar'),
                subtitle: const Text('Keep your balance and history'),
                onTap: () => Navigator.pop(ctx, 'archive'),
              ),
            ],
          ),
        ),
      ),
    );
    if (!mounted) return;
    switch (action) {
      case 'default':
        await configure(j, first: true);
      case 'goal':
        await editGoal(j);
      case 'archive':
        await configure(j, archive: true);
    }
  }

  void history(JarData j) {
    final rows = entries.where((e) => e.jarId == j.id).toList();
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(j.name, style: Theme.of(ctx).textTheme.headlineMedium),
              if (!hidden)
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: const Text('Jar stats'),
                  children: [
                    Stats([openingEntry(j), ...rows]),
                  ],
                ),
              const SizedBox(height: 12),
              Text('Activity', style: Theme.of(ctx).textTheme.titleMedium),
              for (final e in rows)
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
                      if (e.note?.isNotEmpty ?? false) e.note!,
                      if (e.reference?.isNotEmpty ?? false)
                        'Ref · ${e.reference}',
                    ].join('\n'),
                  ),
                ),
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('Opening balance · ${show(j.opening)}'),
                subtitle: Text(j.opened),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> configure(
    JarData j, {
    bool first = false,
    bool? archive,
    int? target,
    String? due,
  }) async {
    if (busy) return;
    final g = guest!;
    final order = [...g.jars];
    if (first) {
      final i = order.indexWhere((x) => x.id == j.id);
      order.insert(0, order.removeAt(i));
    }
    final next = Guest(
      g.nickname,
      presets: g.presets,
      jars: order,
      settings: {
        ...g.settings,
        j.id: {
          'goal': target ?? j.goal,
          'deadline': due ?? j.deadline,
          'archived': archive ?? g.archived(j),
        },
      },
    );
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await vault!.saveProfile(next);
      if (mounted) {
        setState(() => guest = next);
      }
    } catch (_) {
      error = 'Could not save jar settings.';
    } finally {
      if (mounted) {
        setState(() => busy = false);
      }
    }
  }

  Future<void> editGoal(JarData j) async {
    var raw = j.goal == 0 ? '' : '${j.goal / 100}', due = j.deadline;
    final key = GlobalKey<FormState>();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, refresh) => AlertDialog(
          title: const Text('Edit target'),
          scrollable: true,
          content: Form(
            key: key,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextFormField(
                  initialValue: raw,
                  decoration: const InputDecoration(labelText: 'Goal in pesos'),
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  onChanged: (v) => raw = v.trim(),
                  validator: (_) => raw.isEmpty || parseMinor(raw).ok
                      ? null
                      : 'Enter a positive amount',
                ),
                TextButton(
                  onPressed: () async {
                    final d = await showDatePicker(
                      context: ctx,
                      firstDate: DateTime.parse(j.opened),
                      lastDate: DateTime(2100, 12, 31),
                    );
                    if (d != null && ctx.mounted) {
                      refresh(() => due = d.toIso8601String().substring(0, 10));
                    }
                  },
                  child: Text(due.isEmpty ? 'Add deadline' : due),
                ),
                if (due.isNotEmpty)
                  TextButton(
                    onPressed: () => refresh(() => due = ''),
                    child: const Text('Remove deadline'),
                  ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () {
                if (key.currentState!.validate()) {
                  Navigator.pop(ctx, true);
                }
              },
              child: const Text('Save target'),
            ),
          ],
        ),
      ),
    );
    if (confirmed == true && mounted) {
      await configure(j, target: parseMinor(raw).value ?? 0, due: due);
    }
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
    final jars = g?.jars.map(g.display).toList() ?? <JarData>[];
    final active = jars.where((j) => !g!.archived(j)).toList();
    final archived = widget.prefs?.getBool('guestArchived') ?? false;
    Future<void> archive(bool value) async {
      if (await widget.prefs?.setBool('guestArchived', value) != true) {
        throw StateError('Could not archive');
      }
      if (mounted) setState(() {});
    }

    void toggleAmounts() {
      setState(() => hidden = !hidden);
      widget.prefs?.setBool('hidden', hidden);
    }

    Future<void> preferences(bool inbox) async {
      final open = await Navigator.push<bool>(
        context,
        MaterialPageRoute(
          builder: (_) => Settings(
            prefs: widget.prefs,
            vault: vault!,
            mode: widget.mode,
            onTheme: widget.onTheme,
            hidden: hidden,
            toggle: toggleAmounts,
            api: apiUrl,
            inbox: inbox,
            canSave: active.isNotEmpty && !archived,
          ),
        ),
      );
      if (!mounted) return;
      setState(() {});
      if (open == true && active.isNotEmpty) await deposit(active.first);
    }

    Widget cards() {
      final homeTab = tab == 'Home';
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(child: Text('Ipon Jars', style: text.titleMedium)),
              if (jars.isNotEmpty)
                TextButton.icon(
                  onPressed: () => go('jar'),
                  icon: const Icon(Icons.add_rounded, size: 20),
                  label: const Text('New jar'),
                ),
            ],
          ),
          const SizedBox(height: 6),
          if (jars.isEmpty)
            FilledButton(
              onPressed: () => go('jar'),
              child: const Text('Create a jar'),
            ),
          if (active.isEmpty && jars.isNotEmpty && homeTab)
            TextButton(
              onPressed: () => changeTab('Jars'),
              child: const Text('View archived jars'),
            ),
          for (final j in homeTab ? active.take(3) : jars)
            JarCard(
              key: ValueKey(j.id),
              jar: j,
              balance: balance(j),
              hidden: hidden,
              archived: g!.archived(j),
              preferred: active.firstOrNull?.id == j.id,
              add: () => deposit(j),
              withdraw: () => deposit(j, withdraw: true),
              settings: () => jarMenu(j, active.firstOrNull?.id == j.id),
              details: () => history(j),
              reopen: () => configure(j, archive: false),
            ),
          if (homeTab && active.length > 3)
            TextButton(
              onPressed: () => changeTab('Jars'),
              child: Text('See all ${active.length} active jars'),
            ),
        ],
      );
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
        bottomNavigationBar: home && !archived && jars.isNotEmpty
            ? NavigationBar(
                height: 68,
                backgroundColor: colors.surface,
                indicatorColor: colors.secondaryContainer,
                selectedIndex: ['Home', 'Jars', 'Stats'].indexOf(tab),
                onDestinationSelected: (i) =>
                    changeTab(['Home', 'Jars', 'Stats'][i]),
                destinations: const [
                  NavigationDestination(
                    icon: Icon(Icons.home_outlined),
                    selectedIcon: Icon(Icons.home_rounded),
                    label: 'Home',
                  ),
                  NavigationDestination(
                    icon: Icon(Icons.savings_outlined),
                    selectedIcon: Icon(Icons.savings),
                    label: 'Jars',
                  ),
                  NavigationDestination(
                    icon: Icon(Icons.bar_chart_outlined),
                    selectedIcon: Icon(Icons.bar_chart_rounded),
                    label: 'Stats',
                  ),
                ],
              )
            : null,
        body: SafeArea(
          child: Align(
            alignment: start ? Alignment.center : Alignment.topCenter,
            child: SingleChildScrollView(
              controller: scroll,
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
                        if (home && g != null && !archived)
                          ConstrainedBox(
                            constraints: BoxConstraints(
                              maxWidth: MediaQuery.sizeOf(context).width - 104,
                            ),
                            child: Text(
                              tab == 'Home' ? 'Hi, ${g.nickname}' : 'Hulog',
                              style: text.headlineMedium?.copyWith(
                                fontSize: 24,
                              ),
                            ),
                          )
                        else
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
                          Wrap(
                            children: [
                              if (tab != 'Home')
                                IconButton(
                                  tooltip: hidden
                                      ? 'Show amounts'
                                      : 'Hide amounts',
                                  onPressed: toggleAmounts,
                                  icon: Icon(
                                    hidden
                                        ? Icons.visibility_off_outlined
                                        : Icons.visibility_outlined,
                                  ),
                                ),
                              IconButton(
                                tooltip: 'Inbox',
                                onPressed: () => preferences(true),
                                icon: Badge(
                                  isLabelVisible: due(widget.prefs),
                                  child: const Icon(
                                    Icons.notifications_none_rounded,
                                  ),
                                ),
                              ),
                              IconButton(
                                tooltip: 'Settings',
                                onPressed: () => preferences(false),
                                icon: const Icon(Icons.settings_outlined),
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
                      TextButton(
                        onPressed: () async {
                          if (await restoreGuest(context, vault!) && mounted) {
                            final saved = await vault!.readProfile();
                            final rows = await vault!.readDrafts();
                            if (mounted) {
                              setState(() {
                                guest = saved;
                                entries = rows
                                  ..sort(
                                    (a, b) =>
                                        int.parse(b.recordedAt)
                                            .compareTo(int.parse(a.recordedAt)),
                                  );
                                page = 'home';
                              });
                            }
                          }
                        },
                        child: const Text('Restore backup'),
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
                      if (tab == 'Home')
                        Dashboard(
                          active,
                          entries,
                          deposit,
                          hidden,
                          key: ValueKey(active.firstOrNull?.id),
                          total: sumMinor(jars.map(balance)),
                          balance: balance,
                          toggle: toggleAmounts,
                          cards: cards(),
                          art: widget.art,
                        ),
                      if (tab == 'Jars') cards(),
                      if (tab == 'Stats')
                        hidden
                            ? const Text('Show amounts to view reports.')
                            : Stats([...entries, ...jars.map(openingEntry)]),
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
                                      avatar: Icon(jarIcons[i], size: 18),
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
