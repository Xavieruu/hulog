import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'routes.dart';
import 'tokens.dart';
import 'money.dart';

String cash(int value) => formatMinor(value * 100);
const names = ['Emergency fund', 'Japan trip'];
const goals = [25000, 20000];
const icons = [
  Icons.home_outlined,
  Icons.layers_outlined,
  Icons.bar_chart,
  Icons.person_outline,
];
const jarIcons = [Icons.shield_outlined, Icons.flight_takeoff];
const gap = SizedBox(height: 16);

ThemeData theme(bool night) {
  final c = night ? dark : light;
  final scheme =
      ColorScheme.fromSeed(
        seedColor: c.accent,
        brightness: night ? Brightness.dark : Brightness.light,
      ).copyWith(
        primary: c.accent,
        onPrimary: c.bg,
        surface: c.surface,
        onSurface: c.ink,
        outlineVariant: c.line,
        onSurfaceVariant: c.muted,
        secondaryContainer: c.soft,
        onSecondaryContainer: c.accent,
        error: c.error,
      );
  return ThemeData(
    fontFamily: 'Inter',
    colorScheme: scheme,
    scaffoldBackgroundColor: c.bg,
    dividerColor: c.line,
    textTheme: TextTheme(
      headlineLarge: TextStyle(
        fontSize: size.balance,
        fontWeight: FontWeight.w700,
        letterSpacing: -1.8,
        fontFeatures: [FontFeature.tabularFigures()],
      ),
      headlineMedium: TextStyle(
        fontSize: size.title,
        fontWeight: FontWeight.w700,
        letterSpacing: -1,
      ),
      titleMedium: TextStyle(
        fontSize: size.heading,
        fontWeight: FontWeight.w600,
      ),
      bodyMedium: TextStyle(fontSize: size.body),
      bodySmall: TextStyle(color: c.muted, fontSize: size.secondary),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: c.primary,
        foregroundColor: c.onPrimary,
        side: BorderSide(color: c.accent),
        minimumSize: const Size(0, 50),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
  );
}

class Shell extends StatefulWidget {
  final Context ctx;
  final SharedPreferences? prefs;
  const Shell({super.key, required this.ctx, this.prefs});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  late ThemeMode mode = ThemeMode.values.firstWhere(
    (m) => m.name == widget.prefs?.getString('theme'),
    orElse: () => ThemeMode.system,
  );
  @override
  Widget build(BuildContext context) => MaterialApp(
    debugShowCheckedModeBanner: false,
    title: 'Hulog',
    theme: theme(false),
    darkTheme: theme(true),
    themeMode: mode,
    initialRoute: '/',
    home: widget.ctx.allowed
        ? _Preview(
            key: ValueKey(widget.ctx.route),
            route: widget.ctx.route,
            prefs: widget.prefs,
            mode: mode,
            onTheme: (value) {
              setState(() => mode = value);
              widget.prefs?.setString('theme', value.name);
            },
          )
        : const Scaffold(body: Center(child: Text('Preview unavailable'))),
  );
}

class _Preview extends StatefulWidget {
  final String route;
  final SharedPreferences? prefs;
  final ThemeMode mode;
  final ValueChanged<ThemeMode> onTheme;
  const _Preview({
    super.key,
    required this.route,
    required this.prefs,
    required this.mode,
    required this.onTheme,
  });
  @override
  State<_Preview> createState() => _PreviewState();
}

class _PreviewState extends State<_Preview> {
  late String page = widget.route;
  late bool hidden = widget.prefs?.getBool('hidden') ?? false;
  bool compact = false;
  final balances = [16500, 8000];
  final entries = [
    (0, 500, 'Dec 16'),
    (1, 1000, 'Dec 14'),
    (0, 200, 'Dec 12'),
    (1, 500, 'Dec 10'),
  ];
  final trigger = FocusNode();
  @override
  void dispose() {
    trigger.dispose();
    super.dispose();
  }

  String show(int n) => hidden ? '••••' : cash(n);
  void go(String path) => setState(() => page = path);
  void jump(int i) => go(tabs[i].toLowerCase());

  Future<void> deposit(int index, bool phone) async {
    Widget builder(BuildContext context) => _Deposit(index: index);
    final result = phone
        ? await showModalBottomSheet<(int, int)>(
            context: context,
            isScrollControlled: true,
            useSafeArea: true,
            builder: builder,
          )
        : await showDialog<(int, int)>(
            context: context,
            builder: (ctx) =>
                Dialog(child: SizedBox(width: 400, child: builder(ctx))),
          );
    if (!mounted) return;
    trigger.requestFocus();
    if (result != null) {
      final (i, n) = result;
      setState(() {
        balances[i] += n;
        entries.insert(0, (i, n, 'Just now'));
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final phone = width < size.rail;
    final desktop = width >= size.desktop;
    final colors = Theme.of(context).colorScheme;
    final c = Theme.of(context).brightness == Brightness.dark ? dark : light;
    final text = Theme.of(context).textTheme;
    final home = page == 'home';
    final index = paths.indexOf(page);
    final active = tabs.indexWhere((s) => s.toLowerCase() == page);
    final recent = entries.where((e) => index < 0 || index == e.$1);
    final added = recent.fold(0, (v, e) => v + e.$2);
    final brand = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        CircleAvatar(
          radius: 16,
          backgroundColor: c.primary,
          foregroundColor: c.onPrimary,
          child: const Text('H', style: TextStyle(fontWeight: FontWeight.w800)),
        ),
        const SizedBox(width: 8),
        Text(
          'Hulog',
          style: text.titleLarge?.copyWith(fontWeight: FontWeight.bold),
        ),
      ],
    );
    if (page.isEmpty || page == 'welcome') {
      return Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 380),
                child: Column(
                  children: [
                    brand,
                    const SizedBox(height: 32),
                    CustomPaint(
                      size: const Size(180, 180),
                      painter: _JarArt(
                        c.accent,
                        c.soft,
                        c.onPrimary,
                        c.primary,
                      ),
                    ),
                    gap,
                    Text(
                      'One hulog at a time.',
                      style: text.headlineMedium,
                      textAlign: TextAlign.center,
                    ),
                    gap,
                    const Text(
                      'Track your savings in Ipon Jars and see how close you are to each goal.',
                      textAlign: TextAlign.center,
                    ),
                    gap,
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton(
                        onPressed: () => go('home'),
                        child: const Text('Get started'),
                      ),
                    ),
                    gap,
                    Text('Preview with sample data', style: text.bodySmall),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    }
    Widget panel(Widget content, {VoidCallback? onTap}) => Material(
      color: c.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: c.line),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(padding: const EdgeInsets.all(16), child: content),
      ),
    );
    Widget jar(int i) {
      final color = i == 0 ? c.accent : c.blue;
      final progress = balances[i] / goals[i];
      return panel(
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  decoration: BoxDecoration(
                    color: i == 0 ? c.soft : c.sky,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  padding: const EdgeInsets.all(8),
                  child: Icon(jarIcons[i], color: color),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    names[i],
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                ),
                const Icon(Icons.chevron_right),
              ],
            ),
            gap,
            Wrap(
              spacing: 6,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(show(balances[i]), style: text.titleMedium),
                Text('of ${show(goals[i])}', style: text.bodySmall),
                if (!hidden)
                  Text('· ${(progress * 100).floor()}%', style: text.bodySmall),
              ],
            ),
            const SizedBox(height: 10),
            LinearProgressIndicator(
              value: hidden ? 0 : progress.clamp(0, 1),
              color: color,
              backgroundColor: c.line,
              minHeight: 6,
              borderRadius: BorderRadius.circular(8),
            ),
          ],
        ),
        onTap: () => go(paths[i]),
      );
    }

    final list = SingleChildScrollView(
      key: ValueKey(page),
      padding: EdgeInsets.all(phone ? 16 : 32),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 880),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  if (phone)
                    Flexible(
                      flex: 3,
                      child: FittedBox(fit: BoxFit.scaleDown, child: brand),
                    ),
                  const Spacer(),
                  Text('Preview', style: text.bodySmall),
                  IconButton(
                    tooltip: 'My preferences',
                    onPressed: () => go('me'),
                    icon: CircleAvatar(
                      radius: 18,
                      backgroundColor: c.soft,
                      foregroundColor: c.accent,
                      child: const Text('AM', style: TextStyle(fontSize: 13)),
                    ),
                  ),
                ],
              ),
              gap,
              Row(
                children: [
                  if (active < 0) BackButton(onPressed: () => go('home')),
                  Expanded(
                    child: Semantics(
                      header: true,
                      child: Text(
                        index >= 0
                            ? names[index]
                            : active < 0
                            ? 'All activity'
                            : tabs[active],
                        style: text.headlineMedium,
                      ),
                    ),
                  ),
                ],
              ),
              gap,
              if (home || index >= 0) ...[
                panel(
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Flexible(
                            child: Text(
                              home ? 'Personal balance' : 'Jar balance',
                              style: text.bodySmall,
                            ),
                          ),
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
                              size: 20,
                            ),
                          ),
                        ],
                      ),
                      Semantics(
                        liveRegion: true,
                        child: Text(
                          show(
                            home ? balances[0] + balances[1] : balances[index],
                          ),
                          style: text.headlineLarge,
                        ),
                      ),
                      Text(
                        '↗ ${show(added)} this month',
                        style: text.bodySmall?.copyWith(color: c.accent),
                      ),
                      gap,
                      FilledButton.icon(
                        focusNode: trigger,
                        onPressed: () => deposit(index, phone),
                        icon: const Icon(Icons.add),
                        label: const Text('Maghulog'),
                      ),
                    ],
                  ),
                ),
                gap,
                if (index >= 0)
                  Text(
                    'Goal ${show(goals[index])} · ${show((goals[index] - balances[index]).clamp(0, goals[index]))} remaining',
                  ),
              ],
              if (home || page == 'spaces') ...[
                Text(
                  home ? 'Pinned jars' : 'Personal',
                  style: text.titleMedium,
                ),
                gap,
                if (phone) ...[
                  jar(0),
                  gap,
                  jar(1),
                ] else
                  Row(
                    children: [
                      Expanded(child: jar(0)),
                      const SizedBox(width: 16),
                      Expanded(child: jar(1)),
                    ],
                  ),
                gap,
              ],
              if (page == 'stats') Text('Added this month · ${show(added)}'),
              if (page == 'me') ...[
                Text('Appearance', style: text.titleMedium),
                gap,
                Wrap(
                  spacing: 8,
                  children: [
                    for (final m in ThemeMode.values)
                      ChoiceChip(
                        label: Text(['System', 'Light', 'Dark'][m.index]),
                        selected: m == widget.mode,
                        onSelected: (_) => widget.onTheme(m),
                      ),
                  ],
                ),
                gap,
                TextButton(
                  onPressed: () => go('welcome'),
                  child: const Text('Back to welcome'),
                ),
              ],
              if (home || index >= 0 || page == 'activity') ...[
                if (page != 'activity')
                  Row(
                    children: [
                      Expanded(
                        child: Text('Recent activity', style: text.titleMedium),
                      ),
                      if (home)
                        TextButton(
                          onPressed: () => go('activity'),
                          child: const Text('See all'),
                        ),
                    ],
                  ),
                panel(
                  Column(
                    children: [
                      for (final (i, n, date)
                          in (home ? recent.take(3) : recent))
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: Row(
                            children: [
                              CircleAvatar(
                                radius: 16,
                                backgroundColor: c.soft,
                                foregroundColor: c.accent,
                                child: const Icon(Icons.add, size: 19),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(names[i]),
                                    Text('Alex · $date', style: text.bodySmall),
                                  ],
                                ),
                              ),
                              Text(
                                '+${show(n)}',
                                style: text.bodySmall?.copyWith(
                                  color: c.accent,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
    final expanded = desktop && !compact;
    return Scaffold(
      body: SafeArea(
        child: Row(
          children: [
            if (!phone)
              NavigationRail(
                extended: expanded,
                minExtendedWidth: 224,
                scrollable: true,
                selectedIndex: active < 0 ? null : active,
                onDestinationSelected: jump,
                labelType: expanded
                    ? NavigationRailLabelType.none
                    : NavigationRailLabelType.all,
                leading: desktop
                    ? Row(
                        children: [
                          if (expanded) brand,
                          IconButton(
                            tooltip: compact
                                ? 'Expand sidebar'
                                : 'Collapse sidebar',
                            onPressed: () => setState(() => compact = !compact),
                            icon: const Icon(Icons.menu),
                          ),
                        ],
                      )
                    : null,
                destinations: [
                  for (int i = 0; i < tabs.length; i++)
                    NavigationRailDestination(
                      icon: Icon(icons[i]),
                      label: Text(tabs[i]),
                    ),
                ],
                trailing: expanded
                    ? Column(
                        children: [
                          gap,
                          for (int i = 0; i < names.length; i++)
                            TextButton.icon(
                              onPressed: () => go(paths[i]),
                              icon: Icon(jarIcons[i]),
                              label: Text(names[i]),
                            ),
                        ],
                      )
                    : null,
              ),
            Expanded(child: list),
          ],
        ),
      ),
      bottomNavigationBar: phone
          ? NavigationBar(
              height: 70,
              backgroundColor: colors.surface,
              selectedIndex: active < 0 ? 0 : active,
              onDestinationSelected: jump,
              destinations: [
                for (int i = 0; i < tabs.length; i++)
                  NavigationDestination(icon: Icon(icons[i]), label: tabs[i]),
              ],
            )
          : null,
    );
  }
}

class _Deposit extends StatefulWidget {
  final int index;
  const _Deposit({required this.index});
  @override
  State<_Deposit> createState() => _DepositState();
}

class _DepositState extends State<_Deposit> {
  late int dest = widget.index < 0 ? 0 : widget.index;
  final stack = <int>[];
  bool submitted = false;
  @override
  Widget build(BuildContext context) {
    final sum = stack.fold(0, (n, v) => n + v);
    final text = Theme.of(context).textTheme;
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(child: Text('Maghulog', style: text.titleMedium)),
                const CloseButton(),
              ],
            ),
            DropdownButton<int>(
              isExpanded: true,
              value: dest,
              items: [
                for (int i = 0; i < 2; i++)
                  DropdownMenuItem(value: i, child: Text(names[i])),
              ],
              onChanged: widget.index >= 0
                  ? null
                  : (v) => setState(() => dest = v!),
            ),
            gap,
            Semantics(
              liveRegion: true,
              child: Text(
                cash(sum),
                textAlign: TextAlign.center,
                style: text.headlineLarge,
              ),
            ),
            if (isLarge(sum * 100))
              Semantics(
                liveRegion: true,
                child: const Text(
                  'Large contribution. Check the amount before confirming.',
                  textAlign: TextAlign.center,
                ),
              ),
            gap,
            Wrap(
              spacing: 6,
              alignment: WrapAlignment.center,
              children: [
                for (final n in [20, 50, 100, 200, 500, 1000])
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 8),
                      minimumSize: const Size(84, 42),
                    ),
                    onPressed: () => setState(() => stack.add(n)),
                    child: Text(cash(n)),
                  ),
              ],
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                TextButton(
                  onPressed: stack.isEmpty
                      ? null
                      : () => setState(() => stack.removeLast()),
                  child: const Text('Undo'),
                ),
                TextButton(
                  onPressed: stack.isEmpty ? null : () => setState(stack.clear),
                  child: const Text('Reset'),
                ),
              ],
            ),
            FilledButton(
              onPressed: sum == 0
                  ? null
                  : () {
                      if (submitted) return;
                      submitted = true;
                      Navigator.pop(context, (dest, sum));
                    },
              child: Text('Confirm ${cash(sum)}'),
            ),
            gap,
            Text(
              'Sample data only. No money moves.',
              textAlign: TextAlign.center,
              style: text.bodySmall,
            ),
          ],
        ),
      ),
    );
  }
}

class _JarArt extends CustomPainter {
  final Color stroke, fill, base, coin;
  _JarArt(this.stroke, this.fill, this.base, this.coin);
  @override
  void paint(Canvas canvas, Size size) {
    final pen = Paint()
      ..color = stroke
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3
      ..strokeCap = StrokeCap.round;
    final brush = Paint()..color = fill;
    for (final rect in [
      RRect.fromLTRBR(40, 80, 140, 172, const Radius.circular(20)),
      RRect.fromLTRBR(44, 70, 136, 82, const Radius.circular(6)),
    ]) {
      canvas.drawRRect(rect, brush);
      canvas.drawRRect(rect, pen);
    }
    for (final center in [
      const Offset(74, 148),
      const Offset(106, 148),
      const Offset(90, 120),
    ]) {
      canvas.drawCircle(center, 15, pen);
    }
    canvas.drawCircle(const Offset(90, 34), 23, brush..color = coin);
    canvas.drawCircle(const Offset(90, 34), 23, pen);
    canvas.drawLine(const Offset(52, 38), const Offset(43, 32), pen);
    canvas.drawLine(const Offset(128, 38), const Offset(137, 32), pen);
    pen
      ..color = base
      ..strokeWidth = 4;
    canvas.drawLine(const Offset(82, 24), const Offset(82, 44), pen);
    canvas.drawLine(const Offset(98, 24), const Offset(98, 44), pen);
    canvas.drawLine(const Offset(82, 34), const Offset(98, 34), pen);
  }

  @override
  bool shouldRepaint(_JarArt old) => old.stroke != stroke;
}
