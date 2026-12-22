import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'config.dart';
import 'screens/home_page.dart';
import 'services/capture_controller.dart';
import 'services/sensor_service.dart';
import 'services/upload_service.dart';

void main() {
  if (apiBase.isEmpty || uploadKey.isEmpty) {
    throw StateError('Build with VIBRIQ_API_BASE and VIBRIQ_UPLOAD_KEY');
  }
  if (kReleaseMode && !apiBase.startsWith('https://')) {
    throw StateError('Release builds need an HTTPS address');
  }
  runApp(
    VibriQApp(
      createController: () => CaptureController(
        sensor: SensorService(),
        uploader: UploadService(apiBase: apiBase, uploadKey: uploadKey),
      ),
    ),
  );
}

class VibriQApp extends StatelessWidget {
  final CaptureController Function() createController;

  const VibriQApp({super.key, required this.createController});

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
      home: HomePage(createController: createController),
    );
  }
}
