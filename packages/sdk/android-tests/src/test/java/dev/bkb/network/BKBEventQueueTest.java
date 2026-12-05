package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Test;

public class BKBEventQueueTest {
  private BKBEventQueue queue;

  @After
  public void stopQueue() {
    if (queue != null) queue.stop();
  }

  private static JSONObject item(int n) throws Exception {
    return new JSONObject().put("n", n);
  }

  // Collects batches and counts down once `expected` items have arrived.
  private static final class Collector implements BKBEventQueue.BatchSink {
    final List<List<JSONObject>> batches = Collections.synchronizedList(new ArrayList<List<JSONObject>>());
    final CountDownLatch done;
    final boolean result;

    Collector(int expected, boolean result) {
      this.done = new CountDownLatch(expected);
      this.result = result;
    }

    @Override
    public boolean emit(List<JSONObject> batch) {
      batches.add(batch);
      for (int i = 0; i < batch.size(); i++) done.countDown();
      return result;
    }
  }

  @Test
  public void deliversInOrderInBatchesOfAtMostTwenty() throws Exception {
    Collector collector = new Collector(100, true);
    queue = new BKBEventQueue(collector, 512, 20, 5);
    queue.start();
    for (int n = 0; n < 100; n++) assertTrue(queue.offer(item(n)));
    assertTrue(collector.done.await(5, TimeUnit.SECONDS));
    int expected = 0;
    for (List<JSONObject> batch : collector.batches) {
      assertTrue(batch.size() <= 20);
      for (JSONObject entry : batch) assertEquals(expected++, entry.getInt("n"));
    }
    assertEquals(100, expected);
    assertEquals(0, queue.droppedCount());
  }

  @Test
  public void aFullQueueDropsTheNewestAndCountsIt() throws Exception {
    Collector collector = new Collector(5, true);
    queue = new BKBEventQueue(collector, 5, 20, 60000);
    queue.start();
    int accepted = 0;
    for (int n = 0; n < 12; n++) if (queue.offer(item(n))) accepted++;
    assertEquals(5, accepted);
    assertEquals(7, queue.droppedCount());
  }

  @Test
  public void aStoppedOrNeverStartedQueueRejectsWithoutCounting() throws Exception {
    queue = new BKBEventQueue(new Collector(1, true), 5, 20, 5);
    assertFalse(queue.offer(item(1)));
    queue.start();
    assertTrue(queue.offer(item(2)));
    queue.stop();
    assertFalse(queue.offer(item(3)));
    assertEquals(0, queue.droppedCount());
  }

  @Test
  public void startAndStopAreIdempotentAndTheQueueRestarts() throws Exception {
    Collector collector = new Collector(1, true);
    queue = new BKBEventQueue(collector, 512, 20, 5);
    queue.start();
    queue.start();
    queue.stop();
    queue.stop();
    queue.start();
    assertTrue(queue.offer(item(1)));
    assertTrue(collector.done.await(5, TimeUnit.SECONDS));
    assertEquals(1, collector.batches.size());
  }

  @Test
  public void aBatchTheSinkRefusesCountsAsDropped() throws Exception {
    Collector collector = new Collector(3, false);
    queue = new BKBEventQueue(collector, 512, 20, 5);
    queue.start();
    for (int n = 0; n < 3; n++) queue.offer(item(n));
    assertTrue(collector.done.await(5, TimeUnit.SECONDS));
    long deadline = System.currentTimeMillis() + 2000;
    while (queue.droppedCount() < 3 && System.currentTimeMillis() < deadline) Thread.sleep(5);
    assertEquals(3, queue.droppedCount());
  }

  @Test
  public void aThrowingSinkDoesNotKillTheFlushThread() throws Exception {
    final CountDownLatch second = new CountDownLatch(1);
    final int[] calls = {0};
    queue = new BKBEventQueue(new BKBEventQueue.BatchSink() {
      @Override
      public boolean emit(List<JSONObject> batch) {
        if (++calls[0] == 1) throw new IllegalStateException("bridge is gone");
        second.countDown();
        return true;
      }
    }, 512, 20, 5);
    queue.start();
    queue.offer(item(1));
    long deadline = System.currentTimeMillis() + 2000;
    while (calls[0] == 0 && System.currentTimeMillis() < deadline) Thread.sleep(5);
    queue.offer(item(2));
    assertTrue(second.await(5, TimeUnit.SECONDS));
    assertEquals(1, queue.droppedCount());
  }
}
