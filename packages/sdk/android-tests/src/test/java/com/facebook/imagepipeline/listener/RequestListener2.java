package com.facebook.imagepipeline.listener;

import dev.bkb.network.FakeFresco;

// Fake with the real name and method signatures of Fresco 2.5.0 to 3.7.0 (see
// docs/NETWORK-IMAGES-SPIKE.md section 3.1), so the adapter's name lookups run as in an app.
public interface RequestListener2 {
  void onProducerStart(FakeFresco.ProducerContext context, String producerName);

  boolean requiresExtraMap(FakeFresco.ProducerContext context, String producerName);

  void onRequestStart(FakeFresco.ProducerContext context);

  void onRequestSuccess(FakeFresco.ProducerContext context);

  void onRequestFailure(FakeFresco.ProducerContext context, Throwable throwable);

  void onRequestCancellation(FakeFresco.ProducerContext context);
}
