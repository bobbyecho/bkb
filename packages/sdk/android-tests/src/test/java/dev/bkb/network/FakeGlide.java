package dev.bkb.network;

import com.bumptech.glide.request.RequestListener;
import com.bumptech.glide.request.target.SizeReadyCallback;
import com.bumptech.glide.request.target.Target;
import java.util.ArrayList;
import java.util.List;

// Glide look-alikes for the adapter tests (4.9 to 5.0.5 signatures).
public final class FakeGlide {
  private FakeGlide() { }

  public enum DataSource { LOCAL, REMOTE, DATA_DISK_CACHE, RESOURCE_DISK_CACHE, MEMORY_CACHE }

  public static class Builder {
    public final List<RequestListener<Object>> listeners = new ArrayList<RequestListener<Object>>();

    public Builder addGlobalRequestListener(RequestListener<Object> listener) {
      listeners.add(listener);
      return this;
    }
  }

  // Glide 4.8: no addGlobalRequestListener.
  public static class Builder48 { }

  public static class Url {
    private final String url;

    public Url(String url) {
      this.url = url;
    }

    public String toStringUrl() {
      return url;
    }

    @Override
    public String toString() {
      return "cache-key-not-the-url";
    }
  }

  public static class Bitmap {
    private final int width;
    private final int height;

    public Bitmap(int width, int height) {
      this.width = width;
      this.height = height;
    }

    public int getWidth() {
      return width;
    }

    public int getHeight() {
      return height;
    }

    public int getAllocationByteCount() {
      return width * height * 4;
    }
  }

  public static class BitmapDrawable {
    private final Bitmap bitmap;

    public BitmapDrawable(Bitmap bitmap) {
      this.bitmap = bitmap;
    }

    public Bitmap getBitmap() {
      return bitmap;
    }
  }

  // A target that answers `getSize` at once, like a laid-out view; -1 means it never answers.
  public static class FixedTarget implements Target<Object> {
    private final int width;
    private final int height;

    public FixedTarget(int width, int height) {
      this.width = width;
      this.height = height;
    }

    @Override
    public void getSize(SizeReadyCallback callback) {
      if (width != -1) callback.onSizeReady(width, height);
    }
  }
}
