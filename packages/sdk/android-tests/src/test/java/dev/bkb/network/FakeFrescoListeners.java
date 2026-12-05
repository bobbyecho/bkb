package dev.bkb.network;

import com.facebook.imagepipeline.listener.RequestListener2;

final class FakeFrescoListeners {
  private FakeFrescoListeners() { }

  // A listener the app registered itself.
  static RequestListener2 noop() {
    return new RequestListener2() {
      @Override
      public void onProducerStart(FakeFresco.ProducerContext context, String producerName) { }

      @Override
      public boolean requiresExtraMap(FakeFresco.ProducerContext context, String producerName) {
        return false;
      }

      @Override
      public void onRequestStart(FakeFresco.ProducerContext context) { }

      @Override
      public void onRequestSuccess(FakeFresco.ProducerContext context) { }

      @Override
      public void onRequestFailure(FakeFresco.ProducerContext context, Throwable throwable) { }

      @Override
      public void onRequestCancellation(FakeFresco.ProducerContext context) { }
    };
  }
}
