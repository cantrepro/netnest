package app.netnest.mobile

import androidx.core.content.FileProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ExportSharingTest {
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val authority = "${context.packageName}.fileprovider"

    @Test
    fun permitsFilesInExportCache() {
        val file = File(context.cacheDir, "exports/report.csv")
        val uri = FileProvider.getUriForFile(context, authority, file)
        assertEquals("content://$authority/exports/report.csv", uri.toString())
    }

    @Test(expected = IllegalArgumentException::class)
    fun excludesOtherCachedFiles() {
        FileProvider.getUriForFile(context, authority, File(context.cacheDir, "other.txt"))
    }
}
