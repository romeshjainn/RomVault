package com.vault.personal;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.security.GeneralSecurityException;
import org.json.JSONException;

@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {

    @PluginMethod
    public void getStatus(PluginCall call) {
        run(call, (store) -> {});
    }

    @PluginMethod
    public void setOptions(PluginCall call) {
        run(call, (store) -> {
            store.setOptions(call.getBoolean("enabled", false), call.getBoolean("showAmounts", false));
            VaultWidget.refreshAll(getContext());
        });
    }

    @PluginMethod
    public void push(PluginCall call) {
        run(call, (store) -> {
            JSObject snapshot = call.getObject("snapshot", new JSObject());
            snapshot.put(WidgetStore.AT, System.currentTimeMillis());
            store.write(snapshot);
            VaultWidget.refreshAll(getContext());
        });
    }

    @PluginMethod
    public void clearSnapshot(PluginCall call) {
        run(call, (store) -> {
            store.deleteSnapshot();
            VaultWidget.refreshAll(getContext());
        });
    }

    private interface Task {
        void apply(WidgetStore store) throws GeneralSecurityException, IOException, JSONException;
    }

    private static JSObject status(WidgetStore store) {
        JSArray selected = new JSArray();
        for (String id : store.selected()) selected.put(id);
        JSObject status = new JSObject();
        status.put("enabled", store.isEnabled());
        status.put("showAmounts", store.showsAmounts());
        status.put("selected", selected);
        return status;
    }

    private void run(PluginCall call, Task task) {
        getBridge().executeOnMainThread(() -> {
            if (!SmsReaderPlugin.isVaultPage(getBridge())) {
                call.reject("Not available on this page", "forbidden");
                return;
            }
            getBridge().execute(() -> {
                try {
                    WidgetStore store = new WidgetStore(getContext());
                    task.apply(store);
                    call.resolve(status(store));
                } catch (GeneralSecurityException | IOException | JSONException | RuntimeException error) {
                    call.reject("Widgets could not be updated", "unavailable");
                }
            });
        });
    }
}
