package com.ismai.novelceviri;

import android.view.KeyEvent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Ses tuşlarıyla sayfa çevirme. Tuşlar sadece uygulama istediği sürece (okuma ekranında) yakalanır. */
@CapacitorPlugin(name = "VolumeKeys")
public class VolumeKeysPlugin extends Plugin {

    private volatile boolean capturing;

    /** { on } */
    @PluginMethod
    public void capture(PluginCall call) {
        capturing = Boolean.TRUE.equals(call.getBoolean("on", false));
        call.resolve();
    }

    /** Tuş kullanıldıysa true: telefonun sesi değişmez. Basılı tutmak sayfaları peş peşe çevirmez. */
    boolean handle(KeyEvent event) {
        int code = event.getKeyCode();
        boolean isVolume = code == KeyEvent.KEYCODE_VOLUME_DOWN || code == KeyEvent.KEYCODE_VOLUME_UP;
        if (!capturing || !isVolume) return false;
        if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
            notifyListeners("press", new JSObject().put("direction", code == KeyEvent.KEYCODE_VOLUME_DOWN ? "next" : "prev"));
        }
        return true;
    }
}
