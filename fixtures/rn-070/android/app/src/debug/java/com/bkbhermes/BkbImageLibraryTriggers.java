package com.bkbhermes;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import coil.ImageLoader;
import coil.request.ImageRequest;
import com.squareup.picasso.Picasso;

// Debug only (BKB-224, owner decision O2). A few seconds after the process starts it loads one
// image through Coil and one through Picasso (plus one request each that the server answers
// with 404, for the adapters' failure reports), so BKB's native image capture has a client that is
// neither React Native's shared one nor Fresco. It is a ContentProvider only because that is the
// way to run code at process start from src/debug without touching the app's main sources.
// The images come from the spike image server (scripts/spikes/network-images/image-server.mjs):
// run `adb reverse tcp:8099 tcp:8099` so 127.0.0.1 reaches it on a phone or an emulator.
public final class BkbImageLibraryTriggers extends ContentProvider {
  private static final String TAG = "BKBTRIGGER";
  private static final String BASE = "http://127.0.0.1:8099/img/";
  private static final long DELAY_MS = 8000;

  @Override
  public boolean onCreate() {
    final Context app = getContext().getApplicationContext();
    new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
      @Override
      public void run() {
        loadThroughCoil(app);
        loadThroughPicasso(app);
      }
    }, DELAY_MS);
    return true;
  }

  private static String url(String name) {
    return BASE + name + "?n=" + System.currentTimeMillis();
  }

  private static void loadThroughCoil(Context app) {
    try {
      ImageLoader loader = new ImageLoader.Builder(app).build();
      loader.enqueue(
          new ImageRequest.Builder(app).data(url("10.jpg")).addHeader("X-Bkb-Probe", "coil").build());
      // The server answers 404 for a path with no image extension: the adapter's failure path.
      loader.enqueue(new ImageRequest.Builder(app).data(url("12.missing")).build());
      Log.i(TAG, "Coil loads enqueued");
    } catch (Throwable error) {
      Log.i(TAG, "Coil load failed to start: " + error);
    }
  }

  private static void loadThroughPicasso(Context app) {
    try {
      Picasso picasso = new Picasso.Builder(app).build();
      picasso.load(url("11.webp")).fetch();
      picasso.load(url("13.missing")).fetch();
      Log.i(TAG, "Picasso loads enqueued");
    } catch (Throwable error) {
      Log.i(TAG, "Picasso load failed to start: " + error);
    }
  }

  @Override
  public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
    return null;
  }

  @Override
  public String getType(Uri uri) {
    return null;
  }

  @Override
  public Uri insert(Uri uri, ContentValues values) {
    return null;
  }

  @Override
  public int delete(Uri uri, String selection, String[] args) {
    return 0;
  }

  @Override
  public int update(Uri uri, ContentValues values, String selection, String[] args) {
    return 0;
  }
}
