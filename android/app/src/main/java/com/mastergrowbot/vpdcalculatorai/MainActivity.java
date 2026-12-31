package com.mastergrowbot.vpdcalculatorai;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // The opening logo never stays longer than this, whatever the page does.
    private static final long SPLASH_LIMIT_MS = 3000;
    private volatile boolean firstScreenDrawn = false;

    /** Called by ScreenPlugin once the first real screen is ready to show. */
    void onFirstScreenDrawn() {
        firstScreenDrawn = true;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        final long start = SystemClock.uptimeMillis();
        SplashScreen.installSplashScreen(this).setKeepOnScreenCondition(
            () -> !firstScreenDrawn && SystemClock.uptimeMillis() - start < SPLASH_LIMIT_MS
        );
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
