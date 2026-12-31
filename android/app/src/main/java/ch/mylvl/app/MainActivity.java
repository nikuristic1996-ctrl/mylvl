package ch.mylvl.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The "health" flavor adds the Health Connect plugin; the "core" flavor contains no health code at all.
        FlavorPlugins.register(this);
        // Capacitor's SystemBars plugin keeps env(safe-area-inset-*) correct for the edge-to-edge WebView.
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
    }
}
