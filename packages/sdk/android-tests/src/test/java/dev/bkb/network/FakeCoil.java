package dev.bkb.network;

// Coil 2 look-alikes for the adapter tests: the builder, request, size, dimension and results.
public final class FakeCoil {
  private FakeCoil() { }

  public enum DataSource { MEMORY_CACHE, MEMORY, DISK, NETWORK }

  public static class Builder {
    public coil.EventListener listener;
    public int calls;

    public Builder eventListener(coil.EventListener value) {
      calls++;
      listener = value;
      return this;
    }
  }

  public static class Request {
    private final Object data;

    public Request(Object data) {
      this.data = data;
    }

    public Object getData() {
      return data;
    }
  }

  public static class Pixels {
    private final int px;

    public Pixels(int px) {
      this.px = px;
    }

    public int getPx() {
      return px;
    }
  }

  // Coil's Dimension.Undefined has no pixel count.
  public static class Undefined { }

  public static class Size {
    private final Object width;
    private final Object height;

    public Size(Object width, Object height) {
      this.width = width;
      this.height = height;
    }

    public Object getWidth() {
      return width;
    }

    public Object getHeight() {
      return height;
    }
  }

  public static class Success {
    private final DataSource source;
    private final Object drawable;

    public Success(DataSource source, Object drawable) {
      this.source = source;
      this.drawable = drawable;
    }

    public DataSource getDataSource() {
      return source;
    }

    public Object getDrawable() {
      return drawable;
    }
  }

  public static class Failure {
    private final Throwable throwable;

    public Failure(Throwable throwable) {
      this.throwable = throwable;
    }

    public Throwable getThrowable() {
      return throwable;
    }
  }
}
