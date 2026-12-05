package dev.bkb.instrument;

import org.objectweb.asm.Label;
import org.objectweb.asm.MethodVisitor;
import org.objectweb.asm.Opcodes;

// Emits the hook call once, before the first instruction of a method.
//
// Another transform (expo-dev-launcher's) rewrites OkHttp's builder and emits a whole method
// body in its own `visitCode` without forwarding the original, so waiting for `visitCode` alone
// would lose the call when this visitor sits downstream of it. The call is therefore emitted
// before the first of: `visitCode`, a label or any instruction.
final class BkbEntryHook extends MethodVisitor {
  private final String adapterId;
  private final int builderSlot;
  private boolean emitted;

  private BkbEntryHook(MethodVisitor next, String adapterId, int builderSlot) {
    super(Opcodes.ASM9, next);
    this.adapterId = adapterId;
    this.builderSlot = builderSlot;
  }

  // Slot 0 is the object under construction, slot 1 the builder.
  static BkbEntryHook okHttpConstructor(MethodVisitor next) {
    return new BkbEntryHook(next, null, 1);
  }

  // Slot 0 is the builder itself.
  static BkbEntryHook adapterBuild(MethodVisitor next, String adapterId) {
    return new BkbEntryHook(next, adapterId, 0);
  }

  private void emitOnce() {
    if (emitted) return;
    emitted = true;
    if (adapterId == null) {
      super.visitVarInsn(Opcodes.ALOAD, builderSlot);
      super.visitMethodInsn(
          Opcodes.INVOKESTATIC, BkbHookVisitor.HOOKS, "okHttpClientBuilder",
          "(Ljava/lang/Object;)V", false);
    } else {
      super.visitLdcInsn(adapterId);
      super.visitVarInsn(Opcodes.ALOAD, builderSlot);
      super.visitMethodInsn(
          Opcodes.INVOKESTATIC, BkbHookVisitor.HOOKS, "adapterBuilder",
          "(Ljava/lang/String;Ljava/lang/Object;)V", false);
    }
  }

  @Override
  public void visitCode() {
    emitOnce();
    super.visitCode();
  }

  @Override
  public void visitLabel(Label label) {
    emitOnce();
    super.visitLabel(label);
  }

  @Override
  public void visitInsn(int opcode) {
    emitOnce();
    super.visitInsn(opcode);
  }

  @Override
  public void visitIntInsn(int opcode, int operand) {
    emitOnce();
    super.visitIntInsn(opcode, operand);
  }

  @Override
  public void visitVarInsn(int opcode, int varIndex) {
    emitOnce();
    super.visitVarInsn(opcode, varIndex);
  }

  @Override
  public void visitTypeInsn(int opcode, String type) {
    emitOnce();
    super.visitTypeInsn(opcode, type);
  }

  @Override
  public void visitFieldInsn(int opcode, String owner, String name, String descriptor) {
    emitOnce();
    super.visitFieldInsn(opcode, owner, name, descriptor);
  }

  @Override
  public void visitMethodInsn(
      int opcode, String owner, String name, String descriptor, boolean isInterface) {
    emitOnce();
    super.visitMethodInsn(opcode, owner, name, descriptor, isInterface);
  }

  @Override
  public void visitInvokeDynamicInsn(String name, String descriptor, org.objectweb.asm.Handle handle, Object... arguments) {
    emitOnce();
    super.visitInvokeDynamicInsn(name, descriptor, handle, arguments);
  }

  @Override
  public void visitJumpInsn(int opcode, Label label) {
    emitOnce();
    super.visitJumpInsn(opcode, label);
  }

  @Override
  public void visitLdcInsn(Object value) {
    emitOnce();
    super.visitLdcInsn(value);
  }

  @Override
  public void visitIincInsn(int varIndex, int increment) {
    emitOnce();
    super.visitIincInsn(varIndex, increment);
  }

  @Override
  public void visitTableSwitchInsn(int min, int max, Label dflt, Label... labels) {
    emitOnce();
    super.visitTableSwitchInsn(min, max, dflt, labels);
  }

  @Override
  public void visitLookupSwitchInsn(Label dflt, int[] keys, Label[] labels) {
    emitOnce();
    super.visitLookupSwitchInsn(dflt, keys, labels);
  }

  @Override
  public void visitMultiANewArrayInsn(String descriptor, int dimensions) {
    emitOnce();
    super.visitMultiANewArrayInsn(descriptor, dimensions);
  }

  @Override
  public void visitMaxs(int maxStack, int maxLocals) {
    super.visitMaxs(Math.max(maxStack, 2), maxLocals);
  }
}
