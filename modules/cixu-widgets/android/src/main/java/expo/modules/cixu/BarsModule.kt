package expo.modules.cixu

import android.app.UiModeManager
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.view.Window
import androidx.core.view.WindowCompat
import com.facebook.react.bridge.ReactContext
import com.facebook.react.interfaces.ExtraWindowEventListener
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The picture of a page goes on behind the buttons at the lower edge, so they are
 * dark by day and light at night. React Native looks after the upper edge only.
 */
class BarsModule : Module(), ExtraWindowEventListener {
  private var dark = false

  // Each panel has a window of its own.
  private val panels = mutableSetOf<Window>()
  private val context get() = appContext.reactContext as? ReactContext

  @Suppress("DEPRECATION")
  private fun paint(window: Window) {
    // Before Android 8 the buttons are always light, on a dark ground.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    window.navigationBarColor = Color.TRANSPARENT
    WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = !dark
  }

  private fun paintPage() {
    appContext.currentActivity?.window?.let(::paint)
  }

  override fun definition() = ModuleDefinition {
    Name("CixuBars")

    OnCreate {
      context?.let {
        val night = it.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        dark = night == Configuration.UI_MODE_NIGHT_YES
        it.addExtraWindowEventListener(this@BarsModule)
      }
    }

    AsyncFunction("setDark") { value: Boolean ->
      dark = value
      paintPage()
      panels.forEach(::paint)
    }.runOnQueue(Queues.MAIN)

    // Since Android 12 the system remembers this for the launch screen, which it
    // shows before the app can say anything.
    AsyncFunction("setScheme") { scheme: String ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        context?.getSystemService(UiModeManager::class.java)?.setApplicationNightMode(
          when (scheme) {
            "dark" -> UiModeManager.MODE_NIGHT_YES
            "light" -> UiModeManager.MODE_NIGHT_NO
            else -> UiModeManager.MODE_NIGHT_AUTO
          }
        )
      }
    }

    OnActivityEntersForeground { paintPage() }
    OnDestroy { context?.removeExtraWindowEventListener(this@BarsModule) }
  }

  override fun onExtraWindowCreate(window: Window) {
    panels += window
    paint(window)
  }

  override fun onExtraWindowDestroy(window: Window) {
    panels -= window
  }
}
