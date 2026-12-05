package dev.bkb.instrument;

import com.android.build.api.instrumentation.AsmClassVisitorFactory;
import com.android.build.api.instrumentation.ClassContext;
import com.android.build.api.instrumentation.ClassData;
import com.android.build.api.instrumentation.InstrumentationParameters;
import org.gradle.api.provider.Property;
import org.gradle.api.tasks.Input;
import org.objectweb.asm.ClassVisitor;

// AGP's entry for the transform. It only decides which classes to rewrite; BkbHookVisitor does it.
public abstract class BkbInstrumentationFactory
    implements AsmClassVisitorFactory<BkbInstrumentationFactory.Params> {
  // Gradle keys the cached transformed jars on these parameters. A new plugin jar alone would
  // not change that key, so the registration passes the plugin's version (package version and
  // source hash) here.
  public interface Params extends InstrumentationParameters {
    @Input
    Property<String> getVersion();
  }

  @Override
  public ClassVisitor createClassVisitor(ClassContext context, ClassVisitor next) {
    return new BkbHookVisitor(context.getCurrentClassData().getClassName(), next);
  }

  @Override
  public boolean isInstrumentable(ClassData classData) {
    return BkbTargets.isTarget(classData.getClassName());
  }
}
