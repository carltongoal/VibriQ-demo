import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'config.dart';
import 'models/site.dart';
import 'screens/session_gate.dart';
import 'services/api_client.dart';
import 'services/capture_controller.dart';
import 'services/sensor_service.dart';
import 'services/session_controller.dart';
import 'services/upload_service.dart';

void main() {
  if (apiBase.isEmpty) {
    throw StateError('Build with VIBRIQ_API_BASE');
  }
  if (kReleaseMode && !apiBase.startsWith('https://')) {
    throw StateError('Release builds need an HTTPS address');
  }
  WidgetsFlutterBinding.ensureInitialized();
  final api = ApiClient(apiBase: apiBase);
  runApp(
    VibriQApp(
      session: SessionController(api: api),
      createController: (sites) => CaptureController(
        sites: sites,
        sensor: SensorService(),
        uploader: UploadService(api),
      ),
    ),
  );
}

class VibriQApp extends StatelessWidget {
  final SessionController session;
  final CaptureController Function(List<Site> sites) createController;

  const VibriQApp({
    super.key,
    required this.session,
    required this.createController,
  });

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'VibriQ',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: Colors.deepPurple,
          brightness: Brightness.dark,
        ),
        scaffoldBackgroundColor: const Color(0xFF050519),
        fontFamily: 'Roboto',
      ),
      home: SessionGate(session: session, createController: createController),
    );
  }
}
