package app.khata;

import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.text.format.DateFormat;
import android.util.Log;
import android.view.View;
import android.webkit.CookieManager;
import android.widget.RemoteViews;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Date;
import org.json.JSONObject;

/** What was spent today and this month, on the home screen. The site works the sums out; this only shows them. */
public class Widget extends AppWidgetProvider {
  private static final int NOW = 11, OFTEN = 12;

  static ComponentName name(Context c) { return new ComponentName(c, Widget.class); }
  private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("widget", Context.MODE_PRIVATE); }
  private static boolean placed(Context c) {
    AppWidgetManager m = AppWidgetManager.getInstance(c);
    return m != null && m.getAppWidgetIds(name(c)).length > 0;
  }

  @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c); refresh(c, 0); }
  @Override public void onDisabled(Context c) {
    JobScheduler s = c.getSystemService(JobScheduler.class);
    s.cancel(NOW); s.cancel(OFTEN);
    prefs(c).edit().clear().apply();
  }

  /** Asks the site for new sums, if the widget is on the home screen. */
  static void refresh(Context c, long wait) {
    if (!placed(c)) return;
    JobScheduler s = c.getSystemService(JobScheduler.class);
    ComponentName job = new ComponentName(c, Fetch.class);
    s.schedule(new JobInfo.Builder(NOW, job).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(wait).setPersisted(true).build());
    if (s.getPendingJob(OFTEN) == null) s.schedule(new JobInfo.Builder(OFTEN, job).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(30 * 60_000L).setPersisted(true).build());
  }

  private static PendingIntent open(Context c, boolean add) {
    Intent i = new Intent(c, Main.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    if (add) i.setAction("app.khata.ADD");
    return PendingIntent.getActivity(c, add ? 1 : 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }

  static void draw(Context c) {
    SharedPreferences p = prefs(c);
    RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
    String say = p.getBoolean("out", false) ? c.getString(R.string.widget_sign_in) : p.contains("today") ? null : c.getString(R.string.widget_wait);
    v.setViewVisibility(R.id.say, say == null ? View.GONE : View.VISIBLE);
    v.setViewVisibility(R.id.sums, say == null ? View.VISIBLE : View.GONE);
    if (say != null) v.setTextViewText(R.id.say, say);
    else {
      for (Object[] t : new Object[][] {{R.id.today_name, "todayName"}, {R.id.today, "today"}, {R.id.month_name, "monthName"}, {R.id.month, "month"}}) v.setTextViewText((int) t[0], p.getString((String) t[1], ""));
      v.setTextViewText(R.id.when, c.getString(R.string.widget_when, DateFormat.getTimeFormat(c).format(new Date(p.getLong("at", 0)))));
    }
    v.setOnClickPendingIntent(R.id.widget, open(c, false));
    v.setOnClickPendingIntent(R.id.add, open(c, true));
    AppWidgetManager.getInstance(c).updateAppWidget(name(c), v);
  }

  public static class Fetch extends JobService {
    @Override public boolean onStartJob(JobParameters p) {
      // The app's own sign-in is used, so signing out empties the widget too.
      String site = getString(R.string.site), cookie = CookieManager.getInstance().getCookie(site);
      new Thread(() -> { fetch(site, cookie); draw(this); jobFinished(p, false); }).start();
      return true;
    }
    @Override public boolean onStopJob(JobParameters p) { return false; }

    private void fetch(String site, String cookie) {
      SharedPreferences.Editor e = prefs(this).edit();
      HttpURLConnection h = null;
      try {
        h = (HttpURLConnection) new URL(site + "/api/widget").openConnection();
        h.setConnectTimeout(20_000); h.setReadTimeout(30_000);
        h.setInstanceFollowRedirects(false);
        if (cookie != null) h.setRequestProperty("Cookie", cookie);
        int code = h.getResponseCode();
        if (code == 401) { e.clear().putBoolean("out", true).apply(); return; }
        if (code != 200) return; // the last sums stay, with their time
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (InputStream in = h.getInputStream()) { byte[] b = new byte[4096]; for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n); }
        JSONObject j = new JSONObject(out.toString("UTF-8"));
        for (String k : new String[] {"todayName", "today", "monthName", "month"}) e.putString(k, j.getString(k));
        e.putBoolean("out", false).putLong("at", System.currentTimeMillis()).apply();
        Log.i("Khata", "widget is up to date");
      } catch (Exception x) {
        Log.w("Khata", "widget waits: " + x.getClass().getSimpleName());
      } finally { if (h != null) h.disconnect(); }
    }
  }
}
