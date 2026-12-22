import 'package:flutter/material.dart';

import '../services/capture_controller.dart';

class CentralStatus extends StatelessWidget {
  final CaptureController controller;

  /// Plays once when a capture finishes.
  final Animation<double> animation;

  const CentralStatus({
    super.key,
    required this.controller,
    required this.animation,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    if (controller.isRecording) {
      return SizedBox(
        width: 170,
        height: 170,
        child: Stack(
          alignment: Alignment.center,
          children: [
            SizedBox.expand(
              child: TweenAnimationBuilder<double>(
                tween: Tween<double>(begin: 0.0, end: controller.progress),
                duration: const Duration(milliseconds: 400),
                curve: Curves.easeInOut,
                builder: (context, value, child) {
                  return CircularProgressIndicator(
                    value: value,
                    strokeWidth: 6,
                    strokeCap: StrokeCap.round,
                    valueColor: const AlwaysStoppedAnimation<Color>(
                      Color(0xFFEC4899),
                    ),
                    backgroundColor: Colors.white.withValues(alpha: 0.08),
                  );
                },
              ),
            ),
            Container(
              width: 120,
              height: 120,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: Colors.deepPurple.withValues(alpha: 0.15),
                border: Border.all(
                  color: Colors.deepPurpleAccent.withValues(alpha: 0.6),
                  width: 1.5,
                ),
              ),
              child: const Center(
                child: Icon(
                  Icons.sensors_outlined,
                  size: 42,
                  color: Colors.white,
                ),
              ),
            ),
          ],
        ),
      );
    }

    if (controller.isBusy) {
      return ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 160),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const SizedBox(
              width: 54,
              height: 54,
              child: CircularProgressIndicator(
                strokeWidth: 4,
                valueColor: AlwaysStoppedAnimation<Color>(Color(0xFFEC4899)),
              ),
            ),
            const SizedBox(height: 12),
            Text(
              controller.phase == CapturePhase.uploading
                  ? 'Sending your recording…'
                  : 'Analysing…',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: Colors.white.withValues(alpha: 0.8),
              ),
            ),
          ],
        ),
      );
    }

    if (controller.phase == CapturePhase.done) {
      return ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 160),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            ScaleTransition(
              scale: CurvedAnimation(
                parent: animation,
                curve: Curves.elasticOut,
              ),
              child: Container(
                width: 84,
                height: 84,
                decoration: const BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(
                    colors: [Color(0xFF22C55E), Color(0xFF4ADE80)],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                ),
                child: const Icon(
                  Icons.check_rounded,
                  size: 44,
                  color: Colors.white,
                ),
              ),
            ),
            const SizedBox(height: 12),
            Text(
              '${controller.target.name}\nupdated',
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      );
    }

    if (controller.phase == CapturePhase.error) {
      return ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 160),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 84,
              height: 84,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: Colors.red.withValues(alpha: 0.18),
                border: Border.all(color: Colors.redAccent, width: 1.5),
              ),
              child: const Icon(
                Icons.error_outline,
                size: 40,
                color: Colors.redAccent,
              ),
            ),
            const SizedBox(height: 12),
            Text(
              'No measurement',
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      );
    }

    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 170),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            width: 90,
            height: 90,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: const LinearGradient(
                colors: [Color(0xFF7C3AED), Color(0xFFEC4899)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              boxShadow: [
                BoxShadow(
                  color: Colors.deepPurple.withValues(alpha: 0.6),
                  blurRadius: 24,
                  offset: const Offset(0, 10),
                ),
              ],
            ),
            child: const Icon(
              Icons.touch_app_rounded,
              size: 42,
              color: Colors.white,
            ),
          ),
          const SizedBox(height: 12),
          Text(
            'Place the phone on a firm\nsurface and tap start.',
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: Colors.white.withValues(alpha: 0.8),
            ),
          ),
        ],
      ),
    );
  }
}
