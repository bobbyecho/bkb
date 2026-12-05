package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import org.junit.Test;

public class BKBReflectTest {
  public interface Named {
    String name();
  }

  // Not public: its methods are reachable only through the public interface.
  private static final class Hidden implements Named {
    @Override
    public String name() {
      return "hidden";
    }

    public String onlyHere() {
      return "private class";
    }
  }

  public static class Parent {
    public int twice(int value) {
      return value * 2;
    }

    public String join(String left, Object right) {
      return left + right;
    }

    public Object boom() {
      throw new IllegalStateException("library says no");
    }

    private String secret() {
      return "secret";
    }

    public final int width = 7;
  }

  public static class Child extends Parent { }

  @Test
  public void aPublicMethodOfASuperclassIsFound() {
    assertEquals(Integer.valueOf(6), BKBReflect.call(new Child(), "twice", 3));
    assertTrue(BKBReflect.has(new Child(), "twice", 1));
  }

  @Test
  public void aMethodOfANonPublicClassIsReachedThroughItsPublicInterface() {
    assertEquals("hidden", BKBReflect.call(new Hidden(), "name"));
  }

  @Test
  public void aPublicMethodOfANonPublicClassWithoutAPublicDeclarationIsNotUsed() {
    assertFalse(BKBReflect.has(new Hidden(), "onlyHere", 0));
    assertNull(BKBReflect.call(new Hidden(), "onlyHere"));
  }

  @Test
  public void privateMethodsAreNeverReached() {
    assertFalse(BKBReflect.has(new Parent(), "secret", 0));
    assertNull(BKBReflect.call(new Parent(), "secret"));
  }

  @Test
  public void argumentsAreMatchedByCountAndType() {
    assertEquals("a1", BKBReflect.call(new Parent(), "join", "a", 1));
    assertNull(BKBReflect.call(new Parent(), "join", 1, 1));
    assertNull(BKBReflect.call(new Parent(), "join", "a"));
    assertNull(BKBReflect.call(new Parent(), "twice", (Object) null));
  }

  @Test
  public void callSwallowsFailuresAndCallOrThrowDistinguishesThem() {
    assertNull(BKBReflect.call(new Parent(), "boom"));
    assertNull(BKBReflect.call(null, "boom"));
    try {
      BKBReflect.callOrThrow(new Parent(), "boom");
      fail("the library's own exception should come through");
    } catch (IllegalStateException expected) {
      assertEquals("library says no", expected.getMessage());
    }
    try {
      BKBReflect.callOrThrow(new Parent(), "missing");
      fail("a missing method is its own kind of failure");
    } catch (UnsupportedOperationException expected) {
      assertTrue(expected.getMessage().contains("missing"));
    }
  }

  @Test
  public void publicFieldsAreReadAndNothingElse() {
    assertEquals(7, BKBReflect.field(new Parent(), "width"));
    assertNull(BKBReflect.field(new Parent(), "nothing"));
    assertNull(BKBReflect.field(null, "width"));
  }

  @Test
  public void positiveIntAcceptsOnlyPositiveNumbers() {
    assertEquals(5, BKBReflect.positiveInt(5));
    assertEquals(5, BKBReflect.positiveInt(5L));
    assertEquals(0, BKBReflect.positiveInt(0));
    assertEquals(0, BKBReflect.positiveInt(-1));
    assertEquals(0, BKBReflect.positiveInt(Integer.MIN_VALUE));
    assertEquals(0, BKBReflect.positiveInt(Long.MAX_VALUE));
    assertEquals(0, BKBReflect.positiveInt("5"));
    assertEquals(0, BKBReflect.positiveInt(null));
  }

  @Test
  public void aClassIsLoadedThroughTheAnchorsLoaderOrIsNull() {
    assertEquals(Parent.class, BKBReflect.classNamed(new Child(), Parent.class.getName()));
    assertNull(BKBReflect.classNamed(new Child(), "does.not.Exist"));
    assertNull(BKBReflect.classNamed(new Object(), Parent.class.getName()));
  }

  @Test
  public void everyPrimitiveReturnTypeHasANeutralDefault() {
    assertEquals(Boolean.FALSE, BKBReflect.defaultValue(boolean.class));
    assertEquals(Integer.valueOf(0), BKBReflect.defaultValue(int.class));
    assertEquals(Long.valueOf(0), BKBReflect.defaultValue(long.class));
    assertEquals(Double.valueOf(0), BKBReflect.defaultValue(double.class));
    assertNull(BKBReflect.defaultValue(void.class));
    assertNull(BKBReflect.defaultValue(String.class));
  }
}
