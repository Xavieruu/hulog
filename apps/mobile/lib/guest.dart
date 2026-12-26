import 'dart:math';

import 'money.dart';

const templates = [
  'Emergency fund',
  'Travel',
  'Gadget',
  'Wedding',
  'Christmas',
  'Custom',
];
String manilaDay([DateTime? time]) => (time ?? DateTime.now())
    .toUtc()
    .add(const Duration(hours: 8))
    .toIso8601String()
    .substring(0, 10);
String guestId() {
  final random = Random.secure();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replaceAllMapped(
    RegExp('[xy]'),
    (m) => (m[0] == 'y' ? 8 + random.nextInt(4) : random.nextInt(16))
        .toRadixString(16),
  );
}

class Guest {
  final String nickname;
  final space = 'Personal', currency = 'PHP';
  final List<JarData> jars;
  final List<int> presets;
  final Map<String, dynamic> settings;
  JarData display(JarData j) => JarData(
    j.id,
    j.name,
    settings[j.id]?['goal'] ?? j.goal,
    j.opening,
    j.opened,
    settings[j.id]?['deadline'] ?? j.deadline,
  );
  bool archived(JarData j) => settings[j.id]?['archived'] == true;
  Guest(
    this.nickname, {
    this.settings = const {},
    List<JarData>? jars,
    List<int>? presets,
  }) : jars = jars ?? [],
       presets = presets ?? [2000, 5000, 10000, 20000, 50000, 100000];
  Map<String, dynamic> toJson() => {
    'nickname': nickname,
    'settings': settings,
    'jars': jars,
    'presets': presets,
    'space': space,
    'currency': currency,
  };
  factory Guest.fromJson(Map<String, dynamic> m) => Guest(
    m['nickname'],
    settings: m['settings'] ?? const {},
    jars: [for (final j in m['jars']) JarData.fromJson(j)],
    presets: List<int>.from(m['presets']),
  );
}

class JarData {
  final String id, name, opened, deadline;
  final int goal, opening;
  JarData(
    this.id,
    this.name,
    this.goal,
    this.opening,
    this.opened,
    this.deadline,
  );
  factory JarData.create(
    String name,
    String goal,
    String opening,
    String opened,
    String deadline,
  ) {
    int amount(String text) {
      if (text.isEmpty) return 0;
      return parseMinor(text).value ??
          (throw const FormatException(
            'Enter ₱0.01 to ₱999,999,999.99 or leave the amount blank.',
          ));
    }

    if (name.trim().isEmpty) {
      throw const FormatException('Give your jar a name.');
    }
    if (opened.isEmpty || opened.compareTo(manilaDay()) > 0) {
      throw const FormatException('Choose an opening date up to today.');
    }
    if (deadline.isNotEmpty && deadline.compareTo(opened) < 0) {
      throw const FormatException(
        'Choose a deadline on or after the opening date.',
      );
    }
    return JarData(
      guestId(),
      name.trim(),
      amount(goal),
      RegExp(r'^0(\.00?)?$').hasMatch(opening) ? 0 : amount(opening),
      opened,
      deadline,
    );
  }
  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'goal': goal,
    'opening': opening,
    'opened': opened,
    'deadline': deadline,
  };
  factory JarData.fromJson(Map<String, dynamic> m) => JarData(
    m['id'],
    m['name'],
    m['goal'],
    m['opening'],
    m['opened'],
    m['deadline'],
  );
}
