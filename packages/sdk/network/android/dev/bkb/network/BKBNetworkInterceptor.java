package dev.bkb.network;

import java.io.IOException;
import java.util.UUID;
import okhttp3.Interceptor;
import okhttp3.Request;
import okhttp3.Response;
import org.json.JSONObject;

public final class BKBNetworkInterceptor implements Interceptor {
  @Override
  public Response intercept(Chain chain) throws IOException {
    if (!BKBNetworkModule.isEnabled()) return chain.proceed(chain.request());
    String id = UUID.randomUUID().toString();
    long started = System.nanoTime();
    Request request = chain.request();
    JSONObject start = event(id, request, "start");
    BKBNetworkModule.publish(start);
    try {
      Response response = chain.proceed(request);
      JSONObject end = event(id, request, "end");
      put(end, "outcome", "response");
      put(end, "status", response.code());
      put(end, "durationMs", (System.nanoTime() - started) / 1000000.0);
      put(end, "responseUrl", safeUrl(response.request()));
      put(end, "redirected", !response.request().url().equals(request.url()));
      BKBNetworkModule.publish(end);
      return response;
    } catch (IOException error) {
      JSONObject end = event(id, request, "end");
      put(end, "outcome", chain.call().isCanceled() ? "abort" : "error");
      put(end, "durationMs", (System.nanoTime() - started) / 1000000.0);
      BKBNetworkModule.publish(end);
      throw error;
    }
  }
  private static JSONObject event(String id, Request request, String phase) {
    JSONObject value = new JSONObject();
    put(value, "requestId", id);
    put(value, "timestamp", System.currentTimeMillis());
    put(value, "method", request.method());
    put(value, "url", safeUrl(request));
    put(value, "phase", phase);
    return value;
  }
  private static String safeUrl(Request request) {
    String url = request.url().newBuilder()
        .username("").password("").query(null).fragment(null).build().toString();
    return url.substring(0, Math.min(url.length(), 2048));
  }
  private static void put(JSONObject object, String key, Object value) {
    try {
      object.put(key, value);
    } catch (Exception ignored) { }
  }
}
