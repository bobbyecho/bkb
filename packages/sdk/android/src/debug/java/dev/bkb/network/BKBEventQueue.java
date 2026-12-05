package dev.bkb.network;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

// Bounded FIFO between the OkHttp threads that produce events and the one daemon thread that
// hands them to the bridge in batches. Events are delivered in the order they were accepted.
// A full queue drops the newest event and counts it; the count is reported to the desktop.
// Owner: the bridge module (start on `start()`, stop on `stop()` and `invalidate()`).
final class BKBEventQueue {
  static final int CAPACITY = 512;
  static final int MAX_BATCH = 20;
  static final long FLUSH_INTERVAL_MS = 50;

  // Returns false when the batch could not be delivered; its items then count as dropped.
  interface BatchSink {
    boolean emit(List<JSONObject> batch);
  }

  private final Object lock = new Object();
  private final ArrayDeque<JSONObject> pending = new ArrayDeque<JSONObject>();
  private final BatchSink sink;
  private final int capacity;
  private final int maxBatch;
  private final long flushIntervalMs;
  private Thread flusher;
  private long dropped;

  BKBEventQueue(BatchSink sink) {
    this(sink, CAPACITY, MAX_BATCH, FLUSH_INTERVAL_MS);
  }

  BKBEventQueue(BatchSink sink, int capacity, int maxBatch, long flushIntervalMs) {
    this.sink = sink;
    this.capacity = capacity;
    this.maxBatch = maxBatch;
    this.flushIntervalMs = flushIntervalMs;
  }

  // Idempotent: a running flush thread is kept.
  void start() {
    synchronized (lock) {
      if (flusher != null) return;
      final Thread thread = new Thread("BKB-network-flush") {
        @Override
        public void run() {
          flushLoop(this);
        }
      };
      thread.setDaemon(true);
      flusher = thread;
      thread.start();
    }
  }

  // Idempotent: ends the flush thread and discards what is still queued.
  void stop() {
    synchronized (lock) {
      flusher = null;
      pending.clear();
      lock.notifyAll();
    }
  }

  // Returns false when the queue is stopped (not counted) or full (counted).
  boolean offer(JSONObject event) {
    synchronized (lock) {
      if (flusher == null) return false;
      if (pending.size() >= capacity) {
        dropped++;
        return false;
      }
      pending.add(event);
      return true;
    }
  }

  long droppedCount() {
    synchronized (lock) {
      return dropped;
    }
  }

  private void flushLoop(Thread self) {
    while (true) {
      List<JSONObject> batch;
      synchronized (lock) {
        if (flusher != self) return;
        try {
          lock.wait(flushIntervalMs);
        } catch (InterruptedException interrupted) {
          return;
        }
        if (flusher != self) return;
        batch = takeBatch();
      }
      if (!batch.isEmpty()) deliver(batch);
    }
  }

  private List<JSONObject> takeBatch() {
    List<JSONObject> batch = new ArrayList<JSONObject>(Math.min(maxBatch, pending.size()));
    while (batch.size() < maxBatch && !pending.isEmpty()) batch.add(pending.poll());
    return batch;
  }

  private void deliver(List<JSONObject> batch) {
    boolean delivered;
    try {
      delivered = sink.emit(batch);
    } catch (RuntimeException failure) {
      delivered = false;
    }
    if (delivered) return;
    synchronized (lock) {
      dropped += batch.size();
    }
  }
}
