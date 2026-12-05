package dev.bkb.instrument;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.LinkedHashSet;
import org.gradle.api.DefaultTask;
import org.gradle.api.GradleException;
import org.gradle.api.file.DirectoryProperty;
import org.gradle.api.provider.SetProperty;
import org.gradle.api.tasks.Input;
import org.gradle.api.tasks.OutputDirectory;
import org.gradle.api.tasks.TaskAction;

// Writes bkb-native-images.json from the resolved runtime dependencies of one debug variant.
// The coordinates come from a provider on the resolution result, so nothing is resolved when
// the build is configured and the task works with the configuration cache.
public abstract class BkbNativeImagesTask extends DefaultTask {
  @Input
  public abstract SetProperty<String> getCoordinates();

  @OutputDirectory
  public abstract DirectoryProperty getOutputDir();

  @TaskAction
  public void generate() {
    BkbDependencyScan.Result result =
        BkbDependencyScan.scan(new LinkedHashSet<String>(getCoordinates().get()));
    File file = new File(getOutputDir().get().getAsFile(), BkbNativeImagesJson.FILE_NAME);
    try {
      Files.write(file.toPath(), BkbNativeImagesJson.render(result).getBytes(StandardCharsets.UTF_8));
    } catch (IOException error) {
      throw new GradleException("BKB could not write " + file, error);
    }
  }
}
