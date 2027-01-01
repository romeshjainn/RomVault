package com.vault.personal;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class BalancesWidget extends VaultWidget {

    private static final int ROW_DP = 40;
    private static final int FRAME_DP = 24;
    private static final int LINE_DP = 18;
    private static final int DEFAULT_HEIGHT_DP = 180;

    @Override
    String kind() {
        return WidgetStore.BALANCES;
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int widgetId, Bundle options) {
        draw(context, kind(), new int[] { widgetId });
    }

    static RemoteViews render(Context context, AppWidgetManager manager, WidgetStore store, JSONObject snapshot, int widgetId) {
        List<JSONObject> accounts = items(snapshot, WidgetStore.ACCOUNTS);
        List<JSONObject> cards = dueFirst(items(snapshot, WidgetStore.CARDS));
        int total = accounts.size() + cards.size();

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_balances);
        views.removeAllViews(R.id.widget_rows);
        views.setOnClickPendingIntent(android.R.id.background, open(context, widgetId, null));
        if (total == 0) {
            int message = !store.isEnabled() ? R.string.widget_off : snapshot == null ? R.string.widget_open : R.string.widget_balances_empty;
            show(views, R.id.widget_message, context.getString(message));
            show(views, R.id.widget_updated, "");
            show(views, R.id.widget_more, "");
            return views;
        }

        boolean amounts = false;
        for (JSONObject item : accounts) amounts |= item.has("amount");
        for (JSONObject item : cards) amounts |= item.has("used");
        show(views, R.id.widget_message, amounts ? "" : context.getString(R.string.widget_balances_hidden));
        show(views, R.id.widget_updated, stale(snapshot) ? context.getString(R.string.widget_stale) : "");

        int fits = rowsThatFit(context, manager.getAppWidgetOptions(widgetId), amounts, total);
        int accountRows = Math.min(accounts.size(), Math.max(fits - cards.size(), (fits + 1) / 2));
        int cardRows = Math.min(cards.size(), fits - accountRows);
        for (JSONObject item : accounts.subList(0, accountRows)) views.addView(R.id.widget_rows, row(context, widgetId, item, false));
        for (JSONObject item : cards.subList(0, cardRows)) views.addView(R.id.widget_rows, row(context, widgetId, item, true));

        int hidden = total - accountRows - cardRows;
        show(views, R.id.widget_more, hidden == 0 ? "" : context.getResources().getQuantityString(R.plurals.widget_more, hidden, hidden));
        return views;
    }

    private static RemoteViews row(Context context, int widgetId, JSONObject item, boolean card) {
        RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_balances_row);
        String last4 = item.optString("last4");
        String label = item.optString("label");
        String due = card && item.optString("state").equals("due") ? due(context, item) : "";
        String value = item.optString(card ? "used" : "amount");
        String limit = item.optString("limit");
        String usage = limit.isEmpty() ? context.getString(R.string.widget_used) : context.getString(R.string.widget_used_of, limit);

        show(row, R.id.row_label, last4.isEmpty() ? label : label + " ·· " + last4);
        show(row, R.id.row_due, due);
        show(row, R.id.row_detail, due.isEmpty() ? item.optString("bank") : "");
        show(row, R.id.row_amount, value.isEmpty() ? context.getString(R.string.widget_hidden) : value);
        show(row, R.id.row_usage, card && !value.isEmpty() ? usage : "");
        row.setOnClickPendingIntent(R.id.row, open(context, widgetId, itemUri(card, item.optString("id"))));
        return row;
    }

    private static String due(Context context, JSONObject item) {
        String iso = item.optString("dueOn");
        String date = day(iso);
        if (date == null) return "";
        boolean autopay = item.optString("autopay").equals("true");
        int days = (int) ChronoUnit.DAYS.between(LocalDate.now(), LocalDate.parse(iso));
        if (days == 0) return context.getString(autopay ? R.string.widget_autopay_today : R.string.widget_due_today);
        if (days > 0) return context.getResources().getQuantityString(autopay ? R.plurals.widget_autopay_in : R.plurals.widget_due_in, days, days);
        if (autopay) return context.getString(R.string.widget_was_due, date);
        return context.getResources().getQuantityString(R.plurals.widget_overdue_by, -days, -days);
    }

    private static int rowsThatFit(Context context, Bundle options, boolean amounts, int total) {
        Configuration config = context.getResources().getConfiguration();
        boolean landscape = config.orientation == Configuration.ORIENTATION_LANDSCAPE;
        int height = options.getInt(landscape ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        float scale = Math.max(1f, config.fontScale);
        float space = (height > 0 ? height : DEFAULT_HEIGHT_DP) - FRAME_DP - LINE_DP * scale * (amounts ? 1 : 2);
        float row = ROW_DP * scale;
        if (total * row <= space) return total;
        return Math.max(1, (int) ((space - LINE_DP * scale) / row));
    }

    private static List<JSONObject> items(JSONObject snapshot, String kind) {
        List<JSONObject> found = new ArrayList<>();
        JSONArray items = snapshot == null ? null : snapshot.optJSONArray(kind);
        for (int index = 0; items != null && index < items.length(); index++) {
            JSONObject item = items.optJSONObject(index);
            if (item != null) found.add(item);
        }
        return found;
    }

    private static List<JSONObject> dueFirst(List<JSONObject> cards) {
        List<JSONObject> sorted = new ArrayList<>(cards);
        sorted.sort((a, b) -> dueKey(a).compareTo(dueKey(b)));
        return sorted;
    }

    private static String dueKey(JSONObject card) {
        return card.optString("state").equals("due") ? card.optString("dueOn") : "9999-12-31";
    }

    private static PendingIntent open(Context context, int widgetId, Uri uri) {
        Intent intent = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (uri != null) intent.setAction(Intent.ACTION_VIEW).setData(uri);
        return PendingIntent.getActivity(context, widgetId, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
