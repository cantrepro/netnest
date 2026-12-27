package app.netnest.mobile

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class RateRefreshWorkerTest {
    @Test
    fun bundledScriptRunsConcurrentlyAndReturnsConvertedPrices() = runBlocking(Dispatchers.IO) {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val input = """{"baseCurrency":"EUR","rates":[
            {"symbol":"EUR","kind":"currency"},
            {"symbol":"USD","kind":"currency"},
            {"symbol":"ACME","kind":"security"}
        ]}"""
        val progress = mutableListOf<Int>()
        val started = CountDownLatch(2)
        val fxCalls = AtomicInteger()
        val result = runRateScript(context, input, { url, _, _, _ ->
            started.countDown()
            check(started.await(5, TimeUnit.SECONDS)) { "Requests did not overlap" }
            when {
                "frankfurter" in url -> {
                    fxCalls.incrementAndGet()
                    """{"rates":{"EUR":0.9}}"""
                }
                "stooq" in url -> throw IOException("Provider unavailable")
                "query1.finance.yahoo" in url ->
                    """{"chart":{"result":[{"meta":{"regularMarketPrice":100,"currency":"USD"}}]}}"""
                else -> error("Unexpected provider")
            }
        }) { completed, _, _ -> progress.add(completed) }

        val batch = JSONObject(result)
        val prices = batch.getJSONArray("successes")
        assertEquals("EUR", batch.getString("baseCurrency"))
        assertEquals(0, batch.getJSONArray("failures").length())
        assertEquals(2, prices.length())
        assertEquals(0.9, prices.getJSONObject(0).getDouble("rate"), 0.0)
        assertEquals(90.0, prices.getJSONObject(1).getDouble("rate"), 0.0)
        assertEquals(1, fxCalls.get())
        assertEquals(listOf(1, 2), progress)
    }

    @Test
    fun unavailableProvidersDoNotCancelOtherSymbols() = runBlocking(Dispatchers.IO) {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val input = """{"baseCurrency":"USD","rates":[
            {"symbol":"BAD","kind":"currency"},
            {"symbol":"ACME","kind":"security"}
        ]}"""
        val result = runRateScript(context, input, { url, _, _, _ ->
            if ("stooq" in url) "Date,Close\n2025-02-02,100" else throw IOException("Unavailable")
        }) { _, _, _ -> }

        val batch = JSONObject(result)
        assertEquals("BAD", batch.getJSONArray("failures").getJSONObject(0).getString("symbol"))
        assertEquals(100.0, batch.getJSONArray("successes").getJSONObject(0).getDouble("rate"), 0.0)
    }
}
