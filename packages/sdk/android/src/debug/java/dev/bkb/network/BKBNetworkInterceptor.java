package dev.bkb.network;

import java.io.IOException;
import okhttp3.Interceptor;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

// Application interceptor: the outermost one, so it sees the final response and the redirect
// chain of every request on the client. It reports a start event and one end event per request
// and hands the response body back untouched except for a forwarding wrapper (BKBBodyTap).
public final class BKBNetworkInterceptor implements Interceptor {
  private final BKBEventSink sink;

  BKBNetworkInterceptor(BKBEventSink sink) {
    this.sink = sink;
  }

  // Adds the interceptor to a builder once, however many times and from however many places
  // (the shared-client factory, the build-time hook) this is called.
  static void addTo(OkHttpClient.Builder builder, BKBEventSink sink) {
    for (Interceptor existing : builder.interceptors()) {
      if (existing instanceof BKBNetworkInterceptor) return;
    }
    builder.addInterceptor(new BKBNetworkInterceptor(sink));
  }

  @Override
  public Response intercept(Chain chain) throws IOException {
    Request request = chain.request();
    // React Native's networking module tags its requests with an Integer id; those are
    // reported by the JavaScript hook with their bodies, so they are skipped here.
    if (!sink.isEnabled() || request.tag() instanceof Integer) return chain.proceed(request);
    BKBNetworkExchange exchange = new BKBNetworkExchange(sink, request);
    exchange.begin();
    Response response;
    try {
      response = chain.proceed(request);
    } catch (IOException error) {
      exchange.failed(chain.call().isCanceled(), error);
      throw error;
    } catch (RuntimeException error) {
      exchange.failed(chain.call().isCanceled(), error);
      throw error;
    }
    return exchange.attach(response);
  }
}
