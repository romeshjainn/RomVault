package com.vault.personal;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(SmsReaderPlugin.class);
        registerPlugin(ShareInboxPlugin.class);
        registerPlugin(AppInfoPlugin.class);
        registerPlugin(BiometricVaultPlugin.class);
        registerPlugin(WidgetBridgePlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(FileSaverPlugin.class);
        super.onCreate(savedInstanceState);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        EdgeToEdge.enable(this);
        getBridge().getWebView().setDownloadListener((url, agent, disposition, type, length) -> openDownload(url));
    }

    private void openDownload(String url) {
        Uri file = Uri.parse(url);
        if (!"https".equals(file.getScheme()) || !SmsReaderPlugin.isVaultPage(getBridge())) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, file));
        } catch (ActivityNotFoundException | SecurityException ignored) {}
    }
}
