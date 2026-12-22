import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../services/capture_controller.dart';

class CaptureVisualizer extends StatelessWidget {
  final CaptureController controller;

  /// Drives the bars. They are decorative and do not show sensor values.
  final Animation<double> animation;

  const CaptureVisualizer({
    super.key,
    required this.controller,
    required this.animation,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isRecording = controller.isRecording;
    final isBusy = controller.isBusy;
    final statusText = switch (controller.phase) {
      CapturePhase.recording => 'Capturing 30 s vibration snippet',
      CapturePhase.uploading => 'Uploading to VibriQ cloud',
      CapturePhase.processing => 'Waiting for the analysis',
      _ => 'Tap start to capture a new snippet',
    };

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(24),
        gradient: const LinearGradient(
          colors: [Color(0x33110A3C), Color(0x66321F5D)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        border: Border.all(color: Colors.white.withValues(alpha: 0.05)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(
                    colors: [
                      Colors.purpleAccent.withValues(alpha: 0.9),
                      Colors.pinkAccent.withValues(alpha: 0.7),
                    ],
                  ),
                ),
                child: const Icon(Icons.graphic_eq, color: Colors.white),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Live capture portal',
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: Colors.white.withValues(alpha: 0.7),
                        letterSpacing: 0.8,
                      ),
                    ),
                    Text(
                      isRecording
                          ? 'Recording in progress'
                          : (isBusy ? 'Sending recording' : 'Standby'),
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: Colors.white,
                      ),
                    ),
                  ],
                ),
              ),
              if (isRecording)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(999),
                    color: Colors.white.withValues(alpha: 0.1),
                    border: Border.all(
                      color: Colors.pinkAccent.withValues(alpha: 0.8),
                    ),
                  ),
                  child: Text(
                    '${controller.remainingSeconds}s left',
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 18),
          SizedBox(
            height: 120,
            child: AnimatedBuilder(
              animation: animation,
              builder: (context, child) {
                final phase = animation.value;
                return Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: List.generate(22, (index) {
                    final normalized =
                        (math.sin((phase * 2 * math.pi) + index) + 1) / 2;
                    final barHeight = 20 + normalized * (isRecording ? 90 : 40);
                    final color = isRecording
                        ? Color.lerp(
                            const Color(0xFF7C3AED),
                            const Color(0xFFEC4899),
                            normalized,
                          )!
                        : Colors.white.withValues(
                            alpha: 0.15 + normalized * 0.15,
                          );

                    return Container(
                      width: 6,
                      margin: const EdgeInsets.symmetric(horizontal: 2),
                      height: barHeight,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(4),
                        color: color,
                        boxShadow: isRecording
                            ? [
                                BoxShadow(
                                  color: color.withValues(alpha: 0.35),
                                  blurRadius: 10,
                                  offset: const Offset(0, 4),
                                ),
                              ]
                            : null,
                      ),
                    );
                  }),
                );
              },
            ),
          ),
          const SizedBox(height: 16),
          ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: LinearProgressIndicator(
              value: isRecording ? controller.progress : (isBusy ? null : 0.0),
              minHeight: 6,
              backgroundColor: Colors.white.withValues(alpha: 0.1),
              valueColor: const AlwaysStoppedAnimation<Color>(
                Color(0xFFEC4899),
              ),
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Container(
                width: 10,
                height: 10,
                decoration: const BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(
                    colors: [Color(0xFF7C3AED), Color(0xFFEC4899)],
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  statusText,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: Colors.white.withValues(alpha: 0.75),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
