package dev.bkb.instrument;

import com.android.build.api.instrumentation.AsmClassVisitorFactory;
import com.android.build.api.instrumentation.ClassContext;
import com.android.build.api.instrumentation.ClassData;
import com.android.build.api.instrumentation.InstrumentationParameters;
import org.gradle.api.provider.Property;
import org.gradle.api.tasks.Input;
import org.objectweb.asm.ClassVisitor;
import org.objectweb.asm.MethodVisitor;
import org.objectweb.asm.Opcodes;

// THROWAWAY SPIKE (BKB-224). Inserts `BKBHooks.beforeBuild(builder)` at the start of the
// `build` methods of the Fresco, Glide, Coil and Picasso builders and at the start of the
// constructor `OkHttpClient(OkHttpClient.Builder)`. The constructor is the better OkHttp point:
// `Builder.build()` calls it, and so does `new OkHttpClient()`, which Coil 2 uses for its default
// client and which never goes through `build()`.
public abstract class BkbInstrumentationFactory
    implements AsmClassVisitorFactory<BkbInstrumentationFactory.Params> {
  // Gradle keys its cached transform output on these parameters. A change of the transform
  // jar alone does not change that key, so the registration passes the jar's version here.
  public interface Params extends InstrumentationParameters {
    @Input
    Property<String> getVersion();
  }

  static final String HOOKS = "dev/bkb/network/BKBHooks";
  private static final String[] TARGETS = {
    "okhttp3.OkHttpClient",
    "com.facebook.imagepipeline.core.ImagePipelineConfig$Builder",
    "com.bumptech.glide.GlideBuilder",
    "coil.ImageLoader$Builder",
    "coil3.ImageLoader$Builder",
    "com.squareup.picasso.Picasso$Builder",
    "com.squareup.picasso3.Picasso$Builder",
  };

  private static final String OKHTTP_CLIENT = "okhttp3.OkHttpClient";
  private static final String OKHTTP_CONSTRUCTOR = "(Lokhttp3/OkHttpClient$Builder;)V";

  @Override
  public ClassVisitor createClassVisitor(ClassContext context, ClassVisitor next) {
    final boolean okhttp = OKHTTP_CLIENT.equals(context.getCurrentClassData().getClassName());
    return new ClassVisitor(Opcodes.ASM9, next) {
      @Override
      public MethodVisitor visitMethod(
          int access, String name, String descriptor, String signature, String[] exceptions) {
        MethodVisitor method = super.visitMethod(access, name, descriptor, signature, exceptions);
        if (okhttp) {
          boolean target = name.equals("<init>") && descriptor.equals(OKHTTP_CONSTRUCTOR);
          return target ? new EntryHook(method, 1) : method;
        }
        boolean target = name.equals("build") && (access & Opcodes.ACC_STATIC) == 0;
        return target ? new EntryHook(method, 0) : method;
      }
    };
  }

  @Override
  public boolean isInstrumentable(ClassData classData) {
    String name = classData.getClassName();
    for (String target : TARGETS) if (target.equals(name)) return true;
    return false;
  }

  // Inserts the hook call once, before the first instruction of the method. Another transform
  // (expo-dev-launcher's) rewrites the same `build` method and never forwards `visitCode`, so
  // waiting for `visitCode` alone would lose the call. The call is emitted when `visitCode`
  // arrives (this visitor is upstream) or before the first instruction otherwise.
  private static final class EntryHook extends MethodVisitor {
    private final int builderSlot;
    private boolean inserted;

    // `builderSlot` is the local variable that holds the builder: 0 in a builder's own `build`,
    // 1 in the OkHttpClient constructor (slot 0 is the object under construction).
    EntryHook(MethodVisitor next, int builderSlot) {
      super(Opcodes.ASM9, next);
      this.builderSlot = builderSlot;
    }

    private void insertOnce() {
      if (inserted) return;
      inserted = true;
      super.visitVarInsn(Opcodes.ALOAD, builderSlot);
      super.visitMethodInsn(
          Opcodes.INVOKESTATIC, HOOKS, "beforeBuild", "(Ljava/lang/Object;)V", false);
    }

    @Override
    public void visitCode() {
      insertOnce();
      super.visitCode();
    }

    @Override
    public void visitInsn(int opcode) {
      insertOnce();
      super.visitInsn(opcode);
    }

    @Override
    public void visitIntInsn(int opcode, int operand) {
      insertOnce();
      super.visitIntInsn(opcode, operand);
    }

    @Override
    public void visitVarInsn(int opcode, int varIndex) {
      insertOnce();
      super.visitVarInsn(opcode, varIndex);
    }

    @Override
    public void visitTypeInsn(int opcode, String type) {
      insertOnce();
      super.visitTypeInsn(opcode, type);
    }

    @Override
    public void visitFieldInsn(int opcode, String owner, String name, String descriptor) {
      insertOnce();
      super.visitFieldInsn(opcode, owner, name, descriptor);
    }

    @Override
    public void visitMethodInsn(
        int opcode, String owner, String name, String descriptor, boolean isInterface) {
      insertOnce();
      super.visitMethodInsn(opcode, owner, name, descriptor, isInterface);
    }

    @Override
    public void visitJumpInsn(int opcode, org.objectweb.asm.Label label) {
      insertOnce();
      super.visitJumpInsn(opcode, label);
    }

    @Override
    public void visitMaxs(int maxStack, int maxLocals) {
      super.visitMaxs(Math.max(maxStack, 1), maxLocals);
    }
  }
}
