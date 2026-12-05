package dev.bkb.network;

import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;

// Base of the listeners BKB hands to an image library as a `java.lang.reflect.Proxy` over the
// library's own interface. Every call arrives in `onCall` by method name; whatever it throws is
// swallowed, and every method gets the neutral return value (false, 0 or null), so a listener can
// never consume an event, change a result or break the library's callback thread.
abstract class BKBListener implements InvocationHandler {
  private static final Object[] NO_ARGS = new Object[0];

  abstract void onCall(String name, Object[] args);

  static Object proxyOf(Class<?> listenerInterface, BKBListener handler) {
    return Proxy.newProxyInstance(
        listenerInterface.getClassLoader(), new Class<?>[] {listenerInterface}, handler);
  }

  @Override
  public final Object invoke(Object proxy, Method method, Object[] args) {
    if (method.getDeclaringClass() == Object.class) return objectMethod(proxy, method, args);
    try {
      onCall(method.getName(), args == null ? NO_ARGS : args);
    } catch (Throwable ignored) {
      // A failing callback must not reach the library.
    }
    return BKBReflect.defaultValue(method.getReturnType());
  }

  private static Object objectMethod(Object proxy, Method method, Object[] args) {
    String name = method.getName();
    if (name.equals("equals")) return Boolean.valueOf(proxy == args[0]);
    if (name.equals("hashCode")) return Integer.valueOf(System.identityHashCode(proxy));
    return "BKB image listener";
  }
}
