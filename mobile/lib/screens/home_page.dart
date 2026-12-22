import 'package:flutter/material.dart';

import '../models/processing_result.dart';
import '../services/capture_controller.dart';
import '../widgets/app_background.dart';
import '../widgets/capture_button.dart';
import '../widgets/capture_visualizer.dart';
import '../widgets/central_status.dart';
import '../widgets/header_bar.dart';
import '../widgets/quick_stats.dart';
import '../widgets/state_header.dart';
import '../widgets/target_selector.dart';

class HomePage extends StatefulWidget {
  final CaptureController Function() createController;
  final VoidCallback onSignOut;

  const HomePage({
    super.key,
    required this.createController,
    required this.onSignOut,
  });

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> with TickerProviderStateMixin {
  late final CaptureController _controller;
  late final AppLifecycleListener _lifecycle;
  late final AnimationController _cardAnimation;
  late final Animation<double> _fadeAnimation;
  late final Animation<double> _scaleAnimation;
  late final AnimationController _recordingAnimation;
  CapturePhase _lastPhase = CapturePhase.idle;

  @override
  void initState() {
    super.initState();
    _controller = widget.createController()..addListener(_onChange);
    _lifecycle = AppLifecycleListener(onHide: _controller.interrupt);
    _cardAnimation = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 500),
      value: 1,
    );
    _fadeAnimation = CurvedAnimation(
      parent: _cardAnimation,
      curve: Curves.easeInOut,
    );
    _scaleAnimation = Tween<double>(begin: 0.95, end: 1.0).animate(
      CurvedAnimation(parent: _cardAnimation, curve: Curves.easeOutBack),
    );
    _recordingAnimation = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1600),
    );
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    _controller.dispose();
    _cardAnimation.dispose();
    _recordingAnimation.dispose();
    super.dispose();
  }

  void _onChange() {
    final phase = _controller.phase;
    if (phase != _lastPhase) {
      _lastPhase = phase;
      if (phase == CapturePhase.recording) {
        _recordingAnimation.repeat();
      } else {
        _recordingAnimation.reset();
      }
      if (phase == CapturePhase.done || phase == CapturePhase.error) {
        _cardAnimation.forward(from: 0);
      }
    }
    setState(() {});
  }

  String get _footer => switch (_controller.phase) {
    CapturePhase.error => _controller.errorMessage!,
    CapturePhase.done
        when _controller.result!.status == ResultStatus.processing =>
      'Uploaded. The analysis is taking longer than usual, so check the dashboard later.',
    CapturePhase.done =>
      'Processing complete. The result is on your VibriQ dashboard.',
    _ =>
      'Your phone only records raw vibration. The analysis runs on the VibriQ backend.',
  };

  @override
  Widget build(BuildContext context) {
    return AppBackground(
      child: SingleChildScrollView(
        physics: const BouncingScrollPhysics(),
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
        child: Column(
          children: [
            HeaderBar(
              subtitle: _controller.target.name,
              showSignOut: true,
              onSignOut: _controller.isRecording || _controller.isBusy
                  ? null
                  : widget.onSignOut,
            ),
            const SizedBox(height: 16),
            FadeTransition(
              opacity: _fadeAnimation,
              child: ScaleTransition(
                scale: _scaleAnimation,
                child: _buildCard(context),
              ),
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  Widget _buildCard(BuildContext context) {
    final theme = Theme.of(context);

    return GlassCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          TargetSelector(controller: _controller),
          const SizedBox(height: 12),
          Text(
            'Measurements will be tagged to ${_controller.target.name}',
            style: theme.textTheme.bodySmall?.copyWith(
              color: Colors.white.withValues(alpha: 0.6),
            ),
          ),
          const SizedBox(height: 18),
          QuickStats(controller: _controller),
          const SizedBox(height: 20),
          Align(
            alignment: Alignment.centerLeft,
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 350),
              transitionBuilder: (child, anim) => FadeTransition(
                opacity: anim,
                child: ScaleTransition(scale: anim, child: child),
              ),
              child: StateHeader(
                key: ValueKey(_controller.phase),
                controller: _controller,
              ),
            ),
          ),
          const SizedBox(height: 18),
          CaptureVisualizer(
            controller: _controller,
            animation: _recordingAnimation,
          ),
          const SizedBox(height: 18),
          Center(
            child: CentralStatus(
              controller: _controller,
              animation: _cardAnimation,
            ),
          ),
          const SizedBox(height: 24),
          CaptureButton(controller: _controller),
          if (_controller.isRecording)
            Center(
              child: TextButton(
                onPressed: _controller.cancel,
                child: const Text('Cancel'),
              ),
            ),
          const SizedBox(height: 18),
          Text(
            _footer,
            style: theme.textTheme.bodySmall?.copyWith(
              color: _controller.phase == CapturePhase.error
                  ? Colors.redAccent
                  : Colors.white.withValues(alpha: 0.7),
            ),
          ),
        ],
      ),
    );
  }
}
