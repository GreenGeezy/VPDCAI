package com.mastergrowbot.vpdcalculatorai;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Streams the phone's own light sensor, in lux. Needs no permission and reads nothing else. */
@CapacitorPlugin(name = "LightMeter")
public class LightMeterPlugin extends Plugin implements SensorEventListener {

    private SensorManager manager;
    private boolean running = false;

    @PluginMethod
    public void start(PluginCall call) {
        if (manager == null) manager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        Sensor sensor = manager == null ? null : manager.getDefaultSensor(Sensor.TYPE_LIGHT);
        JSObject result = new JSObject();
        if (sensor == null) {
            result.put("ok", false);
            call.resolve(result);
            return;
        }
        if (!running) running = manager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_UI);
        result.put("ok", running);
        result.put("max", sensor.getMaximumRange());
        call.resolve(result);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        release();
        call.resolve();
    }

    private void release() {
        if (running && manager != null) manager.unregisterListener(this);
        running = false;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        JSObject data = new JSObject();
        data.put("lux", event.values[0]);
        notifyListeners("lux", data);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    @Override
    protected void handleOnPause() {
        release();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        release();
        super.handleOnDestroy();
    }
}
