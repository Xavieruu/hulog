import 'dart:async';
import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:local_auth/local_auth.dart';
import 'package:sodium_libs/sodium_libs.dart' show SodiumInit;

import 'device_keys.dart';
import 'migration.dart';
import 'vault.dart';
import 'spaces.dart';

const authUrl = String.fromEnvironment('SUPABASE_URL');
const publishable = String.fromEnvironment('SUPABASE_PUBLISHABLE_KEY');
const apiUrl = String.fromEnvironment('HULOG_API');
const accountsEnabled = authUrl != '' && publishable != '' && apiUrl != '';
const callback = 'app.hulog.hulog://auth/callback';
const storage = FlutterSecureStorage(
  aOptions: AndroidOptions(resetOnError: false),
);

class SessionStore extends LocalStorage {
  const SessionStore();
  @override
  Future<void> initialize() async {}
  @override
  Future<bool> hasAccessToken() => storage.containsKey(key: 'hulog.session');
  @override
  Future<String?> accessToken() => storage.read(key: 'hulog.session');
  @override
  Future<void> removePersistedSession() => storage.delete(key: 'hulog.session');
  @override
  Future<void> persistSession(String value) =>
      storage.write(key: 'hulog.session', value: value);
}

Future<void> initAccount() async {
  if (accountsEnabled) {
    await Supabase.initialize(
      url: authUrl,
      publishableKey: publishable,
      debug: false,
      authOptions: FlutterAuthClientOptions(
        authFlowType: AuthFlowType.pkce,
        localStorage: const SessionStore(),
        detectSessionInUriPredicate: (uri) =>
            uri.replace(query: '', fragment: '').toString().split('?').first ==
                callback &&
            uri.queryParameters.containsKey('code'),
      ),
    );
  }
}

class Recovery extends StatefulWidget {
  final Vault vault;
  final List<Map<String, dynamic>> source;
  final Future<void> Function() archive;
  const Recovery({
    super.key,
    required this.source,
    required this.vault,
    required this.archive,
  });
  @override
  State<Recovery> createState() => _RecoveryState();
}

class _RecoveryState extends State<Recovery> with WidgetsBindingObserver {
  final auth = Supabase.instance.client.auth;
  final email = TextEditingController(),
      otp = TextEditingController(),
      keyInput = TextEditingController();
  bool sent = false, busy = false, gate = false;
  String? message, code;
  String? revoking;
  AccountClient? client;
  Map<String, dynamic>? account;
  Uint8List? secrets;
  List<dynamic> devices = [];
  Timer? timer;
  late final StreamSubscription<AuthState> sub;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    sub = auth.onAuthStateChange.listen(
      (state) {
        if (state.event == AuthChangeEvent.signedIn &&
            !busy &&
            client == null) {
          run(load);
        }
        if (state.event == AuthChangeEvent.signedOut && mounted) {
          setState(clear);
        }
      },
      onError: (_) {
        if (mounted) setState(() => message = 'Sign in again.');
      },
    );
    if (auth.currentSession != null) run(load);
  }

  void clear() {
    lock();
    client?.close();
    client = null;
    account = null;
    sent = false;
  }

  void lock() {
    revoking = null;
    timer?.cancel();
    secrets?.fillRange(0, secrets!.length, 0);
    secrets = null;
    code = null;
    keyInput.clear();
    devices = [];
  }

  void resetTimer() {
    timer?.cancel();
    if (secrets != null || code != null) {
      timer = Timer(const Duration(minutes: 5), () {
        if (mounted) setState(lock);
      });
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused && secrets != null) setState(lock);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    sub.cancel();
    clear();
    email.dispose();
    otp.dispose();
    keyInput.dispose();
    super.dispose();
  }

  Future<void> run(Future<void> Function() action) async {
    if (busy) return;
    setState(() {
      busy = true;
      message = null;
    });
    try {
      await action();
    } on FormatException {
      message = 'Check the recovery key. Records are unchanged.';
    } on ApiError catch (e) {
      message = e.status == 403
          ? 'Sign out and sign in again to authorize this device.'
          : 'Account request failed. Check your connection.';
    } catch (_) {
      message = 'Check your code and connection, then try again.';
    } finally {
      if (mounted) {
        resetTimer();
        setState(() => busy = false);
      }
    }
  }

  Future<void> load() async {
    final user = auth.currentUser!.id;
    final sodium = await SodiumInit.init();
    if (!mounted) return;
    client ??= AccountClient(sodium, user, apiUrl, () {
      if (auth.currentUser?.id != user) throw ApiError(401);
      return auth.currentSession!.accessToken;
    });
    gate = await storage.read(key: 'gate.$user') == 'enabled';
    try {
      account = await client!.call('/v1/accounts/me', proof: false);
    } on ApiError catch (e) {
      if (e.status != 404) rethrow;
      code = client!.createCode();
    }
  }

  Future<bool> authenticate() => LocalAuthentication().authenticate(
    localizedReason: 'Verify to open Hulog on this device',
  );
  Future<void> submit() async {
    final c = client;
    if (c == null) {
      if (!sent) {
        await auth.signInWithOtp(email: email.text.trim());
        sent = true;
        return;
      }
      await auth.verifyOTP(
        type: OtpType.email,
        email: email.text.trim(),
        token: otp.text.trim(),
      );
      otp.clear();
      await load();
      return;
    }
    if (code == null && account == null) {
      await load();
      return;
    }
    final input = keyInput.text.trim();
    if (input.isEmpty || code != null && input != code) {
      throw const FormatException();
    }
    if (gate && !await authenticate()) return;
    if (secrets != null && code != null) {
      if (revoking != null) {
        final next = c.rotateSecrets(secrets!);
        try {
          await c.call(
            '/v1/devices/$revoking',
            method: 'DELETE',
            data: {
              'version': account!['version'],
              'recoveryBox': c.wrap(input, next),
            },
          );
        } finally {
          next.fillRange(0, next.length, 0);
        }
        lock();
        await load();
        return;
      }
      await c.call(
        '/v1/accounts/recovery',
        method: 'POST',
        data: {
          'version': account!['version'],
          'recoveryBox': c.wrap(input, secrets!),
        },
      );
      code = null;
      keyInput.clear();
      await load();
      return;
    }
    final raw = account == null
        ? c.createSecrets()
        : c.unlock(input, account!['recoveryBox'])!;
    await c.enroll(raw, input, account);
    code = null;
    keyInput.clear();
    await load();
    devices = (await c.call('/v1/devices'))['items'];
    secrets = raw;
  }

  @override
  Widget build(BuildContext context) {
    final c = client;
    final unlocked = secrets != null && code == null;
    const gap = SizedBox(height: 16);
    return Scaffold(
      appBar: AppBar(title: const Text('Account')),
      body: SafeArea(
        child: Listener(
          onPointerDown: (_) => resetTimer(),
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 480),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      code != null
                          ? 'Save your recovery key'
                          : unlocked
                          ? 'Trusted devices'
                          : c == null
                          ? 'Sign in to Hulog'
                          : 'Savings locked',
                      style: Theme.of(context).textTheme.headlineMedium,
                    ),
                    gap,
                    if (c == null) ...[
                      const Text(
                        'Your records stay on this device unless you choose to import them.',
                      ),
                      gap,
                      TextField(
                        controller: email,
                        readOnly: sent,
                        keyboardType: TextInputType.emailAddress,
                        autofillHints: const [AutofillHints.email],
                        decoration: const InputDecoration(labelText: 'Email'),
                      ),
                      if (sent) ...[
                        TextField(
                          controller: otp,
                          keyboardType: TextInputType.number,
                          autofillHints: const [AutofillHints.oneTimeCode],
                          decoration: const InputDecoration(
                            labelText: 'Email code',
                          ),
                        ),
                        TextButton(
                          onPressed: () => setState(() => sent = false),
                          child: const Text('Change email or resend'),
                        ),
                      ],
                      if (const bool.fromEnvironment('GOOGLE_AUTH'))
                        TextButton(
                          onPressed: () => run(() async {
                            await auth.signInWithOAuth(
                              OAuthProvider.google,
                              redirectTo: callback,
                            );
                          }),
                          child: const Text('Continue with Google'),
                        ),
                    ] else if (unlocked) ...[
                      Spaces(c, secrets!, widget.vault),
                      Migration(
                        client: c,
                        secrets: secrets!,
                        vault: widget.vault,
                        source: widget.source,
                        archive: widget.archive,
                      ),
                      for (final d in devices)
                        ListTile(
                          title: Text(
                            d['id'] == c.device
                                ? 'This device'
                                : d['id'].toString().substring(0, 8),
                          ),
                          subtitle: Text(
                            d['last_seen'].toString().split('T').first,
                          ),
                          trailing: d['revoked_at'] != null
                              ? const Text('Revoked')
                              : d['id'] == c.device
                              ? null
                              : TextButton(
                                  onPressed: () => run(() async {
                                    final yes = await showDialog<bool>(
                                      context: context,
                                      builder: (ctx) => AlertDialog(
                                        title: const Text(
                                          'Save and confirm a new recovery key to revoke this device. Other devices will need the new key.',
                                        ),
                                        actions: [
                                          TextButton(
                                            onPressed: () =>
                                                Navigator.pop(ctx, false),
                                            child: const Text('Cancel'),
                                          ),
                                          TextButton(
                                            onPressed: () =>
                                                Navigator.pop(ctx, true),
                                            child: const Text('Revoke'),
                                          ),
                                        ],
                                      ),
                                    );
                                    if (yes == true) {
                                      revoking = d['id'];
                                      code = c.createCode();
                                    }
                                  }),
                                  child: const Text('Revoke'),
                                ),
                        ),
                      SwitchListTile(
                        title: const Text(
                          'Also require device PIN or biometrics',
                        ),
                        value: gate,
                        onChanged: (v) => run(() async {
                          if (await authenticate()) {
                            await storage.write(
                              key: 'gate.${c.user}',
                              value: v ? 'enabled' : 'disabled',
                            );
                            gate = v;
                          }
                        }),
                      ),
                      FilledButton(
                        onPressed: () => setState(lock),
                        child: const Text('Lock now'),
                      ),
                      TextButton(
                        onPressed: () => setState(() => code = c.createCode()),
                        child: const Text('Replace recovery key'),
                      ),
                    ] else ...[
                      if (code != null) ...[
                        const Text(
                          'Keep this key offline. Email alone cannot restore your savings.',
                        ),
                        gap,
                        SelectableText(code!),
                        gap,
                      ],
                      if (code != null || account != null)
                        TextField(
                          controller: keyInput,
                          autocorrect: false,
                          enableSuggestions: false,
                          obscureText: true,
                          decoration: InputDecoration(
                            labelText: code == null
                                ? 'Recovery key'
                                : 'Confirm saved key',
                          ),
                        ),
                    ],
                    gap,
                    if (message != null)
                      Semantics(
                        liveRegion: true,
                        child: Text(
                          message!,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                      ),
                    if (!unlocked)
                      FilledButton(
                        onPressed: busy ? null : () => run(submit),
                        child: Text(
                          busy
                              ? 'Please wait…'
                              : c != null
                              ? code != null
                                    ? 'Confirm key'
                                    : account == null
                                    ? 'Retry'
                                    : 'Unlock'
                              : sent
                              ? 'Verify code'
                              : 'Send email code',
                        ),
                      ),
                    if (c != null)
                      TextButton(
                        onPressed: busy
                            ? null
                            : () => run(() async {
                                if (c.syncing || c.sharing) {
                                  message = 'Sync is running. Try signing out when it finishes.';
                                  return;
                                }
                                c.signingOut = true;
                                try {
                                  if (!await widget.vault.clearAccount(
                                    c.user,
                                  )) {
                                    if (!context.mounted) return;
                                    final discard = await showDialog<bool>(
                                      context: context,
                                      builder: (ctx) => AlertDialog(
                                        title: const Text(
                                          'An upload is unconfirmed',
                                        ),
                                        content: const Text(
                                          'Cancel to sync first or remove the queued copy. Your guest records stay on this device.',
                                        ),
                                        actions: [
                                          TextButton(
                                            onPressed: () =>
                                                Navigator.pop(ctx, false),
                                            child: const Text('Cancel'),
                                          ),
                                          TextButton(
                                            onPressed: () =>
                                                Navigator.pop(ctx, true),
                                            child: const Text(
                                              'Remove copy and sign out',
                                            ),
                                          ),
                                        ],
                                      ),
                                    );
                                    if (discard != true) return;
                                    await widget.vault.clearAccount(
                                      c.user,
                                      discard: true,
                                    );
                                  }
                                  await storage.delete(
                                    key: 'hulog.device.${c.user}',
                                  );
                                  clear();
                                  await auth.signOut(scope: SignOutScope.local);
                                } finally {
                                  c.signingOut = false;
                                }
                              }),
                        child: const Text('Sign out'),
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
