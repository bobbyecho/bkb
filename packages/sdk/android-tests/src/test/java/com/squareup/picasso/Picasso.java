package com.squareup.picasso;

// Fake with the real name and shape of Picasso 2.8's Listener and of its builder, including the
// IllegalStateException a second `listener` call throws.
public class Picasso {
  public interface Listener {
    void onImageLoadFailed(Picasso picasso, Object uri, Exception exception);
  }

  public static class Builder {
    private Listener listener;

    public Builder listener(Listener listener) {
      if (listener == null) throw new IllegalArgumentException("Listener must not be null.");
      if (this.listener != null) throw new IllegalStateException("Listener already set.");
      this.listener = listener;
      return this;
    }

    public Listener currentListener() {
      return listener;
    }
  }
}
