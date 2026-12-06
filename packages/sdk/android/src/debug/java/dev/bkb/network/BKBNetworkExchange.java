package dev.bkb.network;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

// One observed request: publishes its start event, then exactly one end event. The end event
// comes with the response headers when the body is not tapped, otherwise when the body settles.
// Created and driven by BKBNetworkInterceptor; the body tap calls `onSettled` on whichever thread
// finishes reading or closes the body.
final class BKBNetworkExchange implements BKBBodyTap.Listener {
  static final int MAX_URL_LENGTH = 2048;
  private static final int MAX_REDIRECTS = 20;

  private final BKBEventSink sink;
  private final Request request;
  private final String id = UUID.randomUUID().toString();
  private final long startedNanos = System.nanoTime();
  private final Object lock = new Object();
  private boolean ended;
  private Response response;
  private double ttfbMs;
  private String mime;

  BKBNetworkExchange(BKBEventSink sink, Request request) {
    this.sink = sink;
    this.request = request;
  }

  void begin() {
    sink.publish(event("start"));
  }

  // Called with the final response. Returns the response the app should read.
  Response attach(Response received) {
    response = received;
    ttfbMs = elapsedMs();
    mime = BKBImageDetails.mimeOf(received.header("Content-Type"));
    if (!shouldTap(received)) {
      endAtHeaders();
      return received;
    }
    try {
      boolean image = BKBImageDetails.isImageType(mime);
      ResponseBody tapped = BKBBodyTap.wrap(
          received.body(), image ? BKBBodyTap.IMAGE_CAPTURE_BYTES : 0, this);
      return received.newBuilder().body(tapped).build();
    } catch (RuntimeException failure) {
      endAtHeaders();
      return received;
    }
  }

  // The exception's message says why the request failed (for example "Unable to resolve host"),
  // cut to the 512 characters the JavaScript side keeps.
  void failed(boolean canceled, Throwable error) {
    JSONObject end = endEvent();
    if (end == null) return;
    put(end, "outcome", canceled ? "abort" : "error");
    put(end, "error", failureMessage(error));
    put(end, "durationMs", elapsedMs());
    put(end, "boundary", "headers");
    sink.publish(end);
  }

  @Override
  public void onSettled(BKBBodyTap.Settlement settlement) {
    JSONObject end = endEvent();
    if (end == null) return;
    putResponseFacts(end);
    put(end, "outcome", outcomeOf(settlement.reason, response));
    put(end, "durationMs", elapsedMs());
    put(end, "boundary", "load");
    put(end, "bytes", settlement.bytes);
    BKBImageProbe.Facts facts = settlement.head == null
        ? null : BKBImageProbe.probe(settlement.head, settlement.headLength);
    if (BKBImageDetails.isImageType(mime) || facts != null) {
      put(end, "hint", "image");
      put(end, "image", BKBImageDetails.toJson(mime, facts));
    }
    sink.publish(end);
  }

  // No body to read, a stream that never ends or a body that is already empty.
  static boolean shouldTap(Response received) {
    ResponseBody body = received.body();
    if (body == null || received.code() == 101 || "HEAD".equals(received.request().method())) return false;
    if (body.contentLength() == 0) return false;
    String type = received.header("Content-Type");
    return type == null || !type.toLowerCase(java.util.Locale.ROOT).startsWith("text/event-stream");
  }

  private void endAtHeaders() {
    JSONObject end = endEvent();
    if (end == null) return;
    putResponseFacts(end);
    put(end, "outcome", "response");
    put(end, "durationMs", ttfbMs);
    put(end, "boundary", "headers");
    if (BKBImageDetails.isImageType(mime)) {
      put(end, "hint", "image");
      put(end, "image", BKBImageDetails.toJson(mime, null));
    }
    sink.publish(end);
  }

  // Returns the base of the end event, or null when an end event was already published.
  private JSONObject endEvent() {
    synchronized (lock) {
      if (ended) return null;
      ended = true;
    }
    return event("end");
  }

  private JSONObject event(String phase) {
    JSONObject value = new JSONObject();
    put(value, "phase", phase);
    put(value, "requestId", id);
    put(value, "timestamp", System.currentTimeMillis());
    put(value, "method", request.method());
    put(value, "url", BKBHeaders.cap(request.url().toString(), MAX_URL_LENGTH));
    put(value, "requestHeaders", BKBHeaders.toJson(request.headers()));
    if (BKBImageDetails.isImageType(request.header("Accept"))) put(value, "hint", "image");
    return value;
  }

  private void putResponseFacts(JSONObject end) {
    if (response == null) return;
    put(end, "status", response.code());
    put(end, "ttfbMs", ttfbMs);
    put(end, "protocol", response.protocol().toString());
    put(end, "httpCache", cacheStatus(response));
    put(end, "responseUrl", BKBHeaders.cap(response.request().url().toString(), MAX_URL_LENGTH));
    List<JSONObject> hops = redirects(response);
    put(end, "redirected", !hops.isEmpty());
    if (!hops.isEmpty()) put(end, "redirects", new JSONArray(hops));
    put(end, "responseHeaders", BKBHeaders.toJson(response.headers()));
  }

  // A library that closes an error response without reading it (Coil and Picasso do for a 404)
  // still got an answer: the status is the fact to show, so only a 2xx or 3xx body closed early
  // is an abort.
  private static String outcomeOf(BKBBodyTap.Reason reason, Response answered) {
    if (reason == BKBBodyTap.Reason.COMPLETE) return "response";
    if (reason == BKBBodyTap.Reason.CLOSED_EARLY && answered != null && answered.code() >= 400) {
      return "response";
    }
    return reason == BKBBodyTap.Reason.FAILED ? "error" : "abort";
  }

  // OkHttp sets networkResponse on every network answer and cacheResponse on a cache hit or a
  // validated one (304). Both set means the cache entry was revalidated.
  static String cacheStatus(Response response) {
    boolean network = response.networkResponse() != null;
    boolean cache = response.cacheResponse() != null;
    if (network && cache) return "conditional";
    if (cache) return "cache";
    return network ? "network" : null;
  }

  // The earlier answers of a redirect chain, first hop first.
  static List<JSONObject> redirects(Response response) {
    List<JSONObject> hops = new ArrayList<JSONObject>();
    Response prior = response.priorResponse();
    while (prior != null && hops.size() < MAX_REDIRECTS) {
      JSONObject hop = new JSONObject();
      put(hop, "url", BKBHeaders.cap(prior.request().url().toString(), MAX_URL_LENGTH));
      put(hop, "status", prior.code());
      hops.add(hop);
      prior = prior.priorResponse();
    }
    Collections.reverse(hops);
    return hops;
  }

  private double elapsedMs() {
    return (System.nanoTime() - startedNanos) / 1000000.0;
  }

  static String failureMessage(Throwable error) {
    String message = error == null ? null : error.getMessage();
    if (message == null || message.trim().isEmpty())
      return error == null ? null : error.getClass().getSimpleName();
    String trimmed = message.trim();
    return trimmed.length() > 512 ? trimmed.substring(0, 512) : trimmed;
  }

  static void put(JSONObject object, String key, Object value) {
    if (value == null) return;
    try {
      object.put(key, value);
    } catch (JSONException ignored) {
      // A value JSON cannot hold (NaN, infinity) is left out.
    }
  }
}
