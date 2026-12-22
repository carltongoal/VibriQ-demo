import 'package:flutter/material.dart';

import '../services/capture_controller.dart';

class QuickStats extends StatelessWidget {
  final CaptureController controller;

  const QuickStats({super.key, required this.controller});

  String get _lastResult {
    final result = controller.result;
    if (result == null) {
      return controller.phase == CapturePhase.error
          ? 'Needs retry'
          : 'Awaiting capture';
    }
    final peak = result.peakFreqHz;
    return peak == null ? 'Processing' : 'Peak ${peak.toStringAsFixed(2)} Hz';
  }

  @override
  Widget build(BuildContext context) {
    final rate = controller.sampleRateHz;
    final isDone = controller.phase == CapturePhase.done;

    return Column(
      children: [
        Row(
          children: [
            Expanded(
              child: _MetricTile(
                icon: Icons.timer_outlined,
                label: 'Capture',
                value: controller.isRecording
                    ? '${controller.remainingSeconds}s left'
                    : '30 s capture',
                caption: rate == null
                    ? 'Up to 100 samples per second'
                    : 'Last rate ${rate.toStringAsFixed(1)} Hz',
                accent: const Color(0xFFEC4899),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _MetricTile(
                icon: Icons.location_on_outlined,
                label: 'Target Site',
                value: controller.target.name,
                caption: controller.target.description,
                accent: const Color(0xFF7C3AED),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: _MetricTile(
                icon: Icons.cloud_upload_outlined,
                label: 'Cloud Link',
                value: switch (controller.phase) {
                  CapturePhase.recording => 'Capturing',
                  CapturePhase.uploading => 'Uploading',
                  CapturePhase.processing => 'Processing',
                  _ => 'Idle',
                },
                caption: controller.isBusy
                    ? 'Waiting for the server'
                    : 'Ready to sync',
                accent: Colors.cyanAccent,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _MetricTile(
                icon: isDone
                    ? Icons.verified_outlined
                    : Icons.history_toggle_off,
                label: 'Result',
                value: _lastResult,
                caption: isDone ? 'Confirmed by the server' : 'No result yet',
                accent: isDone ? Colors.greenAccent : Colors.white70,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _MetricTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  final String caption;
  final Color accent;

  const _MetricTile({
    required this.icon,
    required this.label,
    required this.value,
    required this.caption,
    required this.accent,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.05),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: Colors.white.withValues(alpha: 0.05)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.35),
            blurRadius: 18,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 34,
                height: 34,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(
                    colors: [
                      accent.withValues(alpha: 0.85),
                      accent.withValues(alpha: 0.4),
                    ],
                  ),
                ),
                child: Icon(icon, size: 18, color: Colors.black87),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  label.toUpperCase(),
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: Colors.white.withValues(alpha: 0.7),
                    letterSpacing: 0.7,
                  ),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            value,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.titleMedium?.copyWith(
              color: Colors.white,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            caption,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.bodySmall?.copyWith(
              color: Colors.white.withValues(alpha: 0.6),
            ),
          ),
        ],
      ),
    );
  }
}
