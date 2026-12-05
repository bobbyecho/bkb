package dev.bkb.instrument;

import org.gradle.api.Action;
import org.gradle.api.Plugin;
import org.gradle.api.Project;
import org.gradle.api.plugins.AppliedPlugin;

// Entry point for both delivery routes (Expo's gradlePlugins and `apply from` in a React Native
// CLI app). It never fails the build: whatever goes wrong becomes one warning and the app builds
// without instrumentation, with only the capture that needs none (layer 0).
//
// It keeps AGP types out of this class, so it loads on any AGP version and can explain itself.
public class BkbNetworkPlugin implements Plugin<Project> {
  // Both routes can apply the plugin to one project (an Expo app that also has the `apply from`
  // line); the second application does nothing.
  private static final String APPLIED = "bkbNetworkPluginApplied";
  private static final String OFF_PROPERTY = "bkb.instrument";

  @Override
  public void apply(final Project project) {
    try {
      if (project.getExtensions().getExtraProperties().has(APPLIED)) return;
      project.getExtensions().getExtraProperties().set(APPLIED, Boolean.TRUE);
      if ("false".equals(String.valueOf(project.findProperty(OFF_PROPERTY)))) {
        project.getLogger().lifecycle("BKB: network instrumentation is off (" + OFF_PROPERTY + "=false).");
        return;
      }
      project.getPluginManager().withPlugin("com.android.application", new Action<AppliedPlugin>() {
        @Override
        public void execute(AppliedPlugin plugin) {
          register(project);
        }
      });
    } catch (Throwable error) {
      warn(project, "plugin setup failed: " + error);
    }
  }

  private static void register(Project project) {
    try {
      Object components = project.getExtensions().findByName("androidComponents");
      if (components == null) {
        warn(project, "it needs Android Gradle Plugin 7.2 or newer (this project has an older one).");
        return;
      }
      BkbVariantSetup.register(project, components, version());
    } catch (Throwable error) {
      warn(project, "setup failed: " + error);
    }
  }

  // Package version plus source hash (the jar manifest's Implementation-Version).
  private static String version() {
    String version = BkbNetworkPlugin.class.getPackage().getImplementationVersion();
    return version == null ? "unversioned" : version;
  }

  static void warn(Project project, String reason) {
    project.getLogger().warn(
        "BKB: network instrumentation is off, " + reason
            + " Requests React Native makes are still captured; image library details are not."
            + " See docs/NETWORK.md.");
  }
}
