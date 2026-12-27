package app.netnest.mobile

import androidx.core.content.edit
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.flowWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

@CapacitorPlugin(name = "RateRefresh")
class RateRefreshPlugin : Plugin() {
    @PluginMethod
    fun pending(call: PluginCall) {
        call.resolve(JSObject().put("pending", context.refreshStore().contains("id")))
    }

    @PluginMethod
    fun refresh(call: PluginCall) {
        val store = context.refreshStore()
        val manager = WorkManager.getInstance(context)
        val existing = store.getString("id", null)
        val id = if (existing != null) {
            UUID.fromString(existing)
        } else {
            val work = OneTimeWorkRequestBuilder<RateRefreshWorker>()
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
                .build()
            try {
                store.persistRefresh {
                    putString("id", work.id.toString())
                    putString("input:${work.id}", call.data.toString())
                }
                manager.enqueueUniqueWork("rate-refresh", ExistingWorkPolicy.KEEP, work).result.get()
            } catch (error: Exception) {
                store.edit { clear() }
                call.reject("Could not start rate refresh", error)
                return
            }
            work.id
        }

        // Only delivery follows the activity lifecycle. The job keeps running
        // while the activity is stopped, and a new WebView can attach by ID.
        activity.lifecycleScope.launch {
            try {
                manager.getWorkInfoByIdFlow(id)
                    .flowWithLifecycle(activity.lifecycle, Lifecycle.State.RESUMED)
                    .first { info ->
                        if (info == null || info.state.isFinished) return@first true
                        val progress = info.progress
                        progress.getString("symbol")?.let { symbol ->
                            notifyListeners("progress", JSObject()
                                .put("completed", progress.getInt("completed", 0))
                                .put("total", progress.getInt("total", 0))
                                .put("symbol", symbol))
                        }
                        false
                    }
                val result = checkNotNull(store.getString("result:$id", null))
                call.resolve(JSObject(result).put("id", id.toString()))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                if (store.getString("id", null) == id.toString()) store.edit { clear() }
                call.reject("Rate refresh failed", error)
            }
        }
    }

    @PluginMethod
    fun acknowledge(call: PluginCall) {
        val store = context.refreshStore()
        if (store.getString("id", null) == call.getString("id")) store.edit { clear() }
        call.resolve()
    }
}
