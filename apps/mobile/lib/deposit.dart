import 'package:material_ui/material_ui.dart';

import 'guest.dart';
import 'jar_picker.dart';
import 'models.dart' show Entry;
import 'money.dart';
import 'vault.dart';

class Deposit extends StatefulWidget {
  final Guest guest;
  final JarData jar;
  final Vault vault;
  final List<Entry> entries;
  final int total;
  final int Function(JarData) balance;
  final bool hidden;
  final bool withdraw;
  const Deposit({
    super.key,
    required this.guest,
    required this.jar,
    required this.vault,
    required this.entries,
    required this.total,
    required this.balance,
    required this.hidden,
    this.withdraw = false,
  });
  @override
  State<Deposit> createState() => _DepositState();
}

class _DepositState extends State<Deposit> {
  late JarData destination = widget.jar;
  late final jars = widget.guest.jars
      .where((j) => !widget.guest.archived(j))
      .map(widget.guest.display)
      .toList();
  final id = guestId();
  final stack = <int>[];
  final custom = TextEditingController(),
      note = TextEditingController(),
      reference = TextEditingController();
  late final presets = [
    for (final n in widget.guest.presets)
      TextEditingController(
        text: formatMinor(n).substring(1).replaceAll(',', ''),
      ),
  ];
  bool busy = false, accepted = false, editing = false;
  String? error;
  String date = manilaDay();
  int get amount => sumMinor(stack);
  bool get repeated => widget.entries.any(
    (e) =>
        e.jarId == destination.id &&
        (e.type == 'withdrawal') == widget.withdraw &&
        e.amountMinor == amount.toString() &&
        DateTime.now().millisecondsSinceEpoch - int.parse(e.recordedAt) < 60000,
  );
  @override
  void dispose() {
    for (final c in [custom, note, reference, ...presets]) {
      c.dispose();
    }
    super.dispose();
  }

  void update(VoidCallback action) => setState(() {
    action();
    error = null;
    accepted = false;
  });
  void add(int? value) {
    if (value == null || amount + value > 99999999999) {
      setState(
        () => error =
            'Use up to two decimal places and a total up to ₱999,999,999.99.',
      );
      return;
    }
    update(() => stack.add(value));
  }

  Future<void> confirm() async {
    if (busy) return;
    if (!editing) {
      if (custom.text.trim().isNotEmpty) {
        setState(() => error = 'Add the custom amount or clear it first.');
        return;
      }
      if (amount == 0 ||
          date.compareTo(destination.opened) < 0 ||
          date.compareTo(manilaDay()) > 0) {
        setState(() => error = 'Check the amount and contribution date.');
        return;
      }
      if ((repeated || isLarge(amount)) && !accepted) {
        setState(() => error = 'Check the amount and acknowledge the warning.');
        return;
      }
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      if (editing) {
        final values = presets
            .map((c) => parseMinor(c.text.trim()).value)
            .whereType<int>()
            .toList();
        if (values.toSet().length != 6) {
          error = 'Enter six different valid amounts.';
          return;
        }
        final g = widget.guest;
        await widget.vault.saveProfile(
          Guest(
            g.nickname,
            settings: g.settings,
            jars: g.jars,
            presets: values,
          ),
        );
        g.presets
          ..clear()
          ..addAll(values);
        editing = false;
        return;
      }
      if (widget.withdraw && amount > widget.total) {
        error = 'This amount exceeds the jar balance.';
        return;
      }
      sumMinor([widget.total, widget.withdraw ? -amount : amount]);
      final now = DateTime.now().millisecondsSinceEpoch;
      final denominations = <String, int>{};
      for (final n in stack) {
        denominations.update('$n', (v) => v + 1, ifAbsent: () => 1);
      }
      final Entry entry = (
        id: id,
        jarId: destination.id,
        type: widget.withdraw ? 'withdrawal' : 'deposit',
        amountMinor: '$amount',
        recorderId: 'guest',
        contributorId: widget.withdraw ? null : 'guest',
        recordedAt: '$now',
        effectiveAt:
            (widget.withdraw || date == manilaDay()
                    ? now
                    : DateTime.parse('${date}T00:00:00+08:00')
                          .millisecondsSinceEpoch)
                .toString(),
        status: 'pending',
        revision: 1,
        denominations: denominations,
        note: note.text.trim(),
        reference: reference.text.trim(),
      );
      final result = await commitDraft(widget.vault, entry);
      if (!result.ok) {
        error = 'Could not save. Check available space and try again.';
        return;
      }
      if (mounted) Navigator.pop(context, entry);
    } catch (_) {
      error = 'Could not save. Check your balance and available space.';
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> pick() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime.parse(date),
      firstDate: DateTime.parse(destination.opened),
      lastDate: DateTime.parse(manilaDay()),
    );
    if (picked != null && mounted) {
      setState(() => date = picked.toIso8601String().substring(0, 10));
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final recent = widget.entries
        .map((e) => int.parse(e.amountMinor))
        .toSet()
        .take(3);
    const gap = SizedBox(height: 12);
    Widget field(TextEditingController c, String label, {bool money = false}) =>
        TextField(
          controller: c,
          keyboardType: money
              ? const TextInputType.numberWithOptions(decimal: true)
              : TextInputType.text,
          maxLength: money
              ? null
              : c == note
              ? 500
              : 100,
          decoration: InputDecoration(
            labelText: label,
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
          ),
        );
    return PopScope(
      canPop: !busy,
      child: SafeArea(
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(
            16,
            12,
            16,
            MediaQuery.viewInsetsOf(context).bottom + 16,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      editing
                          ? 'Edit presets'
                          : widget.withdraw
                          ? 'Withdraw'
                          : 'Maghulog',
                      style: text.titleLarge?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Close',
                    onPressed: busy ? null : () => Navigator.pop(context),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              if (editing) ...[
                for (int i = 0; i < 6; i++) ...[
                  gap,
                  field(presets[i], 'Preset ${i + 1} (₱)', money: true),
                ],
                TextButton(
                  onPressed: busy ? null : () => update(() => editing = false),
                  child: const Text('Cancel'),
                ),
              ] else ...[
                JarPicker(
                  destination,
                  widget.withdraw || busy || jars.length < 2
                      ? null
                      : () async {
                          FocusScope.of(context).unfocus();
                          final jar = await chooseJar(
                            context,
                            jars,
                            destination,
                            widget.balance,
                            widget.hidden,
                          );
                          if (!mounted ||
                              jar == null ||
                              jar.id == destination.id) {
                            return;
                          }
                          update(() {
                            destination = jar;
                            if (date.compareTo(jar.opened) < 0) {
                              date = jar.opened;
                              error = 'Date adjusted to the opening date of this jar.';
                            }
                          });
                        },
                  withdraw: widget.withdraw,
                ),
                gap,
                Semantics(
                  liveRegion: true,
                  child: Text(
                    formatMinor(amount),
                    textAlign: TextAlign.center,
                    style: text.headlineLarge,
                  ),
                ),
                gap,
                LayoutBuilder(
                  builder: (context, box) {
                    final columns = box.maxWidth < 260 ? 2 : 3;
                    final colors = Theme.of(context).colorScheme;
                    return Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        for (final n in widget.guest.presets)
                          SizedBox(
                            width: (box.maxWidth - 8 * (columns - 1)) / columns,
                            child: OutlinedButton(
                              style: OutlinedButton.styleFrom(
                                backgroundColor: stack.contains(n)
                                    ? colors.secondaryContainer
                                    : colors.surface,
                                foregroundColor: colors.onSurface,
                                side: BorderSide(
                                  color: stack.contains(n)
                                      ? colors.primary
                                      : colors.outlineVariant,
                                ),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 6,
                                ),
                              ),
                              onPressed: busy ? null : () => add(n),
                              child: Text(
                                formatMinor(n),
                                textAlign: TextAlign.center,
                              ),
                            ),
                          ),
                      ],
                    );
                  },
                ),
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  children: [
                    TextButton(
                      onPressed: stack.isEmpty
                          ? null
                          : () => update(() => stack.removeLast()),
                      child: const Text('Undo'),
                    ),
                    TextButton(
                      onPressed: () => update(() {
                        stack.clear();
                        custom.clear();
                      }),
                      child: const Text('Reset'),
                    ),
                    TextButton(
                      onPressed: () => update(() => editing = true),
                      child: const Text('Edit presets'),
                    ),
                  ],
                ),
                gap,
                Row(
                  children: [
                    Expanded(
                      child: field(custom, 'Custom amount (₱)', money: true),
                    ),
                    TextButton(
                      onPressed: () {
                        add(parseMinor(custom.text.trim()).value);
                        if (error == null) custom.clear();
                      },
                      child: const Text('Add'),
                    ),
                  ],
                ),
                if (recent.isNotEmpty)
                  Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      const Text('Recent'),
                      for (final n in recent)
                        TextButton(
                          onPressed: () => add(n),
                          child: Text(formatMinor(n)),
                        ),
                    ],
                  ),
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: const Text('Date, note & reference'),
                  children: [
                    TextButton(
                      onPressed: widget.withdraw ? null : pick,
                      child: Text(
                        widget.withdraw
                            ? 'Withdrawal today'
                            : 'Contribution date · $date',
                      ),
                    ),
                    gap,
                    field(note, 'Private note'),
                    gap,
                    field(reference, 'Reference'),
                  ],
                ),
                if (repeated || isLarge(amount))
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      '${isLarge(amount) ? "Large amount. " : ""}${repeated ? "You just recorded this amount in this jar. " : ""}Save anyway',
                    ),
                    value: accepted,
                    onChanged: (v) => setState(() {
                      accepted = v!;
                      error = null;
                    }),
                  ),
              ],
              if (error != null)
                Semantics(
                  liveRegion: true,
                  child: Text(
                    error!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ),
              gap,
              if (!editing && amount > 0)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                    '${widget.withdraw ? "From" : "To"} · ${destination.name}',
                    textAlign: TextAlign.center,
                    style: text.labelLarge,
                  ),
                ),
              FilledButton(
                onPressed: busy || (!editing && amount == 0) ? null : confirm,
                child: Text(
                  busy
                      ? 'Saving…'
                      : editing
                      ? 'Save presets'
                      : 'Confirm ${formatMinor(amount)}',
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
