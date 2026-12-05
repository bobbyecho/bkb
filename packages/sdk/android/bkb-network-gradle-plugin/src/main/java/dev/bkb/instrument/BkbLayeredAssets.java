package dev.bkb.instrument;

import com.android.build.api.variant.SourceDirectories;
import com.android.build.api.variant.Variant;
import org.gradle.api.tasks.TaskProvider;

// AGP 7.3 and newer: the generated asset directory goes through the variant's Sources API.
// Separate from the 7.2 route so that AGP 7.2 never links the `Sources.assets` method.
final class BkbLayeredAssets {
  private BkbLayeredAssets() { }

  @SuppressWarnings({"rawtypes", "unchecked"})
  static void add(Variant variant, TaskProvider<BkbNativeImagesTask> task) {
    SourceDirectories assets = variant.getSources().getAssets();
    // Null when the app turned assets off for this variant: nothing to put the file into.
    if (assets != null) assets.addGeneratedSourceDirectory((TaskProvider) task, BkbNativeImages.outputDirectory());
  }
}
