package dev.bkb.instrument;

import com.android.build.api.AndroidPluginVersion;
import com.android.build.api.instrumentation.FramesComputationMode;
import com.android.build.api.instrumentation.InstrumentationScope;
import com.android.build.api.variant.AndroidComponentsExtension;
import com.android.build.api.variant.Variant;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;
import org.gradle.api.Action;
import org.gradle.api.Project;

// Registers, for the build type named `debug` only, the class transform and the generated
// detection asset. The `release` and `debugOptimized` variants are never selected, so their
// bytecode and assets stay exactly as the app produces them.
@SuppressWarnings({"rawtypes", "unchecked"})
final class BkbVariantSetup {
  private static final int MIN_MAJOR = 7;
  private static final int MIN_MINOR = 2;

  private BkbVariantSetup() { }

  static void register(final Project project, Object extension, final String version) {
    final AndroidComponentsExtension components = (AndroidComponentsExtension) extension;
    AndroidPluginVersion agp = components.getPluginVersion();
    if (agp.getMajor() < MIN_MAJOR || (agp.getMajor() == MIN_MAJOR && agp.getMinor() < MIN_MINOR)) {
      BkbNetworkPlugin.warn(project, "it needs Android Gradle Plugin 7.2 or newer (found " + agp + ").");
      return;
    }
    final boolean layeredAssets = agp.getMajor() > MIN_MAJOR || agp.getMinor() >= 3;
    components.onVariants(components.selector().withBuildType("debug"), new Action<Variant>() {
      @Override
      public void execute(Variant variant) {
        try {
          transform(variant, version);
          BkbNativeImages.register(project, variant, layeredAssets);
        } catch (Throwable error) {
          BkbNetworkPlugin.warn(project, "setup for " + variant.getName() + " failed: " + error);
        }
      }
    });
  }

  private static void transform(Variant variant, final String version) {
    variant.getInstrumentation().transformClassesWith(
        BkbInstrumentationFactory.class, InstrumentationScope.ALL,
        new Function1<BkbInstrumentationFactory.Params, Unit>() {
          @Override
          public Unit invoke(BkbInstrumentationFactory.Params params) {
            params.getVersion().set(version);
            return Unit.INSTANCE;
          }
        });
    variant.getInstrumentation().setAsmFramesComputationMode(
        FramesComputationMode.COMPUTE_FRAMES_FOR_INSTRUMENTED_METHODS);
  }
}
