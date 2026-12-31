package ch.mylvl.app

import android.os.Bundle
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** Shown by Health Connect behind "privacy policy". Must match the published policy before any store release. */
class HealthPrivacyActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val margin = (20 * resources.displayMetrics.density).toInt()
        val text = TextView(this).apply {
            setText(R.string.health_privacy)
            textSize = 16f
            setTextIsSelectable(true)
        }
        val page = ScrollView(this).apply { addView(text) }
        ViewCompat.setOnApplyWindowInsetsListener(page) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(margin + bars.left, margin + bars.top, margin + bars.right, margin + bars.bottom)
            insets
        }
        setContentView(page)
    }
}
