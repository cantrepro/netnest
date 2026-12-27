package app.netnest.mobile

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.dokar.quickjs.binding.asyncFunction
import com.dokar.quickjs.binding.function
import com.dokar.quickjs.evaluate
import com.dokar.quickjs.quickJs
import java.io.IOException
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

// WorkManager's Data is limited to 10 KB. Keep the symbol list and result in
// app-private storage until the WebView has saved the corresponding update.
internal fun Context.refreshStore() = getSharedPreferences("rate-refresh", Context.MODE_PRIVATE)

// The KTX edit helper discards the commit result. Both workers and callers
// need to know whether their handoff was actually written to disk.
@SuppressLint("UseKtx")
internal fun SharedPreferences.persistRefresh(update: SharedPreferences.Editor.() -> Unit) {
    val editor = edit()
    editor.update()
    check(editor.commit()) { "Could not save rate refresh" }
}

class RateRefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val store = applicationContext.refreshStore()
        val input = store.getString("input:$id", null) ?: return@withContext Result.failure()
        try {
            val result = runRateScript(applicationContext, input, ::getQuote) { completed, total, symbol ->
                setProgressAsync(workDataOf("completed" to completed, "total" to total, "symbol" to symbol))
            }
            store.persistRefresh { putString("result:$id", result) }
            Result.success()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (error: Exception) {
            Log.e("RateRefresh", "Could not complete rate refresh", error)
            Result.failure()
        }
    }

    private fun getQuote(url: String, accept: String, userAgent: String, timeout: Int): String {
        val connection = URL(url).openConnection() as HttpsURLConnection
        try {
            connection.connectTimeout = timeout
            connection.readTimeout = timeout
            connection.useCaches = false
            connection.setRequestProperty("Accept", accept)
            connection.setRequestProperty("User-Agent", userAgent)
            if (connection.responseCode !in 200..299) throw IOException("HTTP ${connection.responseCode}")
            return connection.inputStream.bufferedReader().use { it.readText() }
        } finally {
            connection.disconnect()
        }
    }

    // WorkManager uses a foreground service for expedited jobs before Android 12.
    override suspend fun getForegroundInfo(): ForegroundInfo {
        val channel = "rate-refresh"
        val title = applicationContext.getString(R.string.updating_rates)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            applicationContext.getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(channel, title, NotificationManager.IMPORTANCE_LOW)
            )
        }
        val notification = NotificationCompat.Builder(applicationContext, channel)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle(title)
            .setOngoing(true)
            .build()
        return ForegroundInfo(1, notification)
    }
}

internal suspend fun runRateScript(
    context: Context,
    input: String,
    request: (String, String, String, Int) -> String,
    progress: (Int, Int, String) -> Unit,
): String {
    val script = context.assets.open("public/rate-worker.js").bufferedReader().use { it.readText() }
    var result: String? = null
    quickJs {
        function("readInput") { input }
        function("reportProgress") { args ->
            progress((args[0] as Number).toInt(), (args[1] as Number).toInt(), args[2] as String)
        }
        asyncFunction("getQuote") { args ->
            withContext(Dispatchers.IO) {
                request(args[0] as String, args[1] as String, args[2] as String, (args[3] as Number).toInt())
            }
        }
        function("saveResult") { args -> result = args[0] as String }
        evaluate<Any?>(script, asModule = true)
    }
    return checkNotNull(result) { "Rate worker did not return a result" }
}
