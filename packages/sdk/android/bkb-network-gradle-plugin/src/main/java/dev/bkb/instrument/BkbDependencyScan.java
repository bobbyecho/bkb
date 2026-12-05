package dev.bkb.instrument;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;

// Finds the image libraries and OkHttp among a variant's resolved dependencies, given as
// "group:name:version" strings. Pure Java, so it is unit tested without Gradle.
final class BkbDependencyScan {
  static final class Library {
    final String id;
    final String version;
    final String artifact;

    Library(String id, String version, String artifact) {
      this.id = id;
      this.version = version;
      this.artifact = artifact;
    }
  }

  static final class Result {
    final List<Library> libraries;
    final String okhttpVersion;

    Result(List<Library> libraries, String okhttpVersion) {
      this.libraries = Collections.unmodifiableList(libraries);
      this.okhttpVersion = okhttpVersion;
    }
  }

  // The artifacts that stand for one library, best first. The first one present names the version.
  private static final String[][] RULES = {
    {"fresco", "com.facebook.fresco:fresco", "com.facebook.fresco:imagepipeline",
        "com.facebook.fresco:imagepipeline-base"},
    {"glide", "com.github.bumptech.glide:glide"},
    {"coil", "io.coil-kt:coil", "io.coil-kt:coil-base", "io.coil-kt.coil3:coil",
        "io.coil-kt.coil3:coil-core"},
    {"picasso", "com.squareup.picasso:picasso"},
  };
  private static final String[] COIL_GROUPS = {"io.coil-kt:coil", "io.coil-kt.coil3:coil"};
  private static final String[] OKHTTP = {
    "com.squareup.okhttp3:okhttp", "com.squareup.okhttp3:okhttp-android",
    "com.squareup.okhttp3:okhttp-jvm",
  };

  private BkbDependencyScan() { }

  static Result scan(Set<String> coordinates) {
    List<Library> found = new ArrayList<Library>();
    for (String[] rule : RULES) {
      Library library = find(rule[0], coordinates, candidates(rule));
      if (library == null && "coil".equals(rule[0])) library = coilFallback(coordinates);
      if (library != null) found.add(library);
    }
    Library okhttp = find("okhttp", coordinates, OKHTTP);
    return new Result(found, okhttp == null ? null : okhttp.version);
  }

  private static String[] candidates(String[] rule) {
    String[] artifacts = new String[rule.length - 1];
    System.arraycopy(rule, 1, artifacts, 0, artifacts.length);
    return artifacts;
  }

  private static Library find(String id, Set<String> coordinates, String[] artifacts) {
    for (String artifact : artifacts) {
      String version = versionOf(coordinates, artifact);
      if (version != null) return new Library(id, version, artifact);
    }
    return null;
  }

  // Any other `coil*` artifact of either group (coil-compose without coil-base, for example).
  private static Library coilFallback(Set<String> coordinates) {
    for (String coordinate : sorted(coordinates)) {
      for (String prefix : COIL_GROUPS) {
        if (!coordinate.startsWith(prefix)) continue;
        int end = coordinate.lastIndexOf(':');
        if (end > prefix.length() - 1) {
          return new Library("coil", coordinate.substring(end + 1), coordinate.substring(0, end));
        }
      }
    }
    return null;
  }

  private static String versionOf(Set<String> coordinates, String artifact) {
    for (String coordinate : sorted(coordinates)) {
      if (coordinate.startsWith(artifact + ":")) return coordinate.substring(artifact.length() + 1);
    }
    return null;
  }

  // A fixed order keeps the generated file (and so the build) reproducible.
  private static List<String> sorted(Set<String> coordinates) {
    List<String> sorted = new ArrayList<String>(coordinates);
    Collections.sort(sorted);
    return sorted;
  }
}
