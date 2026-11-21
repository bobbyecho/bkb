import com.sun.source.tree.CompilationUnitTree;
import com.sun.source.tree.LambdaExpressionTree;
import com.sun.source.tree.MethodTree;
import com.sun.source.tree.Tree;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreeScanner;
import com.sun.source.util.Trees;
import java.util.Arrays;
import java.util.List;
import javax.tools.Diagnostic;
import javax.tools.DiagnosticCollector;
import javax.tools.JavaFileObject;
import javax.tools.ToolProvider;

public final class CheckJavaFunctions {
  public static void main(String[] paths) throws Exception {
    var compiler = ToolProvider.getSystemJavaCompiler();
    if (compiler == null) throw new IllegalStateException("A JDK is required for native checks.");
    var diagnostics = new DiagnosticCollector<JavaFileObject>();
    int failures = 0;
    try (var files = compiler.getStandardFileManager(diagnostics, null, null)) {
      var sources = files.getJavaFileObjectsFromStrings(Arrays.asList(paths));
      var task = (JavacTask) compiler.getTask(null, files, diagnostics, List.of("-proc:none"), null, sources);
      var positions = Trees.instance(task).getSourcePositions();
      for (var unit : task.parse()) {
        var scanner = new FunctionScanner(unit, positions);
        scanner.scan(unit, null);
        failures += scanner.failures;
      }
    }
    for (var diagnostic : diagnostics.getDiagnostics()) {
      if (diagnostic.getKind() == Diagnostic.Kind.ERROR) {
        System.err.println(diagnostic);
        failures++;
      }
    }
    if (failures != 0) System.exit(1);
    System.out.println("Java syntax and 80-line function policy passed.");
  }

  private static final class FunctionScanner extends TreeScanner<Void, Void> {
    private final CompilationUnitTree unit;
    private final SourcePositions positions;
    int failures = 0;

    FunctionScanner(CompilationUnitTree unit, SourcePositions positions) {
      this.unit = unit;
      this.positions = positions;
    }

    private void check(Tree function) {
      long start = positions.getStartPosition(unit, function);
      long end = positions.getEndPosition(unit, function);
      if (start < 0 || end < 0) return;
      long firstLine = unit.getLineMap().getLineNumber(start);
      long lines = unit.getLineMap().getLineNumber(end - 1) - firstLine + 1;
      if (lines <= 80) return;
      System.err.println(unit.getSourceFile().getName() + ":" + firstLine + ": function has " + lines + " lines; maximum is 80.");
      failures++;
    }

    @Override
    public Void visitMethod(MethodTree method, Void unused) {
      check(method);
      return super.visitMethod(method, unused);
    }

    @Override
    public Void visitLambdaExpression(LambdaExpressionTree lambda, Void unused) {
      check(lambda);
      return super.visitLambdaExpression(lambda, unused);
    }
  }
}
