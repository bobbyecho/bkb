package dev.bkb.network;

// What one image library adapter reports to coverage: never more than was observed.
final class BKBAdapterStatus {
  static final String HOOKED = "hooked";
  static final String DEGRADED = "degraded";
  static final String NOT_HOOKED = "not-hooked";

  final String id;
  final String version;
  final String state;
  final String reason;

  BKBAdapterStatus(String id, String version, String state, String reason) {
    this.id = id;
    this.version = version;
    this.state = state;
    this.reason = reason;
  }
}
