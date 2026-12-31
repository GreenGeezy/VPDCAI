package com.mastergrowbot.vpdcalculatorai;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenPlugin.class);
        super.onCreate(savedInstanceState);
        // Back closes a sheet or returns to the previous screen first; only then does the app leave the foreground.
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    WebView web = getBridge() == null ? null : getBridge().getWebView();
                    if (web == null) {
                        moveTaskToBack(true);
                        return;
                    }
                    web.evaluateJavascript("!!(window.VPDBack && window.VPDBack())", (used) -> {
                        if (!"true".equals(used)) moveTaskToBack(true);
                    });
                }
            }
        );
    }
}
