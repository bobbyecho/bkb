package dev.bkb.network;

import com.facebook.imagepipeline.listener.RequestListener2;
import java.net.URI;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

// Fresco look-alikes for the adapter tests. Names and signatures follow Fresco 2.5.0 (builder
// without a getter) and 3.7.0 (builder with `getRequestListener2s`).
public final class FakeFresco {
  private FakeFresco() { }

  public interface ProducerContext {
    String getId();

    Object getImageRequest();

    Object getExtra(String key);
  }

  public static final class ResizeOptions {
    public final int width;
    public final int height;

    public ResizeOptions(int width, int height) {
      this.width = width;
      this.height = height;
    }
  }

  public static final class ImageRequest {
    private final URI uri;
    private final ResizeOptions resize;

    ImageRequest(String uri, ResizeOptions resize) {
      this.uri = URI.create(uri);
      this.resize = resize;
    }

    public Object getSourceUri() {
      return uri;
    }

    public Object getResizeOptions() {
      return resize;
    }
  }

  // A private class on purpose: the adapter must reach it through the public interface.
  static final class Context implements ProducerContext {
    private final String id;
    private final ImageRequest request;
    final Map<String, Object> extras = new HashMap<String, Object>();

    Context(String id, String uri, ResizeOptions resize) {
      this.id = id;
      this.request = new ImageRequest(uri, resize);
    }

    @Override
    public String getId() {
      return id;
    }

    @Override
    public Object getImageRequest() {
      return request;
    }

    @Override
    public Object getExtra(String key) {
      return extras.get(key);
    }
  }

  // Fresco 2.5.0: `setRequestListener2s` only.
  public static class Builder25 {
    Set<RequestListener2> listeners = new HashSet<RequestListener2>();
    public int setCalls;

    public Builder25 setRequestListener2s(Set<RequestListener2> set) {
      setCalls++;
      listeners = set;
      return this;
    }
  }

  // Fresco 3.7.0: also `getRequestListener2s`.
  public static class Builder37 extends Builder25 {
    public Set<RequestListener2> getRequestListener2s() {
      return Collections.unmodifiableSet(listeners);
    }
  }

  // Fresco 2.0.0: only the RequestListener set, which cannot be read back.
  public static class Builder20 {
    public Builder20 setRequestListeners(Set<Object> set) {
      return this;
    }
  }

  static RequestListener2 lastListener(Builder25 builder) {
    RequestListener2 last = null;
    for (RequestListener2 listener : builder.listeners) last = listener;
    return last;
  }
}
