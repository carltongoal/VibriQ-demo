import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

/// One accelerometer reading in m/s², including gravity.
class Sample {
  /// Seconds since the first reading.
  final double t;
  final double ax;
  final double ay;
  final double az;

  const Sample(this.t, this.ax, this.ay, this.az);

  Map<String, double> toJson() => {'t': t, 'ax': ax, 'ay': ay, 'az': az};
}

class Recording {
  /// Sent with every upload attempt so that the backend can recognise a repeat.
  final String id;
  final List<Sample> samples;

  final DateTime recordedAt;

  Recording(this.samples, {DateTime? startedAt})
    : recordedAt = (startedAt ?? DateTime.now()).toUtc(),
      id = _randomId();

  /// Achieved sampling rate in Hz, or null when there are too few samples to tell.
  double? get sampleRateHz {
    if (samples.length < 2 || samples.last.t <= 0) return null;
    return (samples.length - 1) / samples.last.t;
  }

  /// Gzipped JSON lines, the format that the backend's recordings endpoint expects.
  Uint8List encode() {
    final lines = samples.map(jsonEncode).join('\n');
    return Uint8List.fromList(gzip.encode(utf8.encode(lines)));
  }

  static String _randomId() {
    final random = Random.secure();
    return [
      for (var i = 0; i < 16; i++)
        random.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ].join();
  }
}
