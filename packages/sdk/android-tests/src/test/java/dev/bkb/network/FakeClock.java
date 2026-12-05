package dev.bkb.network;

// A clock the tests move by hand.
final class FakeClock implements BKBLoadReporter.Clock {
  long now;

  FakeClock(long now) {
    this.now = now;
  }

  @Override
  public long nowMs() {
    return now;
  }
}
