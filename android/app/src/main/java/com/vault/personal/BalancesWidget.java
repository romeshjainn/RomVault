package com.vault.personal;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

public class BalancesWidget extends VaultWidget {

    private static final int FRAME_DP = 24;
    private static final int TILES_DP = 66;
    private static final int PAIR_DP = 54;
    private static final int CARD_DP = 71;
    private static final int PLAIN_CARD_DP = 40;
    private static final int HEADER_DP = 60;
    private static final int ACCOUNT_DP = 48;
    private static final int CARD_PADDING_DP = 7;
    private static final int STRETCH_DP = 16;
    private static final int NARROW_DP = 300;
    private static final int FOOTER_DP = 18;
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
        String cardTotal = snapshot == null ? "" : snapshot.optString(WidgetStore.CARD_TOTAL);
        String message = total.isEmpty() && cardTotal.isEmpty() ? message(context, store, snapshot, accounts, cards) : "";

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_balances);
        views.removeAllViews(R.id.widget_accounts);
        views.removeAllViews(R.id.widget_cards);
        views.setOnClickPendingIntent(android.R.id.background, open(context, widgetId, null));
        views.setViewVisibility(R.id.widget_banner, message.isEmpty() ? View.GONE : View.VISIBLE);
        views.setTextViewText(R.id.widget_message, message);
        views.setViewVisibility(R.id.widget_bank_tile, total.isEmpty() ? View.GONE : View.VISIBLE);
        views.setTextViewText(R.id.widget_total, total);
        views.setViewVisibility(R.id.widget_card_tile, cardTotal.isEmpty() ? View.GONE : View.VISIBLE);
        views.setTextViewText(R.id.widget_card_total, cardTotal);

        float scale = Math.max(1f, context.getResources().getConfiguration().fontScale);
        Bundle options = manager.getAppWidgetOptions(widgetId);
        float space = (height(context, options) - FRAME_DP) / scale - TILES_DP - FOOTER_DP;
        boolean narrow = narrow(context, options);
        int perRow = narrow ? 1 : 2;
        int cardHeight = cardTotal.isEmpty() ? PLAIN_CARD_DP : CARD_DP;
        boolean cardFirst = !cards.isEmpty() && cards.get(0).optString("state").equals("due") && space < PAIR_DP + cardHeight;
        int[] rows = fit((accounts.size() + perRow - 1) / perRow, cards.size(), cardHeight, cardFirst, space);
        int shown = Math.min(accounts.size(), rows[0] * perRow);
        float left = space - rows[0] * PAIR_DP - rows[1] * cardHeight;
        float stretch = Math.max(0, Math.min(STRETCH_DP, left / (1 + rows[0] + rows[1])));
        stretchTo(views, R.id.widget_header, HEADER_DP + stretch);

        for (int index = 0; index < shown; index += perRow) {
            RemoteViews pair = new RemoteViews(context.getPackageName(), R.layout.widget_balances_pair);
            pair.addView(R.id.pair_start, account(context, widgetId, accounts.get(index)));
            stretchTo(pair, R.id.pair, ACCOUNT_DP + stretch);
            boolean both = !narrow && index + 1 < shown;
            pair.setViewVisibility(R.id.pair_end, both ? View.VISIBLE : View.GONE);
            pair.setViewVisibility(R.id.pair_gap, both ? View.VISIBLE : View.GONE);
            if (both) pair.addView(R.id.pair_end, account(context, widgetId, accounts.get(index + 1)));
            views.addView(R.id.widget_accounts, pair);
        }
        for (JSONObject item : cards.subList(0, rows[1])) views.addView(R.id.widget_cards, card(context, widgetId, item, narrow, stretch));

        int hidden = accounts.size() - shown + cards.size() - rows[1];
        show(views, R.id.widget_more, hidden == 0 ? "" : context.getResources().getQuantityString(R.plurals.widget_more, hidden, hidden));
        show(views, R.id.widget_updated, updated(context, snapshot, accounts));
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
        String amount = item.optString("amount");
        row.setInt(R.id.row_badge, "setColorFilter", brandColor(context, item));
        row.setTextViewText(R.id.row_mark, item.optString("mark"));
        show(row, R.id.row_label, item.optString("label"));
        show(row, R.id.row_amount, amount.isEmpty() ? "·· " + item.optString("last4") : amount);
        row.setOnClickPendingIntent(R.id.row, open(context, widgetId, itemUri(false, item.optString("id"))));
        return row;
    }

    private static int brandColor(Context context, JSONObject item) {
        switch (item.optString("brand")) {
            case "hdfc": return context.getColor(R.color.widget_brand_blue);
            case "sbi": return context.getColor(R.color.widget_brand_sky);
            case "icici":
            case "bob": return context.getColor(R.color.widget_brand_orange);
            case "axis":
            case "indusind": return context.getColor(R.color.widget_brand_magenta);
            case "kotak": return context.getColor(R.color.widget_brand_red);
            case "au":
            case "pnb": return context.getColor(R.color.widget_brand_amber);
            case "yes":
            case "union": return context.getColor(R.color.widget_brand_indigo);
            case "idfc": return context.getColor(R.color.widget_brand_plum);
            case "canara":
            case "federal": return context.getColor(R.color.widget_brand_cyan);
            case "idbi": return context.getColor(R.color.widget_brand_green);
            default: return context.getColor(R.color.widget_brand_slate);
        }
    }

    private static RemoteViews card(Context context, int widgetId, JSONObject item, boolean narrow, float stretch) {
        RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_balances_card);
        float density = context.getResources().getDisplayMetrics().density;
        int side = Math.round(10 * density);
        int edge = Math.round((CARD_PADDING_DP + stretch / 2) * density);
        row.setViewPadding(R.id.row, side, edge, side, edge);
        String used = item.optString("used");
        String limit = item.optString("limit");
        String percent = item.optString("percent");
        int color = brandColor(context, item);
        row.setInt(R.id.row_badge, "setColorFilter", color);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) row.setColorStateList(R.id.row_bar, "setProgressTintList", ColorStateList.valueOf(color));
        show(row, R.id.row_label, narrow ? item.optString("label") : label(item));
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

    private static boolean narrow(Context context, Bundle options) {
        boolean landscape = context.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        int width = options.getInt(landscape ? AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH : AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        return width > 0 && width < NARROW_DP;
    }

    private static void stretchTo(RemoteViews views, int id, float height) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) views.setViewLayoutHeight(id, height, TypedValue.COMPLEX_UNIT_DIP);
    }

    private static int[] fit(int pairs, int cards, int cardHeight, boolean cardFirst, float space) {
        int[] rows = { 0, 0 };
        if (cardFirst && space >= cardHeight) {
            rows[1]++;
            space -= cardHeight;
        }
        boolean added = true;
        while (added) {
            added = false;
            if (rows[0] < pairs && space >= PAIR_DP) {
                rows[0]++;
                space -= PAIR_DP;
                added = true;
            }
            if (rows[1] < cards && space >= cardHeight) {
                rows[1]++;
                space -= cardHeight;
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
