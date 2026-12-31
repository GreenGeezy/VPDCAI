package com.mastergrowbot.vpdcalculatorai;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Colors the strips behind the status and navigation bars, so the lights-off view leaves no bright edge in a dark tent. */
@CapacitorPlugin(name = "VPDScreen")
public class ScreenPlugin extends Plugin {

    @PluginMethod
    public void background(PluginCall call) {
        final int color;
        try {
            color = Color.parseColor(call.getString("color", "#F6F5EC"));
        } catch (IllegalArgumentException e) {
            call.reject("Unknown color");
            return;
        }
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().setBackgroundDrawable(new ColorDrawable(color));
            getBridge().getWebView().setBackgroundColor(color);
            call.resolve();
        });
    }
}
