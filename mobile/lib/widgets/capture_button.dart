import 'package:flutter/material.dart';

import '../services/capture_controller.dart';

class CaptureButton extends StatelessWidget {
  final CaptureController controller;

  const CaptureButton({super.key, required this.controller});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isRecording = controller.isRecording;
    final isBusy = controller.isBusy;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: isBusy
            ? null
            : (isRecording ? controller.stopAndUpload : controller.start),
        borderRadius: BorderRadius.circular(999),
        child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 300),
          child: Container(
            key: ValueKey(isBusy ? 'upload' : (isRecording ? 'stop' : 'start')),
            width: double.infinity,
            constraints: const BoxConstraints(minHeight: 60),
            padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 20),
            decoration: BoxDecoration(
              gradient: isBusy
                  ? null
                  : isRecording
                  ? const LinearGradient(
                      colors: [Color(0xFFFF5F6D), Color(0xFFFDB99B)],
                      begin: Alignment.centerLeft,
                      end: Alignment.centerRight,
                    )
                  : const LinearGradient(
                      colors: [Color(0xFF34D399), Color(0xFF10B981)],
                      begin: Alignment.centerLeft,
                      end: Alignment.centerRight,
                    ),
              color: isBusy ? Colors.white.withValues(alpha: 0.12) : null,
              borderRadius: BorderRadius.circular(999),
              boxShadow: isBusy
                  ? null
                  : [
                      BoxShadow(
                        color:
                            (isRecording
                                    ? Colors.redAccent
                                    : Colors.greenAccent)
                                .withValues(alpha: 0.4),
                        blurRadius: 24,
                        offset: const Offset(0, 10),
                        spreadRadius: 2,
                      ),
                    ],
            ),
            child: Center(
              child: AnimatedSwitcher(
                duration: const Duration(milliseconds: 250),
                child: isRecording
                    ? Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(
                            Icons.stop_circle_rounded,
                            color: Colors.white,
                            size: 26,
                          ),
                          const SizedBox(width: 10),
                          Flexible(
                            child: Text(
                              'Stop & Upload (${controller.remainingSeconds} s)',
                              style: theme.textTheme.titleLarge?.copyWith(
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                                fontSize: 18,
                              ),
                            ),
                          ),
                        ],
                      )
                    : isBusy
                    ? Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(
                              strokeWidth: 2.5,
                              valueColor: AlwaysStoppedAnimation<Color>(
                                Colors.white,
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Flexible(
                            child: Text(
                              controller.phase == CapturePhase.uploading
                                  ? 'Uploading to VibriQ…'
                                  : 'Processing…',
                              style: theme.textTheme.titleLarge?.copyWith(
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                                fontSize: 18,
                              ),
                            ),
                          ),
                        ],
                      )
                    : Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(
                            Icons.play_arrow_rounded,
                            color: Colors.white,
                            size: 28,
                          ),
                          const SizedBox(width: 10),
                          Flexible(
                            child: Text(
                              'Start Capture',
                              style: theme.textTheme.titleLarge?.copyWith(
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                                fontSize: 18,
                                letterSpacing: 0.5,
                              ),
                            ),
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
