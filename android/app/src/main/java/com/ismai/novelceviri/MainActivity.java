package com.ismai.novelceviri;

import android.content.Intent;
import android.os.Bundle;
import android.view.KeyEvent;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Uygulama son uygulamalar ekranından yeniden açılınca Android eski "Birlikte aç" isteğini tekrar gönderir;
        // dosya ikinci kez açılmasın (okuma izni de çoktan bitmiş olabilir).
        Intent intent = getIntent();
        boolean isRelaunch = savedInstanceState != null
            || (intent != null && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0);
        if (isRelaunch && intent != null && Intent.ACTION_VIEW.equals(intent.getAction())) {
            setIntent(new Intent(Intent.ACTION_MAIN));
        }
        registerPlugin(ReadAloudPlugin.class);
        registerPlugin(VolumeKeysPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        PluginHandle handle = getBridge() == null ? null : getBridge().getPlugin("VolumeKeys");
        boolean used = handle != null && handle.getInstance() instanceof VolumeKeysPlugin
            && ((VolumeKeysPlugin) handle.getInstance()).handle(event);
        return used || super.dispatchKeyEvent(event);
    }
}
