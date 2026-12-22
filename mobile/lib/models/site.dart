/// A site that the signed-in user can see.
class Site {
  final String id;
  final String name;
  final String location;

  /// Operators can upload recordings. Viewers can only read.
  final bool canRecord;

  const Site({
    required this.id,
    required this.name,
    required this.location,
    required this.canRecord,
  });

  factory Site.fromJson(Map<String, dynamic> json) => Site(
    id: json['id'] as String,
    name: json['name'] as String,
    location: json['location'] as String,
    canRecord: json['role'] == 'operator',
  );
}
