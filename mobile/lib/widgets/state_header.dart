import 'package:flutter/material.dart';

import '../services/capture_controller.dart';

/// One line describing the current phase.
class StateHeader extends StatelessWidget {
  final CaptureController controller;

  const StateHeader({super.key, required this.controller});

  @override
  Widget build(BuildContext context) {
    final target = controller.target.name;
    final (icon, colour, text) = switch (controller.phase) {
      CapturePhase.recording => (
        Icons.sensors,
        Colors.amberAccent,
        'Recording vibration burst…',
      ),
      CapturePhase.uploading => (
        Icons.cloud_upload_outlined,
        Colors.cyanAccent,
        'Uploading to VibriQ backend…',
      ),
      CapturePhase.processing => (
        Icons.cloud_sync_outlined,
        Colors.cyanAccent,
        'Analysing the recording…',
      ),
      CapturePhase.error => (
        Icons.error_outline,
        Colors.redAccent,
        'Capture not completed',
      ),
      CapturePhase.done => (
        Icons.check_circle_rounded,
        Colors.greenAccent,
        'Synced to $target',
      ),
      CapturePhase.idle => (
        Icons.phone_android_rounded,
        Colors.purpleAccent,
        'Ready at $target',
      ),
    };
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Icon(icon, color: colour),
        const SizedBox(width: 8),
        Flexible(
          child: Text(
            text,
            style: Theme.of(
              context,
            ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
          ),
        ),
      ],
    );
  }
}
