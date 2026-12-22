package com.vault.personal;

import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppInfo")
public class AppInfoPlugin extends Plugin {

    private static final String RETRY_PATH = "/vault-retry";

    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        if (!RETRY_PATH.equals(url.getPath()) || !getBridge().getHost().equals(url.getHost())) return null;
        getBridge().reload();
        return true;
    }

    @PluginMethod
    public void getInfo(PluginCall call) {
        JSObject info = new JSObject();
        info.put("version", BuildConfig.VERSION_NAME);
        info.put("build", BuildConfig.VERSION_CODE);
        info.put("nativeApi", BuildConfig.NATIVE_API);
        info.put("builtAt", BuildConfig.BUILT_AT);
        call.resolve(info);
    }
}
