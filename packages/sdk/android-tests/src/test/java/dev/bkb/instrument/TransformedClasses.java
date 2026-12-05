package dev.bkb.instrument;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import org.objectweb.asm.ClassReader;
import org.objectweb.asm.ClassWriter;
import org.objectweb.asm.Opcodes;

// Runs class files through BKB's visitor, as AGP does, and loads the result.
final class TransformedClasses {
  private TransformedClasses() { }

  static byte[] transform(byte[] classFile) {
    ClassReader reader = new ClassReader(classFile);
    ClassWriter writer = new ClassWriter(0);
    reader.accept(new BkbHookVisitor(reader.getClassName().replace('/', '.'), writer), 0);
    return writer.toByteArray();
  }

  static byte[] bytesOf(Class<?> type) throws IOException {
    return bytesOf(type.getClassLoader(), type.getName());
  }

  static byte[] bytesOf(ClassLoader loader, String className) throws IOException {
    InputStream stream = loader.getResourceAsStream(className.replace('.', '/') + ".class");
    if (stream == null) throw new IOException("no class file for " + className);
    try {
      ByteArrayOutputStream bytes = new ByteArrayOutputStream();
      byte[] chunk = new byte[8192];
      int read;
      while ((read = stream.read(chunk)) > 0) bytes.write(chunk, 0, read);
      return bytes.toByteArray();
    } finally {
      stream.close();
    }
  }

  // A tiny class with one instance method `build` taking and returning Object, like a builder.
  static byte[] fakeBuilder(String internalName, String methodName, boolean isStatic) {
    ClassWriter writer = new ClassWriter(ClassWriter.COMPUTE_MAXS);
    writer.visit(Opcodes.V1_8, Opcodes.ACC_PUBLIC, internalName, null, "java/lang/Object", null);
    int access = Opcodes.ACC_PUBLIC | (isStatic ? Opcodes.ACC_STATIC : 0);
    org.objectweb.asm.MethodVisitor method =
        writer.visitMethod(access, methodName, "(Ljava/lang/Object;)Ljava/lang/Object;", null, null);
    method.visitCode();
    method.visitVarInsn(Opcodes.ALOAD, isStatic ? 0 : 1);
    method.visitInsn(Opcodes.ARETURN);
    method.visitMaxs(0, 0);
    method.visitEnd();
    writer.visitEnd();
    return writer.toByteArray();
  }

  // Loads the classes under these name prefixes from the test class path itself, so the
  // transformed OkHttpClient and the BKB classes it calls see one consistent set of OkHttp classes.
  static final class ChildFirstLoader extends ClassLoader {
    private final String[] prefixes;
    private final java.util.Map<String, byte[]> replacements;

    ChildFirstLoader(String[] prefixes, java.util.Map<String, byte[]> replacements) {
      super(TransformedClasses.class.getClassLoader());
      this.prefixes = prefixes;
      this.replacements = replacements;
    }

    @Override
    protected synchronized Class<?> loadClass(String name, boolean resolve) throws ClassNotFoundException {
      Class<?> loaded = findLoadedClass(name);
      if (loaded == null && owns(name)) {
        try {
          byte[] bytes = replacements.containsKey(name)
              ? replacements.get(name) : bytesOf(getParent(), name);
          loaded = defineClass(name, bytes, 0, bytes.length);
        } catch (IOException error) {
          throw new ClassNotFoundException(name, error);
        }
      }
      return loaded != null ? loaded : super.loadClass(name, resolve);
    }

    private boolean owns(String name) {
      for (String prefix : prefixes) if (name.startsWith(prefix)) return true;
      return false;
    }
  }
}
