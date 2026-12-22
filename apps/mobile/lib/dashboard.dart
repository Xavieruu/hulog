import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import 'guest.dart';
import 'models.dart' show Entry;
import 'money.dart';
import 'period.dart';
import 'report.dart';

String cashFlow(int n) => '${n < 0 ? '−' : ''}${formatMinor(n.abs())}';
Entry openingEntry(JarData j) => (
  id: j.id,
  jarId: j.id,
  type: 'opening',
  amountMinor: '${j.opening}',
  effectiveAt: '${j.opened}T00:00:00+08:00',
  recordedAt: '${j.opened}T00:00:00+08:00',
  recorderId: 'guest',
  revision: 1,
  status: 'POSTED',
  note: null,
  reference: null,
  denominations: null,
  contributorId: null,
);

class Dashboard extends StatefulWidget {
  final List<JarData> jars;
  final List<Entry> entries;
  final ValueChanged<JarData> open;
  final bool hidden;
  const Dashboard(this.jars, this.entries, this.open, this.hidden, {super.key});
  @override
  State<Dashboard> createState() => _DashboardState();
}

class _DashboardState extends State<Dashboard> {
  bool all = false;
  @override
  Widget build(BuildContext context) {
    final jars = widget.jars, entries = widget.entries;
    final range = calendar(manilaDay(), 'month');
    final flow = summarize(
      entries,
      from: range.from,
      to: range.to,
      local: true,
    ).net;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!widget.hidden) Text('Net flow this month · ${cashFlow(flow)}'),
        if (jars.isNotEmpty) ...[
          const SizedBox(height: 12),
          FilledButton(
            onPressed: () => widget.open(jars.first),
            child: const Text('Maghulog'),
          ),
          if (jars.length > 1)
            Wrap(
              children: [
                for (final j in jars.skip(1).take(2))
                  TextButton(
                    onPressed: () => widget.open(j),
                    child: Text(j.name),
                  ),
              ],
            ),
          if (jars.length > 1) Text('Preferred jar · ${jars.first.name}'),
        ],
        if (entries.isNotEmpty) ...[
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: Text(
                  'Recent activity',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              if (entries.length > 5)
                TextButton(
                  onPressed: () => setState(() => all = !all),
                  child: Text(all ? 'Show less' : 'See all'),
                ),
            ],
          ),
          for (final e in entries.take(all ? entries.length : 5))
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                jars.where((j) => j.id == e.jarId).firstOrNull?.name ??
                    'Archived jar',
              ),
              subtitle: Text(localDay(e.recordedAt)),
              trailing: Text(
                widget.hidden
                    ? '••••'
                    : cashFlow(
                        int.parse(e.amountMinor) *
                            (e.type == 'withdrawal' ? -1 : 1),
                      ),
              ),
            ),
        ],
      ],
    );
  }
}

class Stats extends StatefulWidget {
  final List<Entry> entries;
  final String? actor;
  final String Function(String)? label;
  const Stats(this.entries, {super.key, this.actor, this.label});
  @override
  State<Stats> createState() => _StatsState();
}

class _StatsState extends State<Stats> {
  String kind = 'month', chart = 'Deposits', zone = manila, anchor = '';
  int week = 1;
  String? inspected;
  DayRange? selected;
  Future<void> choose() async {
    final result = await showDateRangePicker(
      context: context,
      firstDate: DateTime(1900),
      lastDate: DateTime(2100, 12, 31),
    );
    if (result != null && mounted) {
      setState(() {
        selected = custom(isoDay(result.start), isoDay(result.end));
        kind = 'custom';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final today = localDay(DateTime.now().toUtc().toIso8601String(), zone);
    final range = kind == 'custom'
        ? selected!
        : calendar(anchor.isEmpty ? today : anchor, kind, week);
    Report read(DayRange d) => summarize(
      widget.entries,
      from: d.from,
      to: d.to,
      zone: zone,
      local: widget.actor == null,
    );
    final r = read(range);
    r.buckets.removeWhere(
      (date, b) => date.compareTo(today) > 0 && b.gross == 0 && b.out == 0,
    );
    final exact = r.buckets[inspected];
    final normal = kind != 'all' && kind != 'custom';
    String? change;
    if (normal) {
      final prev = calendar(shift(range.from, -1), kind, week);
      final limit = shift(
        prev.from,
        civil(today).difference(civil(range.from)).inDays + 1,
      );
      final partial = today.compareTo(range.to) < 0;
      final prior = read((
        from: prev.from,
        to: partial && limit.compareTo(prev.to) < 0 ? limit : prev.to,
      ));
      change =
          '${cashFlow(r.gross - prior.gross)} vs previous $kind${partial ? ' to date' : ''} in deposits';
    }
    final metrics = {
      'Gross deposits': cashFlow(r.gross),
      'Withdrawals': cashFlow(r.out),
      'Net flow': cashFlow(r.net),
      'Deposit count': '${r.count}',
      'Average': cashFlow(r.average),
      'Largest': cashFlow(r.largest),
      'Active days': '${r.days}',
      if (widget.actor != null)
        'My gross contributions': cashFlow(r.members[widget.actor] ?? 0),
    };
    final text = Theme.of(context).textTheme;
    final values = chart == 'Members'
        ? r.members.values.toList()
        : r.buckets.values
              .map((b) => chart == 'Balance' ? b.balance : b.gross)
              .toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text('Stats', style: text.titleLarge),
            DropdownButton<String>(
              value: kind,
              items: [
                for (final k in [
                  'day',
                  'week',
                  'month',
                  'year',
                  'all',
                  'custom',
                ])
                  DropdownMenuItem(
                    value: k,
                    child: Text(
                      k == 'all'
                          ? 'All time'
                          : k[0].toUpperCase() + k.substring(1),
                    ),
                  ),
              ],
              onChanged: (k) {
                if (k == 'custom') {
                  choose();
                } else {
                  setState(() {
                    kind = k!;
                    anchor = '';
                  });
                }
              },
            ),
            if (widget.actor == null)
              DropdownButton<String>(
                value: zone,
                items: [
                  for (final z in [
                    manila,
                    'UTC',
                    'America/New_York',
                    'Europe/London',
                    'Asia/Tokyo',
                    'Australia/Sydney',
                  ])
                    DropdownMenuItem(value: z, child: Text(z)),
                ],
                onChanged: (z) => setState(() {
                  zone = z!;
                  anchor = '';
                }),
              )
            else
              Text(zone),
          ],
        ),
        if (kind == 'week')
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Start on Sunday'),
            value: week == 0,
            onChanged: (v) => setState(() => week = v ? 0 : 1),
          ),
        if (normal)
          Row(
            children: [
              IconButton(
                tooltip: 'Earlier period',
                onPressed: () => setState(() => anchor = shift(range.from, -1)),
                icon: const Icon(Icons.chevron_left),
              ),
              Expanded(
                child: Text(
                  kind == 'day'
                      ? range.from
                      : '${range.from} – ${shift(range.to, -1)}',
                  textAlign: TextAlign.center,
                ),
              ),
              IconButton(
                tooltip: 'Later period',
                onPressed: range.to.compareTo(today) > 0
                    ? null
                    : () => setState(() => anchor = range.to),
                icon: const Icon(Icons.chevron_right),
              ),
            ],
          ),
        if (kind == 'custom')
          TextButton(
            onPressed: choose,
            child: Text('${range.from} – ${shift(range.to, -1)}'),
          ),
        Wrap(
          spacing: 16,
          runSpacing: 12,
          children: [
            for (final m in metrics.entries)
              SizedBox(
                width: 147,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(m.key, style: text.bodySmall),
                    Text(m.value, style: text.titleMedium),
                  ],
                ),
              ),
          ],
        ),
        const SizedBox(height: 12),
        if (change != null) Text(change),
        Wrap(
          spacing: 6,
          children: [
            for (final c in [
              'Deposits',
              'Balance',
              if (widget.actor != null) 'Members',
            ])
              ChoiceChip(
                label: Text(c),
                selected: chart == c,
                onSelected: (_) => setState(() => chart = c),
              ),
          ],
        ),
        if (values.isEmpty)
          const Text('No entries in this period.')
        else ...[
          Semantics(
            label: '$chart chart. Exact values below.',
            child: LayoutBuilder(
              builder: (context, box) => GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTapUp: chart == 'Members'
                    ? null
                    : (event) {
                        final i =
                            (event.localPosition.dx /
                                    box.maxWidth *
                                    values.length)
                                .floor()
                                .clamp(0, values.length - 1);
                        setState(() => inspected = r.buckets.keys.elementAt(i));
                      },
                child: CustomPaint(
                  size: const Size(double.infinity, 152),
                  painter: _Chart(
                    values,
                    chart,
                    Theme.of(context).colorScheme.primary,
                  ),
                ),
              ),
            ),
          ),
          if (chart != 'Members' && exact != null)
            Text(
              '$inspected · ${cashFlow(chart == 'Balance' ? exact.balance : exact.gross)}',
            ),
          if (chart == 'Members') ...[
            const Text('Share of gross deposits'),
            for (final (i, m) in r.members.entries.indexed)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(
                  Icons.circle,
                  size: 14,
                  color: _colors[i % _colors.length],
                ),
                title: Text(widget.label!(m.key)),
                subtitle: Text(
                  '${formatMinor(m.value)} · ${r.shares[m.key]!.toStringAsFixed(1)}%',
                ),
              ),
          ] else ...[
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [Text(r.buckets.keys.first), Text(r.buckets.keys.last)],
            ),
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              title: const Text('Exact values'),
              children: [
                for (final b in r.buckets.entries)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(b.key),
                    subtitle: Text(
                      '${cashFlow(b.value.gross)} in · ${cashFlow(b.value.out)} out · ${cashFlow(b.value.balance)} balance',
                    ),
                  ),
              ],
            ),
          ],
        ],
      ],
    );
  }
}

const _colors = [
  Color(0xffb53771),
  Color(0xff336ca6),
  Color(0xff248673),
  Color(0xffc37a27),
  Color(0xff7757b2),
];

class _Chart extends CustomPainter {
  final List<int> values;
  final String kind;
  final Color color;
  _Chart(this.values, this.kind, this.color);
  @override
  void paint(Canvas canvas, Size size) {
    final pen = Paint()..color = color;
    if (kind == 'Members') {
      final total = values.fold<int>(0, (a, b) => a + b);
      if (total == 0) return;
      double start = -math.pi / 2;
      pen
        ..style = PaintingStyle.stroke
        ..strokeWidth = 20;
      for (final (i, v) in values.indexed) {
        final angle = 2 * math.pi * v / total;
        pen.color = _colors[i % _colors.length];
        canvas.drawArc(
          Rect.fromCircle(
            center: size.center(Offset.zero),
            radius: math.min(size.width, size.height) * .39,
          ),
          start,
          angle,
          false,
          pen,
        );
        start += angle;
      }
      return;
    }
    final step = size.width / values.length,
        peak = values.fold<int>(1, math.max);
    Offset? previous;
    for (final (i, v) in values.indexed) {
      final h = (size.height - 16) * v / peak;
      final point = Offset((i + .5) * step, size.height - 8 - h);
      if (kind == 'Balance') {
        pen.strokeWidth = 2;
        if (previous != null) canvas.drawLine(previous, point, pen);
        canvas.drawCircle(point, 2.8, pen);
        previous = point;
      } else {
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            Rect.fromLTWH(i * step + .1 * step, point.dy, step * .8, h),
            const Radius.circular(3),
          ),
          pen,
        );
      }
    }
  }

  @override
  bool shouldRepaint(_Chart old) =>
      old.values != values || old.kind != kind || old.color != color;
}
