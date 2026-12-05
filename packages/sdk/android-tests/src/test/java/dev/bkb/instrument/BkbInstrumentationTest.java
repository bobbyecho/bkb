package dev.bkb.instrument;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import okhttp3.OkHttpClient;
import org.junit.Test;
import org.objectweb.asm.Opcodes;

public class BkbInstrumentationTest {
  private static final String OKHTTP_CTOR = BkbTargets.OKHTTP_CONSTRUCTOR;
  private static final String HOOK_CALL =
      "CALL dev/bkb/network/BKBHooks.okHttpClientBuilder(Ljava/lang/Object;)V";

  private static Object newClient(ClassLoader loader) throws Exception {
    return loader.loadClass("okhttp3.OkHttpClient").getConstructor().newInstance();
  }

  private static ClassLoader transformedOkHttp() throws Exception {
    Map<String, byte[]> replaced = new HashMap<String, byte[]>();
    replaced.put("okhttp3.OkHttpClient",
        TransformedClasses.transform(TransformedClasses.bytesOf(OkHttpClient.class)));
    return new TransformedClasses.ChildFirstLoader(
        new String[] {"okhttp3.", "okio.", "dev.bkb.network."}, replaced);
  }

  private static int bkbInterceptors(Object client) throws Exception {
    Method interceptors = client.getClass().getMethod("interceptors");
    int count = 0;
    for (Object interceptor : (List<?>) interceptors.invoke(client)) {
      if (interceptor.getClass().getName().equals("dev.bkb.network.BKBNetworkInterceptor")) count++;
    }
    return count;
  }

  @Test
  public void theOkHttpConstructorStartsWithOneHookCall() throws Exception {
    byte[] original = TransformedClasses.bytesOf(OkHttpClient.class);
    List<String> before = InstructionTrace.ofMethod(original, "<init>", OKHTTP_CTOR);
    List<String> after = InstructionTrace.ofMethod(TransformedClasses.transform(original), "<init>", OKHTTP_CTOR);
    assertEquals("CODE", after.get(0));
    assertEquals("VAR " + Opcodes.ALOAD + " 1", after.get(1));
    assertEquals(HOOK_CALL, after.get(2));
    assertEquals(before.subList(1, before.size()), after.subList(3, after.size()));
    assertEquals(1, Collections.frequency(after, HOOK_CALL));
  }

  @Test
  public void everyClientGetsTheInterceptorOnceWhetherBuiltWithOrWithoutBuild() throws Exception {
    ClassLoader loader = transformedOkHttp();
    // `new OkHttpClient()` never calls Builder.build(): Coil 2's default client is built this way.
    assertEquals(1, bkbInterceptors(newClient(loader)));
    Object builder = loader.loadClass("okhttp3.OkHttpClient$Builder").getConstructor().newInstance();
    Object built = builder.getClass().getMethod("build").invoke(builder);
    assertEquals(1, bkbInterceptors(built));
    Object copy = built.getClass().getMethod("newBuilder").invoke(built);
    assertEquals(1, bkbInterceptors(copy.getClass().getMethod("build").invoke(copy)));
  }

  @Test
  public void aClientFromTheUntransformedClassHasNoInterceptor() throws Exception {
    assertEquals(0, new OkHttpClient().interceptors().size());
  }

  @Test
  public void theOtherOkHttpConstructorsAreUntouched() throws Exception {
    byte[] original = TransformedClasses.bytesOf(OkHttpClient.class);
    byte[] changed = TransformedClasses.transform(original);
    assertEquals(
        InstructionTrace.ofMethod(original, "<init>", "()V"),
        InstructionTrace.ofMethod(changed, "<init>", "()V"));
  }

  @Test
  public void everyImageBuilderGetsItsIdAndItself() {
    String[][] builders = {
      {"com/facebook/imagepipeline/core/ImagePipelineConfig$Builder", "fresco"},
      {"com/bumptech/glide/GlideBuilder", "glide"},
      {"coil/ImageLoader$Builder", "coil"},
      {"coil3/ImageLoader$Builder", "coil"},
      {"com/squareup/picasso/Picasso$Builder", "picasso"},
    };
    for (String[] builder : builders) {
      byte[] changed = TransformedClasses.transform(
          TransformedClasses.fakeBuilder(builder[0], "build", false));
      List<String> trace = InstructionTrace.ofMethod(
          changed, "build", "(Ljava/lang/Object;)Ljava/lang/Object;");
      assertEquals(Arrays.asList("CODE", "LDC " + builder[1], "VAR " + Opcodes.ALOAD + " 0",
          "CALL dev/bkb/network/BKBHooks.adapterBuilder(Ljava/lang/String;Ljava/lang/Object;)V"),
          trace.subList(0, 4));
      assertEquals("VAR " + Opcodes.ALOAD + " 1", trace.get(4));
    }
  }

  @Test
  public void onlyTheBuildMethodOfTheBuilderIsHooked() {
    String glide = "com/bumptech/glide/GlideBuilder";
    byte[] staticBuild = TransformedClasses.transform(TransformedClasses.fakeBuilder(glide, "build", true));
    assertFalse(InstructionTrace.ofMethod(staticBuild, "build", "(Ljava/lang/Object;)Ljava/lang/Object;")
        .contains("LDC glide"));
    byte[] other = TransformedClasses.transform(TransformedClasses.fakeBuilder(glide, "create", false));
    assertEquals(
        InstructionTrace.ofMethod(TransformedClasses.fakeBuilder(glide, "create", false), "create",
            "(Ljava/lang/Object;)Ljava/lang/Object;"),
        InstructionTrace.ofMethod(other, "create", "(Ljava/lang/Object;)Ljava/lang/Object;"));
  }

  @Test
  public void aMethodVisitorThatNeverGetsVisitCodeStillGetsTheCallBeforeItsFirstInstruction() {
    InstructionTrace downstream = new InstructionTrace();
    BkbEntryHook hook = BkbEntryHook.adapterBuild(downstream, "fresco");
    hook.visitLabel(new org.objectweb.asm.Label());
    hook.visitVarInsn(Opcodes.ALOAD, 0);
    hook.visitInsn(Opcodes.RETURN);
    assertEquals("LDC fresco", downstream.lines.get(0));
    assertEquals(1, Collections.frequency(downstream.lines, "LDC fresco"));
    assertEquals("LABEL", downstream.lines.get(3));
  }

  @Test
  public void onlyTheNamedClassesAreWorthTransforming() {
    assertTrue(BkbTargets.isTarget("okhttp3.OkHttpClient"));
    assertTrue(BkbTargets.isTarget("coil3.ImageLoader$Builder"));
    assertFalse(BkbTargets.isTarget("okhttp3.OkHttpClient$Builder"));
    assertFalse(BkbTargets.isTarget("com.example.MyApplication"));
    assertEquals("picasso", BkbTargets.adapterId("com.squareup.picasso.Picasso$Builder"));
  }
}
