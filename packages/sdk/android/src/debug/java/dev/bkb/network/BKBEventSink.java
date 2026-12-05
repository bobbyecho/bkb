package dev.bkb.network;

import org.json.JSONObject;

// Where the interceptor sends events. The bridge module is the production sink; tests use a fake.
interface BKBEventSink {
  boolean isEnabled();

  void publish(JSONObject event);
}
