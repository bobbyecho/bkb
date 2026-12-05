package dev.bkb.instrument;

import java.util.ArrayList;
import java.util.List;
import org.objectweb.asm.ClassReader;
import org.objectweb.asm.ClassVisitor;
import org.objectweb.asm.Handle;
import org.objectweb.asm.Label;
import org.objectweb.asm.MethodVisitor;
import org.objectweb.asm.Opcodes;

// Records the instructions a method visitor receives, as short text, so tests can compare the
// start of a method before and after the transform.
final class InstructionTrace extends MethodVisitor {
  final List<String> lines = new ArrayList<String>();

  InstructionTrace() {
    super(Opcodes.ASM9);
  }

  @Override
  public void visitCode() {
    lines.add("CODE");
  }

  @Override
  public void visitLabel(Label label) {
    lines.add("LABEL");
  }

  @Override
  public void visitInsn(int opcode) {
    lines.add("INSN " + opcode);
  }

  @Override
  public void visitVarInsn(int opcode, int varIndex) {
    lines.add("VAR " + opcode + " " + varIndex);
  }

  @Override
  public void visitLdcInsn(Object value) {
    lines.add("LDC " + value);
  }

  @Override
  public void visitMethodInsn(int opcode, String owner, String name, String descriptor, boolean itf) {
    lines.add("CALL " + owner + "." + name + descriptor);
  }

  @Override
  public void visitInvokeDynamicInsn(String name, String descriptor, Handle handle, Object... args) {
    lines.add("INDY " + name);
  }

  // The trace of the method with this name and descriptor in a class file.
  static List<String> ofMethod(byte[] classFile, final String name, final String descriptor) {
    final InstructionTrace trace = new InstructionTrace();
    new ClassReader(classFile).accept(new ClassVisitor(Opcodes.ASM9) {
      @Override
      public MethodVisitor visitMethod(int access, String methodName, String methodDescriptor,
          String signature, String[] exceptions) {
        boolean match = methodName.equals(name) && methodDescriptor.equals(descriptor);
        return match ? trace : null;
      }
    }, 0);
    return trace.lines;
  }
}
