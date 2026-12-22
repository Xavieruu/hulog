import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'routes.dart';
import 'recovery.dart';
import 'shell.dart';

Future<void> main() async {
  final binding = WidgetsFlutterBinding.ensureInitialized();
  final route = binding.platformDispatcher.defaultRouteName.replaceFirst(
    RegExp('^/'),
    '',
  );
  await initAccount();
  final prefs = await SharedPreferences.getInstance();
  runApp(
    Shell(
      ctx: Context(
        route: route.startsWith('auth/callback') ? '' : route,
        preview: kDebugMode,
      ),
      prefs: prefs,
    ),
  );
}
