package ch.mylvl.app;

import com.getcapacitor.BridgeActivity;

final class FlavorPlugins {

    private FlavorPlugins() {}

    static void register(BridgeActivity activity) {
        activity.registerPlugin(HealthConnectPlugin.class);
    }
}
