package dev.bkb.instrument;

import com.android.build.api.dsl.CommonExtension;
import com.android.build.api.variant.Variant;
import org.gradle.api.Project;
import org.gradle.api.file.Directory;
import org.gradle.api.provider.Provider;
import org.gradle.api.tasks.TaskProvider;

// AGP 7.2 has no public Sources API for assets. The generated directory is added to the
// variant's source set and the merge task waits for the generator. The directory is a fixed
// path, so nothing is resolved at configuration time.
final class BkbClassicAssets {
  private BkbClassicAssets() { }

  @SuppressWarnings({"rawtypes", "unchecked"})
  static void add(
      Project project, Variant variant, final TaskProvider<BkbNativeImagesTask> task,
      Provider<Directory> outputDir) {
    CommonExtension android = (CommonExtension) project.getExtensions().getByName("android");
    ((com.android.build.api.dsl.AndroidSourceSet) android.getSourceSets().getByName(variant.getName()))
        .getAssets().srcDir(outputDir.get().getAsFile());
    String merge = "merge" + BkbNativeImages.capitalize(variant.getName()) + "Assets";
    project.getTasks().matching(candidate -> merge.equals(candidate.getName()))
        .configureEach(candidate -> candidate.dependsOn(task));
  }
}
