enum ResultStatus { processing, complete, rejected, failed }

/// The backend's account of an upload.
class ProcessingResult {
  final String id;
  final ResultStatus status;

  /// Why a recording was rejected or could not be processed.
  final String? detail;
  final double? peakFreqHz;

  const ProcessingResult({
    required this.id,
    required this.status,
    this.detail,
    this.peakFreqHz,
  });

  factory ProcessingResult.fromJson(Map<String, dynamic> json) {
    return ProcessingResult(
      id: json['id'] as String,
      status: ResultStatus.values.byName(json['status'] as String),
      detail: json['detail'] as String?,
      peakFreqHz: (json['peakFreqHz'] as num?)?.toDouble(),
    );
  }
}
