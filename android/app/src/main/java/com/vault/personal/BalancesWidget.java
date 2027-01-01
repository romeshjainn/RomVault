package com.vault.personal;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class BalancesWidget extends VaultWidget {

    private static final int FRAME_DP = 32;
    private static final int TOTAL_DP = 62;
    private static final int TITLE_DP = 26;
    private static final int MESSAGE_DP = 20;
    private static final int ACCOUNT_DP = 32;
    private static final int DIVIDER_DP = 13;
    private static final int CARD_DP = 56;
    private static final int MORE_DP = 20;
    private static final int DEFAULT_HEIGHT_DP = 250;
    private static final int SOON_DAYS = 14;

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
        String total = snapshot == null ? "" : snapshot.optString(WidgetStore.TOTAL);
        String message = message(context, store, snapshot, accounts, cards);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_balances);
        views.removeAllViews(R.id.widget_accounts);
        views.removeAllViews(R.id.widget_cards);
        views.setOnClickPendingIntent(android.R.id.background, open(context, widgetId, null));
        show(views, R.id.widget_title, total.isEmpty() ? context.getString(R.string.widget_balances_name) : "");
        show(views, R.id.widget_total, total);
        show(views, R.id.widget_caption, total.isEmpty() ? "" : context.getString(R.string.widget_total));
        show(views, R.id.widget_updated, updated(context, snapshot, accounts));
        show(views, R.id.widget_message, message);

        float scale = Math.max(1f, context.getResources().getConfiguration().fontScale);
        float space = height(context, manager.getAppWidgetOptions(widgetId)) - FRAME_DP - scale * ((total.isEmpty() ? TITLE_DP : TOTAL_DP) + (message.isEmpty() ? 0 : MESSAGE_DP));
        int all = accounts.size() + cards.size();
        int[] rows = { accounts.size(), cards.size() };
        if (rowsHeight(rows[0], rows[1]) * scale > space) rows = fit(accounts.size(), cards.size(), space / scale - MORE_DP);

        for (JSONObject item : accounts.subList(0, rows[0])) views.addView(R.id.widget_accounts, account(context, widgetId, item));
        for (JSONObject item : cards.subList(0, rows[1])) views.addView(R.id.widget_cards, card(context, widgetId, item));
        views.setViewVisibility(R.id.widget_divider, rows[0] > 0 && rows[1] > 0 ? View.VISIBLE : View.GONE);
        int hidden = all - rows[0] - rows[1];
        show(views, R.id.widget_more, hidden == 0 ? "" : context.getResources().getQuantityString(R.plurals.widget_more, hidden, hidden));
        return views;
    }

    private static String message(Context context, WidgetStore store, JSONObject snapshot, List<JSONObject> accounts, List<JSONObject> cards) {
        if (!store.isEnabled()) return context.getString(R.string.widget_off);
        if (snapshot == null) return context.getString(R.string.widget_open);
        if (accounts.isEmpty() && cards.isEmpty()) return context.getString(R.string.widget_balances_empty);
        if (!store.showsAmounts()) return context.getString(R.string.widget_balances_hidden);
        for (JSONObject item : accounts) if (item.has("amount")) return "";
        for (JSONObject item : cards) if (item.has("used")) return "";
        return context.getString(R.string.widget_balances_load);
    }

    private static String updated(Context context, JSONObject snapshot, List<JSONObject> accounts) {
        if (stale(snapshot)) return context.getString(R.string.widget_stale);
        String latest = "";
        for (JSONObject item : accounts) if (item.optString("updatedOn").compareTo(latest) > 0) latest = item.optString("updatedOn");
        String date = day(latest);
        return date == null ? "" : context.getString(R.string.widget_updated, date);
    }

    private static RemoteViews account(Context context, int widgetId, JSONObject item) {
        RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_balances_row);
        show(row, R.id.row_label, label(item));
        show(row, R.id.row_amount, item.optString("amount"));
        row.setOnClickPendingIntent(R.id.row, open(context, widgetId, itemUri(false, item.optString("id"))));
        return row;
    }

    private static RemoteViews card(Context context, int widgetId, JSONObject item) {
        RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_balances_card);
        String used = item.optString("used");
        String limit = item.optString("limit");
        String percent = item.optString("percent");
        show(row, R.id.row_label, label(item));
        show(row, R.id.row_used, used.isEmpty() ? "" : context.getString(R.string.widget_used, used));
        show(row, R.id.row_limit, limit.isEmpty() ? "" : context.getString(R.string.widget_limit, limit));
        row.setViewVisibility(R.id.row_bar, percent.matches("[0-9]{1,3}") ? View.VISIBLE : View.GONE);
        if (percent.matches("[0-9]{1,3}")) row.setProgressBar(R.id.row_bar, 100, Integer.parseInt(percent), false);

        String due = item.optString("state").equals("due") ? due(context, item) : "";
        boolean autopay = item.optString("autopay").equals("true");
        int days = due.isEmpty() ? 0 : daysUntil(item.optString("dueOn"));
        boolean overdue = days < 0 && !autopay;
        boolean soon = !overdue && days <= SOON_DAYS;
        show(row, R.id.row_overdue, overdue ? due : "");
        show(row, R.id.row_soon, soon ? due : "");
        show(row, R.id.row_due, overdue || soon ? "" : due);
        row.setOnClickPendingIntent(R.id.row, open(context, widgetId, itemUri(true, item.optString("id"))));
        return row;
    }

    private static String label(JSONObject item) {
        String last4 = item.optString("last4");
        return last4.isEmpty() ? item.optString("label") : item.optString("label") + " ·· " + last4;
    }

    private static int daysUntil(String iso) {
        return (int) ChronoUnit.DAYS.between(LocalDate.now(), LocalDate.parse(iso));
    }

    private static String due(Context context, JSONObject item) {
        String iso = item.optString("dueOn");
        String date = day(iso);
        if (date == null) return "";
        boolean autopay = item.optString("autopay").equals("true");
        int days = daysUntil(iso);
        if (days == 0) return context.getString(autopay ? R.string.widget_autopay_today : R.string.widget_due_today);
        if (days > 0) return context.getResources().getQuantityString(autopay ? R.plurals.widget_autopay_in : R.plurals.widget_due_in, days, days);
        if (autopay) return context.getString(R.string.widget_was_due, date);
        return context.getResources().getQuantityString(R.plurals.widget_overdue_by, -days, -days);
    }

    private static int height(Context context, Bundle options) {
        boolean landscape = context.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        int height = options.getInt(landscape ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        return height > 0 ? height : DEFAULT_HEIGHT_DP;
    }

    private static int rowsHeight(int accounts, int cards) {
        return accounts * ACCOUNT_DP + cards * CARD_DP + (accounts > 0 && cards > 0 ? DIVIDER_DP : 0);
    }

    private static int[] fit(int accounts, int cards, float space) {
        int[] rows = { 0, 0 };
        boolean added = true;
        while (added) {
            added = false;
            if (rows[0] < accounts && rowsHeight(rows[0] + 1, rows[1]) <= space) {
                rows[0]++;
                added = true;
            }
            if (rows[1] < cards && rowsHeight(rows[0], rows[1] + 1) <= space) {
                rows[1]++;
                added = true;
            }
        }
        return rows;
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
