package __PACKAGE__;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Challenge links (Capacitor plugin "OyunLink"). Copied by tools/aab.mjs into every Android app; do
 * not edit the generated copy under build/aab/. JS side: packages/core/src/challenge.ts. `share`
 * opens the system share sheet with a ready text and a link; `takeUrl` hands over, once, the link
 * the app was opened with (the app's own URL scheme: the applicationId, an intent filter that
 * tools/aab.mjs adds). Nothing is sent or stored.
 */
@CapacitorPlugin(name = "OyunLink")
public class LinkPlugin extends Plugin {

    private String pending = "";

    @Override
    public void load() {
        // Not when the system rebuilds the activity from recents: that intent's link was used already.
        Intent intent = getActivity().getIntent();
        if (intent != null && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) take(intent);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (take(intent)) getBridge().triggerWindowJSEvent("oyunlink");
    }

    private synchronized boolean take(Intent intent) {
        Uri data = intent == null || !Intent.ACTION_VIEW.equals(intent.getAction()) ? null : intent.getData();
        if (data == null || !getContext().getPackageName().equals(data.getScheme())) return false;
        pending = data.toString();
        return true;
    }

    @PluginMethod
    public synchronized void takeUrl(PluginCall call) {
        JSObject out = new JSObject();
        out.put("url", pending);
        pending = "";
        call.resolve(out);
    }

    @PluginMethod
    public void share(PluginCall call) {
        String text = call.getString("text", "");
        String url = call.getString("url", "");
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text + "\n" + url);
        try {
            getActivity().startActivity(Intent.createChooser(send, null));
            JSObject out = new JSObject();
            out.put("shared", true);
            call.resolve(out);
        } catch (RuntimeException e) {
            call.reject("no share sheet");
        }
    }
}
