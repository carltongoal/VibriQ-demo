import 'package:flutter/material.dart';

/// A site that recordings can be assigned to. The id must exist on the backend.
class BridgeTarget {
  final String id;
  final String name;
  final String description;
  final IconData icon;

  const BridgeTarget({
    required this.id,
    required this.name,
    required this.description,
    required this.icon,
  });
}

const bridgeTargets = [
  BridgeTarget(
    id: 'test-bridge',
    name: 'Test Rig',
    description: 'Calibration and demo recordings',
    icon: Icons.science_rounded,
  ),
  BridgeTarget(
    id: 'demo-building',
    name: 'Example Building',
    description: 'No fixed location',
    icon: Icons.apartment_rounded,
  ),
];
