package coil;

// Fake with the method names and arities of Coil 2.x's EventListener (an interface). The real one
// also has the fetch, decode, map and transform events, which the adapter ignores.
public interface EventListener {
  void onStart(Object request);

  void resolveSizeStart(Object request);

  void resolveSizeEnd(Object request, Object size);

  void fetchStart(Object request, Object fetcher, Object options);

  void onCancel(Object request);

  void onError(Object request, Object result);

  void onSuccess(Object request, Object result);
}
