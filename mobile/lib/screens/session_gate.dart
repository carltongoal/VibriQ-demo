import 'package:flutter/material.dart';

import '../models/site.dart';
import '../services/capture_controller.dart';
import '../services/session_controller.dart';
import '../widgets/app_background.dart';
import 'home_page.dart';
import 'login_page.dart';

/// Shows the capture page only while a user is signed in.
class SessionGate extends StatefulWidget {
  final SessionController session;
  final CaptureController Function(List<Site> sites) createController;

  const SessionGate({
    super.key,
    required this.session,
    required this.createController,
  });

  @override
  State<SessionGate> createState() => _SessionGateState();
}

class _SessionGateState extends State<SessionGate> {
  @override
  void initState() {
    super.initState();
    widget.session.restore();
  }

  @override
  Widget build(BuildContext context) {
    final session = widget.session;
    return ListenableBuilder(
      listenable: session,
      builder: (context, _) => switch (session.status) {
        SessionStatus.restoring => const AppBackground(
          child: Center(child: CircularProgressIndicator()),
        ),
        SessionStatus.signedOut => LoginPage(session: session),
        SessionStatus.unavailable => _Notice(
          message: session.message!,
          session: session,
        ),
        SessionStatus.signedIn when session.sites.isEmpty => _Notice(
          message: 'Your account cannot record at any site yet.',
          session: session,
        ),
        SessionStatus.signedIn => HomePage(
          createController: () => widget.createController(session.sites),
          onSignOut: session.signOut,
        ),
      },
    );
  }
}

class _Notice extends StatelessWidget {
  final String message;
  final SessionController session;

  const _Notice({required this.message, required this.session});

  @override
  Widget build(BuildContext context) {
    return AppBackground(
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: GlassCard(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(message, textAlign: TextAlign.center),
                const SizedBox(height: 18),
                FilledButton(
                  onPressed: session.loadSites,
                  child: const Text('Try again'),
                ),
                TextButton(
                  onPressed: session.signOut,
                  child: const Text('Sign out'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
