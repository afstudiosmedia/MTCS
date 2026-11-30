package com.afstudiosmedia.mtcs;
import org.junit.Test;
import java.util.Arrays;
import static org.junit.Assert.*;
public class AddressLookupTest {
 @Test public void queriesAreBoundedBeforeProviderLookup(){assertFalse(AddressLookup.eligible(null));assertFalse(AddressLookup.eligible("123"));assertFalse(AddressLookup.eligible("x".repeat(201)));assertTrue(AddressLookup.eligible("123 Example Lane"));}
 @Test public void addressLinesAreCompleteAndDeduplicated(){assertEquals("123 Example Lane, Demo Town, TN 11111",AddressLookup.formatLines(Arrays.asList("123 Example Lane","",null,"Demo Town, TN 11111","123 Example Lane")));}
}
