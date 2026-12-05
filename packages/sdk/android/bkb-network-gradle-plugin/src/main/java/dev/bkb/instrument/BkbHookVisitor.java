package dev.bkb.instrument;

import org.objectweb.asm.ClassVisitor;
import org.objectweb.asm.MethodVisitor;
import org.objectweb.asm.Opcodes;

// Puts BKB's calls at the start of the target methods of one class (see BkbTargets).
final class BkbHookVisitor extends ClassVisitor {
  static final String HOOKS = "dev/bkb/network/BKBHooks";

  private final String className;

  BkbHookVisitor(String className, ClassVisitor next) {
    super(Opcodes.ASM9, next);
    this.className = className;
  }

  @Override
  public MethodVisitor visitMethod(
      int access, String name, String descriptor, String signature, String[] exceptions) {
    MethodVisitor method = super.visitMethod(access, name, descriptor, signature, exceptions);
    if (method == null) return null;
    if (BkbTargets.OKHTTP_CLIENT.equals(className)) {
      boolean target = "<init>".equals(name) && BkbTargets.OKHTTP_CONSTRUCTOR.equals(descriptor);
      return target ? BkbEntryHook.okHttpConstructor(method) : method;
    }
    String adapterId = BkbTargets.adapterId(className);
    boolean concrete = (access & (Opcodes.ACC_STATIC | Opcodes.ACC_ABSTRACT | Opcodes.ACC_NATIVE)) == 0;
    if (adapterId != null && concrete && "build".equals(name))
      return BkbEntryHook.adapterBuild(method, adapterId);
    return method;
  }
}
