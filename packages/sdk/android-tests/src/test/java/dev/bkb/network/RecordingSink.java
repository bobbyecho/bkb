package dev.bkb.network;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

// Collects the events an interceptor publishes.
final class RecordingSink implements BKBEventSink {
  private final List<JSONObject> events = new ArrayList<JSONObject>();
  private final boolean enabled;

  RecordingSink() {
    this(true);
  }

  RecordingSink(boolean enabled) {
    this.enabled = enabled;
  }

  @Override
  public boolean isEnabled() {
    return enabled;
  }

  @Override
  public synchronized void publish(JSONObject event) {
    events.add(event);
  }

  synchronized List<JSONObject> all() {
    return new ArrayList<JSONObject>(events);
  }

  JSONObject phase(String phase) {
    List<JSONObject> matching = phases(phase);
    if (matching.size() != 1) throw new AssertionError(matching.size() + " " + phase + " events");
    return matching.get(0);
  }

  synchronized List<JSONObject> phases(String phase) {
    List<JSONObject> matching = new ArrayList<JSONObject>();
    for (JSONObject event : events) if (phase.equals(event.optString("phase"))) matching.add(event);
    return matching;
  }
}
