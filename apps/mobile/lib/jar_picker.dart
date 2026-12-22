import 'package:material_ui/material_ui.dart';

import 'guest.dart';
import 'money.dart';

const jarIcons = [
  Icons.shield_outlined,
  Icons.flight_takeoff_rounded,
  Icons.phone_android,
  Icons.favorite_border,
  Icons.card_giftcard,
  Icons.savings_outlined,
];

class JarIcon extends StatelessWidget {
  const JarIcon(this.jar, {super.key});
  final JarData jar;
  @override
  Widget build(BuildContext context) {
    final i = templates.indexOf(jar.name);
    final light = Theme.of(context).brightness == Brightness.light;
    const colors = [
      Color(0xff167568),
      Color(0xff3866b7),
      Color(0xff7651ac),
      Color(0xffad3a64),
      Color(0xff99641c),
      Color(0xffa12960),
    ];
    final index = i < 0
        ? jar.name.runes.fold<int>(0, (sum, v) => sum + v) % colors.length
        : i;
    final tone = colors[index];
    return DecoratedBox(
      decoration: BoxDecoration(
        color: tone.withValues(alpha: light ? .10 : .25),
        borderRadius: BorderRadius.circular(13),
      ),
      child: SizedBox.square(
        dimension: 40,
        child: Icon(
          jarIcons[i < 0 ? 5 : i],
          size: 22,
          color: light ? tone : Color.lerp(tone, Colors.white, .56),
        ),
      ),
    );
  }
}

Future<JarData?> chooseJar(
  BuildContext context,
  List<JarData> jars,
  JarData selected,
  int Function(JarData) balance,
  bool hidden,
) {
  return showModalBottomSheet<JarData>(
    context: context,
    useSafeArea: true,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(ctx).height * .68,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 14),
              child: Text(
                'Choose an Ipon Jar',
                style: Theme.of(ctx).textTheme.titleLarge,
              ),
            ),
            Flexible(
              child: ListView.builder(
                shrinkWrap: true,
                itemCount: jars.length,
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
                itemBuilder: (context, i) {
                  final j = jars[i], current = j.id == selected.id;
                  final colors = Theme.of(context).colorScheme;
                  return ListTile(
                    key: ValueKey('choose-${j.id}'),
                    selected: current,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                    selectedTileColor: colors.secondaryContainer,
                    leading: JarIcon(j),
                    title: Text(j.name),
                    subtitle: Text(
                      [
                        if (!hidden) formatMinor(balance(j)),
                        if (i == 0) 'Default',
                        if (hidden && i != 0) 'Jar ${i + 1}',
                      ].join('  ·  '),
                    ),
                    trailing: Icon(
                      current ? Icons.check_circle : Icons.circle_outlined,
                      color: current ? colors.primary : colors.outlineVariant,
                    ),
                    onTap: () => Navigator.pop(ctx, j),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

class JarPicker extends StatelessWidget {
  const JarPicker(this.jar, this.onPick, {super.key, this.withdraw = false});
  final JarData jar;
  final VoidCallback? onPick;
  final bool withdraw;
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Material(
      color: colors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(15),
        side: BorderSide(color: colors.outlineVariant),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onPick,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: Row(
            children: [
              JarIcon(jar),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      withdraw ? 'Withdraw from' : 'Save to',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    Text(
                      jar.name,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
              if (onPick != null)
                Icon(
                  Icons.expand_more_rounded,
                  semanticLabel: 'Choose jar',
                  color: colors.primary,
                ),
            ],
          ),
        ),
      ),
    );
  }
}
