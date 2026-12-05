package coil3;

// Stands in for Coil 3, whose EventListener is an abstract class (a Proxy cannot implement it).
// The adapter recognises it by the package name of the builder.
public class ImageLoader {
  public static class Builder {
    public int eventListenerCalls;

    public Builder eventListener(Object listener) {
      eventListenerCalls++;
      return this;
    }
  }
}
