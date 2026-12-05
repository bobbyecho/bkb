package dev.bkb.instrument;

import com.android.build.api.variant.Variant;
import java.util.HashSet;
import java.util.Set;
import kotlin.jvm.functions.Function1;
import org.gradle.api.Project;
import org.gradle.api.Task;
import org.gradle.api.artifacts.Configuration;
import org.gradle.api.artifacts.ModuleVersionIdentifier;
import org.gradle.api.artifacts.result.DependencyResult;
import org.gradle.api.artifacts.result.ResolvedComponentResult;
import org.gradle.api.artifacts.result.ResolvedDependencyResult;
import org.gradle.api.file.Directory;
import org.gradle.api.file.DirectoryProperty;
import org.gradle.api.provider.Provider;
import org.gradle.api.tasks.TaskProvider;

// Wires BkbNativeImagesTask into one debug variant as a generated asset.
final class BkbNativeImages {
  private BkbNativeImages() { }

  static void register(Project project, Variant variant, boolean layeredAssets) {
    String name = variant.getName();
    Configuration runtime = project.getConfigurations().getByName(name + "RuntimeClasspath");
    // A provider on the resolution result: resolved when the task runs (or the configuration
    // cache is stored), not while the build is configured.
    Provider<Set<String>> coordinates = runtime.getIncoming().getResolutionResult()
        .getRootComponent().map(BkbNativeImages::coordinates);
    final Provider<Directory> outputDir = project.getLayout().getBuildDirectory()
        .dir("generated/bkb/native-images/" + name);
    TaskProvider<BkbNativeImagesTask> task = project.getTasks().register(
        "bkbNativeImages" + capitalize(name), BkbNativeImagesTask.class, generate -> {
          generate.getCoordinates().set(coordinates);
          generate.getOutputDir().set(outputDir);
          generate.setDescription("Lists the image libraries of the " + name + " build for BKB.");
        });
    if (layeredAssets) BkbLayeredAssets.add(variant, task);
    else BkbClassicAssets.add(project, variant, task, outputDir);
  }

  // "group:name:version" of every module in the resolved graph.
  static Set<String> coordinates(ResolvedComponentResult root) {
    Set<String> found = new HashSet<String>();
    Set<ResolvedComponentResult> seen = new HashSet<ResolvedComponentResult>();
    collect(root, found, seen);
    return found;
  }

  private static void collect(
      ResolvedComponentResult component, Set<String> found, Set<ResolvedComponentResult> seen) {
    if (!seen.add(component)) return;
    ModuleVersionIdentifier id = component.getModuleVersion();
    if (id != null) found.add(id.getGroup() + ":" + id.getName() + ":" + id.getVersion());
    for (DependencyResult dependency : component.getDependencies()) {
      if (dependency instanceof ResolvedDependencyResult) {
        collect(((ResolvedDependencyResult) dependency).getSelected(), found, seen);
      }
    }
  }

  static String capitalize(String name) {
    return Character.toUpperCase(name.charAt(0)) + name.substring(1);
  }

  // The Kotlin function type AGP's Sources API takes.
  static Function1<BkbNativeImagesTask, DirectoryProperty> outputDirectory() {
    return new Function1<BkbNativeImagesTask, DirectoryProperty>() {
      @Override
      public DirectoryProperty invoke(BkbNativeImagesTask task) {
        return task.getOutputDir();
      }
    };
  }
}
