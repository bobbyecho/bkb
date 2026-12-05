package dev.bkb.network;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.List;

// Name-based access to an image library's PUBLIC API, so BKB never links against the library.
// Only public methods and public fields of public classes are used; nothing calls
// `setAccessible`, so private state of a library stays out of reach by construction.
final class BKBReflect {
  private BKBReflect() { }

  // Loads a class through the class loader of an object of the same app (null when absent).
  static Class<?> classNamed(Object anchor, String name) {
    try {
      return Class.forName(name, false, anchor.getClass().getClassLoader());
    } catch (Throwable missing) {
      return null;
    }
  }

  static boolean has(Object target, String name, int argCount) {
    return target != null && find(target.getClass(), name, argCount, null) != null;
  }

  // Calls a public method by name. Returns null when it is missing, fails or returns null.
  static Object call(Object target, String name, Object... args) {
    try {
      return callOrThrow(target, name, args);
    } catch (RuntimeException failure) {
      return null;
    }
  }

  // Like `call`, but a missing or inaccessible method is an UnsupportedOperationException and an
  // exception thrown by the method itself is rethrown (a RuntimeException as is), so a caller can
  // tell the library's own refusal (Picasso's IllegalStateException) from a missing method.
  static Object callOrThrow(Object target, String name, Object... args) {
    Method method = target == null ? null : find(target.getClass(), name, args.length, args);
    if (method == null) throw new UnsupportedOperationException("No public method " + name);
    try {
      return method.invoke(target, args);
    } catch (InvocationTargetException failure) {
      Throwable cause = failure.getCause();
      if (cause instanceof RuntimeException) throw (RuntimeException) cause;
      throw new UnsupportedOperationException(String.valueOf(cause));
    } catch (IllegalAccessException failure) {
      throw new UnsupportedOperationException(failure.toString());
    }
  }

  // A public instance field (for example the `width` of Fresco's ResizeOptions), or null.
  static Object field(Object target, String name) {
    try {
      java.lang.reflect.Field field = target.getClass().getField(name);
      if (!Modifier.isPublic(field.getDeclaringClass().getModifiers())) return null;
      return field.get(target);
    } catch (Throwable missing) {
      return null;
    }
  }

  // Positive whole numbers only: zero, negatives and non-numbers are "unknown".
  static int positiveInt(Object value) {
    if (!(value instanceof Number)) return 0;
    long number = ((Number) value).longValue();
    return number > 0 && number <= Integer.MAX_VALUE ? (int) number : 0;
  }

  // The value a Proxy returns for a method it ignores.
  static Object defaultValue(Class<?> type) {
    if (!type.isPrimitive() || type == void.class) return null;
    if (type == boolean.class) return Boolean.FALSE;
    if (type == char.class) return Character.valueOf('\0');
    if (type == byte.class) return Byte.valueOf((byte) 0);
    if (type == short.class) return Short.valueOf((short) 0);
    if (type == int.class) return Integer.valueOf(0);
    if (type == long.class) return Long.valueOf(0L);
    if (type == float.class) return Float.valueOf(0f);
    return Double.valueOf(0d);
  }

  // A public method of a public class or interface in the hierarchy of `type`. `args` may be null
  // when only the parameter count matters.
  private static Method find(Class<?> type, String name, int argCount, Object[] args) {
    List<Class<?>> pending = new ArrayList<Class<?>>();
    pending.add(type);
    for (int index = 0; index < pending.size() && index < 64; index++) {
      Class<?> current = pending.get(index);
      Method found = findIn(current, name, argCount, args);
      if (found != null) return found;
      if (current.getSuperclass() != null) pending.add(current.getSuperclass());
      for (Class<?> parent : current.getInterfaces()) pending.add(parent);
    }
    return null;
  }

  private static Method findIn(Class<?> type, String name, int argCount, Object[] args) {
    Method[] methods;
    try {
      methods = type.getMethods();
    } catch (Throwable unresolved) {
      return null;
    }
    for (Method method : methods) {
      if (!method.getName().equals(name) || method.getParameterTypes().length != argCount) continue;
      if (!Modifier.isPublic(method.getDeclaringClass().getModifiers())) continue;
      if (args == null || accepts(method.getParameterTypes(), args)) return method;
    }
    return null;
  }

  private static boolean accepts(Class<?>[] parameters, Object[] args) {
    for (int index = 0; index < parameters.length; index++) {
      Class<?> parameter = parameters[index];
      Object arg = args[index];
      if (arg == null) {
        if (parameter.isPrimitive()) return false;
      } else if (!wrapperOf(parameter).isInstance(arg)) {
        return false;
      }
    }
    return true;
  }

  private static Class<?> wrapperOf(Class<?> type) {
    if (!type.isPrimitive()) return type;
    if (type == int.class) return Integer.class;
    if (type == long.class) return Long.class;
    if (type == boolean.class) return Boolean.class;
    if (type == double.class) return Double.class;
    if (type == float.class) return Float.class;
    if (type == short.class) return Short.class;
    if (type == byte.class) return Byte.class;
    return Character.class;
  }
}
