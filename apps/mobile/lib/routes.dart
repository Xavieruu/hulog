import 'package:flutter/foundation.dart';

const tabs = ['Home', 'Spaces', 'Stats', 'Me'];
const paths = ['jar/emergency', 'jar/travel'];

class Context {
  final String route;
  final bool preview;
  const Context({required this.route, required this.preview});
  bool get allowed =>
      kDebugMode &&
      preview &&
      [
        '',
        'welcome',
        'activity',
        ...paths,
        ...tabs.map((t) => t.toLowerCase()),
      ].contains(route);
}
