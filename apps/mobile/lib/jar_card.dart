import 'package:material_ui/material_ui.dart';

import 'guest.dart';
import 'jar_picker.dart';
import 'money.dart';

class JarCard extends StatelessWidget {
  final JarData jar;
  final int balance;
  final bool hidden, archived, preferred;
  final VoidCallback add, withdraw, settings, details, reopen;
  const JarCard({
    super.key,
    required this.jar,
    required this.balance,
    required this.hidden,
    required this.archived,
    required this.preferred,
    required this.add,
    required this.withdraw,
    required this.settings,
    required this.details,
    required this.reopen,
  });
  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme, t = Theme.of(context).textTheme;
    final goal = jar.goal, reached = goal > 0 && balance >= goal;
    final overdue =
        jar.deadline.isNotEmpty &&
        jar.deadline.compareTo(manilaDay()) < 0 &&
        !reached;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Material(
        color: c.surface,
        clipBehavior: Clip.antiAlias,
        shape: RoundedRectangleBorder(
          side: BorderSide(color: c.outlineVariant),
          borderRadius: BorderRadius.circular(20),
        ),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 12, 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  JarIcon(jar),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(jar.name, style: t.titleMedium),
                        if (archived || preferred)
                          Text(
                            archived ? 'Archived' : 'Default jar',
                            style: t.bodySmall?.copyWith(color: c.primary),
                          ),
                      ],
                    ),
                  ),
                  if (!archived)
                    IconButton(
                      tooltip: 'Jar settings for ${jar.name}',
                      onPressed: settings,
                      icon: Icon(
                        Icons.settings_outlined,
                        size: 21,
                        color: c.onSurfaceVariant,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(
                    hidden ? '••••' : formatMinor(balance),
                    style: t.headlineMedium?.copyWith(
                      fontSize: 24,
                      letterSpacing: -.7,
                    ),
                  ),
                  if (!hidden && goal > 0)
                    Text('of ${formatMinor(goal)}', style: t.bodySmall),
                ],
              ),
              if (goal > 0 && !hidden) ...[
                const SizedBox(height: 9),
                LinearProgressIndicator(
                  value: (balance / goal).clamp(0, 1),
                  minHeight: 7,
                  borderRadius: BorderRadius.circular(8),
                  backgroundColor: c.outlineVariant,
                  stopIndicatorRadius: 0,
                  semanticsLabel: '${jar.name} progress',
                ),
                const SizedBox(height: 6),
                Text(
                  reached
                      ? 'Goal reached'
                      : '${formatMinor(goal - balance)} to go',
                  style: t.bodySmall,
                ),
              ],
              if (jar.deadline.isNotEmpty)
                Text(
                  overdue && !hidden
                      ? 'Target date passed · Edit or remove it in settings'
                      : 'Target date · ${jar.deadline}',
                  style: t.bodySmall,
                ),
              const SizedBox(height: 10),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  if (archived)
                    OutlinedButton(
                      onPressed: reopen,
                      child: const Text('Reopen'),
                    )
                  else ...[
                    FilledButton.tonalIcon(
                      key: ValueKey('add-${jar.id}'),
                      onPressed: add,
                      icon: const Icon(Icons.add, size: 18),
                      label: const Text('Add'),
                      style: FilledButton.styleFrom(
                        backgroundColor: c.secondaryContainer,
                        foregroundColor: c.primary,
                        side: BorderSide.none,
                        minimumSize: const Size(0, 44),
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                      ),
                    ),
                    TextButton(
                      onPressed: balance > 0 ? withdraw : null,
                      child: const Text('Withdraw'),
                    ),
                  ],
                  IconButton(
                    tooltip: 'History and stats for ${jar.name}',
                    onPressed: details,
                    icon: const Icon(Icons.history_rounded),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
