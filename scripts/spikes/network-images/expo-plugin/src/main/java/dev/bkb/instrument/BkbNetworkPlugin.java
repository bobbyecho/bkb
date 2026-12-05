package dev.bkb.instrument;

import com.android.build.api.instrumentation.FramesComputationMode;
import com.android.build.api.instrumentation.InstrumentationScope;
import com.android.build.api.variant.AndroidComponentsExtension;
import kotlin.Unit;
import org.gradle.api.Plugin;
import org.gradle.api.Project;

// THROWAWAY SPIKE (BKB-224). Registers the class transform for the `debug` variant.
@SuppressWarnings({"rawtypes", "unchecked"})
public class BkbNetworkPlugin implements Plugin<Project> {
  @Override
  public void apply(Project project) {
    AndroidComponentsExtension components =
        project.getExtensions().findByType(AndroidComponentsExtension.class);
    if (components == null) return;
    components.onVariants(components.selector().withBuildType("debug"), variant -> {
      ((com.android.build.api.variant.Variant) variant).getInstrumentation().transformClassesWith(
          BkbInstrumentationFactory.class, InstrumentationScope.ALL, params -> {
            params.getVersion().set("spike-plugin");
            return Unit.INSTANCE;
          });
      ((com.android.build.api.variant.Variant) variant).getInstrumentation()
          .setAsmFramesComputationMode(FramesComputationMode.COMPUTE_FRAMES_FOR_INSTRUMENTED_METHODS);
      return Unit.INSTANCE;
    });
  }
}
