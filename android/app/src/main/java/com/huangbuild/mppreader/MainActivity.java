package com.huangbuild.mppreader;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MppParserPlugin.class);
        super.onCreate(savedInstanceState);
        MppParserPlugin.handleIncomingIntent(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        MppParserPlugin.handleIncomingIntent(this, intent);
    }
}
