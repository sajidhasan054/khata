package app.khata;

import android.Manifest;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.util.Log;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Sends bKash's payment messages to the site. The phone's own inbox is the queue: each run looks for the ones not sent
 * yet, so a message that arrives while the phone is offline, or while the maker's battery saver holds this app back, goes later.
 */
public class Sms extends JobService {
  private static final long DAY = 86_400_000L;
  private static final int NOW = 1, DAILY = 2, BATCH = 40;

  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("sms", MODE_PRIVATE); }
  static boolean allowed(Context c) { return c.checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED; }
  static boolean ready(Context c) { return prefs(c).contains("key") && allowed(c); }

  /** The system says a message came. Which one is read from the inbox, a few seconds later. */
  public static class Arrived extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { if (ready(c)) soon(c, 5_000); }
  }

  private static JobInfo.Builder job(Context c, int id) {
    return new JobInfo.Builder(id, new ComponentName(c, Sms.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true);
  }
  private static void soon(Context c, long wait) {
    c.getSystemService(JobScheduler.class).schedule(job(c, NOW).setMinimumLatency(wait).setBackoffCriteria(60_000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).build());
  }
  static void start(Context c) {
    if (!ready(c)) return;
    if (!running) soon(c, 0); // scheduling it again would stop the one at work
    JobScheduler s = c.getSystemService(JobScheduler.class);
    if (s.getPendingJob(DAILY) == null) s.schedule(job(c, DAILY).setPeriodic(DAY / 4).build());
  }
  static void stop(Context c) {
    JobScheduler s = c.getSystemService(JobScheduler.class);
    s.cancel(NOW); s.cancel(DAILY);
    prefs(c).edit().clear().apply();
  }
  static String status(Context c) {
    SharedPreferences p = prefs(c);
    try {
      return new JSONObject().put("on", p.contains("key")).put("allowed", allowed(c)).put("asked", p.getBoolean("asked", false))
        .put("waiting", ready(c) ? unsent(c).size() : 0).put("error", p.getString("error", "")).toString();
    } catch (JSONException e) { throw new IllegalStateException(e); }
  }

  private static final Pattern PAYMENT = Pattern.compile("TrxID\\s*:?\\s*[A-Z0-9]{8,12}\\b", Pattern.CASE_INSENSITIVE);
  private static final Pattern CODE = Pattern.compile("\\bOTP\\b|one[- ]time|(?:verification|security|login) code|\\bcode is\\b", Pattern.CASE_INSENSITIVE);

  private static class Message { String id, body; long at; }

  /** bKash's payment messages of the last 30 days that were not sent yet, oldest first. Codes and offers never leave the phone. */
  private static List<Message> unsent(Context c) {
    Set<String> sent = prefs(c).getStringSet("sent", new HashSet<>());
    List<Message> out = new ArrayList<>();
    String[] args = {String.valueOf(System.currentTimeMillis() - 30 * DAY)};
    try (Cursor q = c.getContentResolver().query(Uri.parse("content://sms/inbox"), new String[] {"_id", "body", "date"}, "address like '%bkash%' and body like '%TrxID%' and date > ?", args, "date")) {
      while (q != null && q.moveToNext()) {
        Message m = new Message();
        m.id = q.getString(0); m.body = q.getString(1); m.at = q.getLong(2);
        if (!sent.contains(m.id) && PAYMENT.matcher(m.body).find() && !CODE.matcher(m.body).find()) out.add(m);
      }
    }
    return out;
  }

  static volatile Runnable changed; // the open window, if there is one
  private static volatile boolean running;
  private volatile boolean stopped;
  @Override public boolean onStartJob(JobParameters p) {
    if (!ready(this)) return false;
    running = true;
    new Thread(() -> { boolean done = send(); running = false; jobFinished(p, !done); Runnable r = changed; if (r != null) r.run(); }).start();
    return true;
  }
  @Override public boolean onStopJob(JobParameters p) { stopped = true; return true; }

  /** True when there is nothing left to try again for. */
  private boolean send() {
    synchronized (Sms.class) {
      SharedPreferences p = prefs(this);
      try {
        for (List<Message> todo = unsent(this); !todo.isEmpty() && !stopped; todo = unsent(this)) {
          List<Message> some = todo.subList(0, Math.min(BATCH, todo.size()));
          int code = post(p.getString("key", ""), some);
          Log.i("Khata", "sent " + some.size() + " bKash messages: " + code);
          if (code == 401) { p.edit().putString("error", "key").apply(); return true; }
          if (code != 200) { p.edit().putString("error", "offline").apply(); return false; }
          if (!p.contains("key")) return true; // turned off meanwhile
          Set<String> sent = new HashSet<>(p.getStringSet("sent", new HashSet<>()));
          for (Message m : some) sent.add(m.id);
          p.edit().putStringSet("sent", sent).putString("error", "").apply();
          Widget.refresh(this, 0);
        }
        return !stopped;
      } catch (Exception e) {
        Log.w("Khata", "bKash messages wait: " + e.getClass().getSimpleName());
        p.edit().putString("error", "offline").apply();
        return false;
      }
    }
  }

  private int post(String key, List<Message> some) throws Exception {
    JSONArray list = new JSONArray();
    for (Message m : some) list.put(new JSONObject().put("body", m.body).put("receivedAt", Instant.ofEpochMilli(m.at).toString()));
    HttpURLConnection h = (HttpURLConnection) new URL(getString(R.string.site) + "/api/ingest").openConnection();
    try {
      h.setConnectTimeout(20_000); h.setReadTimeout(60_000);
      h.setInstanceFollowRedirects(false); // the key goes to our site only
      h.setRequestMethod("POST"); h.setDoOutput(true);
      h.setRequestProperty("Content-Type", "application/json");
      h.setRequestProperty("Authorization", "Bearer " + key);
      try (OutputStream o = h.getOutputStream()) { o.write(new JSONObject().put("messages", list).toString().getBytes(StandardCharsets.UTF_8)); }
      return h.getResponseCode();
    } finally { h.disconnect(); }
  }
}
