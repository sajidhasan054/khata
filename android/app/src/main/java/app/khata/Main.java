package app.khata;

import android.Manifest;
import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/** The website in its own window. Everything it shows and stores comes from the site itself. */
public class Main extends Activity {
  private WebView web;

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    web = new WebView(this);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setSupportMultipleWindows(false);
    web.setWebChromeClient(new WebChromeClient());
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (u.toString().startsWith(site() + "/")) return false;
        // Anything else belongs in the phone's own browser.
        if ("https".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { /* no browser */ }
        return true;
      }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
        // Only before the first successful visit: later the site opens offline by itself.
        if (!r.isForMainFrame()) return;
        Log.w("Khata", "page failed: " + e.getErrorCode() + " " + e.getDescription());
        v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><meta http-equiv=refresh content='5;url=" + site() + "/'><body style='font:18px sans-serif;padding:32px;background:#9e1b32;color:#fff'><p>Khata needs the internet the first time it opens. It keeps trying by itself.</p><p><a style='color:#fff' href='" + site() + "/'>Try again</a></p>", "text/html", "utf-8", null);
      }
    });
    // Only our own site is ever opened in this window, so only it can use this.
    web.addJavascriptInterface(new Phone(), "KhataPhone");
    FrameLayout frame = new FrameLayout(this);
    frame.setBackgroundColor(Color.parseColor("#9e1b32"));
    frame.addView(web);
    // Keep clear of the status bar, the navigation bar and the keyboard.
    frame.setOnApplyWindowInsetsListener((v, i) -> {
      if (Build.VERSION.SDK_INT >= 30) {
        android.graphics.Insets b = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        v.setPadding(b.left, b.top, b.right, b.bottom);
        return WindowInsets.CONSUMED;
      }
      v.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(), i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
      return i.consumeSystemWindowInsets();
    });
    setContentView(frame);
    if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::back);
    if (saved == null || web.restoreState(saved) == null) web.loadUrl(site() + "/" + (adding(getIntent()) ? "#add" : ""));
  }

  /** The widget's plus button. */
  private static boolean adding(Intent i) { return i != null && "app.khata.ADD".equals(i.getAction()); }
  @Override protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    if (adding(i)) web.evaluateJavascript("location.hash = 'add'", null);
  }

  private String site() { return getString(R.string.site); }

  /** What the site's Setup page can ask of the phone. */
  private class Phone {
    @JavascriptInterface public void connect(String key) {
      Sms.prefs(Main.this).edit().clear().putString("key", key).apply();
      runOnUiThread(() -> requestPermissions(new String[] {Manifest.permission.READ_SMS, Manifest.permission.RECEIVE_SMS}, 1));
    }
    @JavascriptInterface public void stop() { Sms.stop(Main.this); tell(); }
    @JavascriptInterface public void settings() {
      startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
    }
    /** Asks the phone to put the widget on the home screen. False when this phone wants it done by hand. */
    @JavascriptInterface public boolean widget() {
      AppWidgetManager m = AppWidgetManager.getInstance(Main.this);
      return m != null && m.isRequestPinAppWidgetSupported() && m.requestPinAppWidget(Widget.name(Main.this), null, null);
    }
    @JavascriptInterface public String status() { return Sms.status(Main.this); }
  }
  private void tell() { runOnUiThread(() -> web.evaluateJavascript("dispatchEvent(new Event('khata-phone'))", null)); }
  @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
    super.onRequestPermissionsResult(code, names, results);
    Sms.prefs(this).edit().putBoolean("asked", true).apply();
    Sms.start(this);
    tell();
  }

  private void back() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }
  @Override public void onBackPressed() { back(); }
  @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
  @Override protected void onResume() { super.onResume(); web.onResume(); Sms.changed = this::tell; Sms.start(this); tell(); }
  @Override protected void onPause() { Sms.changed = null; web.onPause(); CookieManager.getInstance().flush(); Widget.refresh(this, 1_000); super.onPause(); }
}
