package dev.bkb.network;

// One image library behind the plugin. The Gradle transform inserts a call to
// BKBHooks.adapterBuilder(id, builder) right before the library builds; that call reaches
// install(). Implementations touch the library only through its documented listener or
// event APIs, never change loading, sizes or caching, never throw, and are idempotent.
interface BKBImageAdapter {
  // fresco, glide, coil or picasso.
  String id();

  // Called with the library's own builder object. Reports what really happened.
  BKBAdapterStatus install(Object builder, BKBEventSink sink);
}
