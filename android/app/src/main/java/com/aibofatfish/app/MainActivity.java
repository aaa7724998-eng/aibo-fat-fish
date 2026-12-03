package com.aibofatfish.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FishHealthConnectPlugin.class);
        registerPlugin(FishBackgroundPlugin.class);
        registerPlugin(FishUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
