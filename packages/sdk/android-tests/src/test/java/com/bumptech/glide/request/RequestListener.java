package com.bumptech.glide.request;

import com.bumptech.glide.request.target.Target;

// Fake with the real name and signatures of Glide 4.9 to 5.0.5.
public interface RequestListener<R> {
  boolean onLoadFailed(Exception exception, Object model, Target<R> target, boolean isFirstResource);

  boolean onResourceReady(
      R resource, Object model, Target<R> target, Object dataSource, boolean isFirstResource);
}
