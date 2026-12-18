import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'routes.dart';
import 'shell.dart';

Future<void> main() async {
  final binding = WidgetsFlutterBinding.ensureInitialized();
  final route = binding.platformDispatcher.defaultRouteName.replaceFirst(
    RegExp('^/'),
    '',
  );
  final prefs = await SharedPreferences.getInstance();
  runApp(
    Shell(
      ctx: Context(route: route, preview: kDebugMode),
      prefs: prefs,
    ),
  );
}
