import 'package:http/http.dart' as http;

import '../models/processing_result.dart';
import '../models/recording.dart';
import 'api_client.dart';

/// Uploads recordings and follows them until the backend reports an outcome.
class UploadService {
  static const _uploadTimeout = Duration(seconds: 60);
  static const _pollInterval = Duration(seconds: 1);
  static const _maxPolls = 60;

  final ApiClient _api;

  const UploadService(this._api);

  /// Uploads [recording] and returns the backend's acknowledgement.
  Future<ProcessingResult> upload(Recording recording, String siteId) {
    final payload = recording.encode();
    return _api.send(
      '/api/sites/${Uri.encodeComponent(siteId)}/recordings',
      (url) => http.MultipartRequest('POST', url)
        ..fields['recording_id'] = recording.id
        ..fields['recorded_at'] = recording.recordedAt.toIso8601String()
        ..files.add(
          http.MultipartFile.fromBytes(
            'file',
            payload,
            filename: 'recording.jsonl.gz',
          ),
        ),
      _parse,
      timeout: _uploadTimeout,
    );
  }

  /// Polls until processing ends. The result is still `processing` if it does not end
  /// within about a minute.
  Future<ProcessingResult> waitForOutcome(ProcessingResult accepted) async {
    var result = accepted;
    for (
      var poll = 0;
      result.status == ResultStatus.processing && poll < _maxPolls;
      poll++
    ) {
      await Future<void>.delayed(_pollInterval);
      result = await _api.send(
        '/api/results/${accepted.id}',
        (url) => http.Request('GET', url),
        _parse,
      );
    }
    return result;
  }

  static ProcessingResult _parse(Object? json) =>
      ProcessingResult.fromJson(json! as Map<String, dynamic>);
}
