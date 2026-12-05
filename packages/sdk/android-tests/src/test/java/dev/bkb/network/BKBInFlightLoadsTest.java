package dev.bkb.network;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;

import org.junit.Test;

public class BKBInFlightLoadsTest {
  @Test
  public void aFinishedLoadIsForgottenAndReturnedOnce() {
    BKBInFlightLoads loads = new BKBInFlightLoads();
    loads.start("a", 5);

    assertEquals(5, loads.finish("a").startedAt);
    assertNull(loads.finish("a"));
    assertEquals(0, loads.size());
  }

  @Test
  public void theMapIsBoundedAndForgetsTheOldestFirst() {
    BKBInFlightLoads loads = new BKBInFlightLoads(3);
    for (int index = 0; index < 100; index++) loads.start("load-" + index, index);

    assertEquals(3, loads.size());
    assertNull(loads.get("load-96"));
    assertNotNull(loads.get("load-97"));
    assertNotNull(loads.get("load-99"));
  }

  @Test
  public void theDefaultCapacityIsTheDocumentedOne() {
    BKBInFlightLoads loads = new BKBInFlightLoads();
    for (int index = 0; index < BKBInFlightLoads.CAPACITY * 3; index++) loads.start(index, index);

    assertEquals(BKBInFlightLoads.CAPACITY, loads.size());
  }

  @Test
  public void identityKeysTellEqualObjectsApart() {
    BKBInFlightLoads loads = new BKBInFlightLoads();
    String first = new String("same");
    String second = new String("same");
    loads.start(BKBInFlightLoads.identity(first), 1);

    assertNotNull(loads.get(BKBInFlightLoads.identity(first)));
    assertNull(loads.get(BKBInFlightLoads.identity(second)));
  }

  @Test
  public void aNullKeyIsIgnored() {
    BKBInFlightLoads loads = new BKBInFlightLoads();

    assertNull(loads.start(null, 1));
    assertNull(loads.get(null));
    assertNull(loads.finish(null));
    assertEquals(0, loads.size());
  }

  @Test
  public void startReturnsTheEntryThatGetFinds() {
    BKBInFlightLoads loads = new BKBInFlightLoads();

    assertSame(loads.start("a", 1), loads.get("a"));
  }
}
