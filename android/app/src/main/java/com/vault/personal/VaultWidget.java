package com.vault.personal;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import org.json.JSONObject;

public abstract class VaultWidget extends AppWidgetProvider {

    private static final long STALE_MS = 7L * 24 * 60 * 60 * 1000;

    abstract String kind();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        draw(context, kind(), widgetIds);
    }

    @Override
    public void onDeleted(Context context, int[] widgetIds) {
        new WidgetStore(context).forget(widgetIds);
    }

    @Override
    public void onDisabled(Context context) {
        WidgetStore store = new WidgetStore(context);
        if (store.widgetCount() == 0) store.deleteSnapshot();
    }

    static void refreshAll(Context context) {
        WidgetStore store = new WidgetStore(context);
        draw(context, WidgetStore.ACCOUNTS, store.widgetIds(BankWidget.class));
        draw(context, WidgetStore.CARDS, store.widgetIds(CardWidget.class));
        draw(context, WidgetStore.BALANCES, store.widgetIds(BalancesWidget.class));
    }

    static void draw(Context context, String kind, int[] widgetIds) {
        if (widgetIds.length == 0) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        WidgetStore store = new WidgetStore(context);
        JSONObject snapshot = store.read();
        boolean balances = WidgetStore.BALANCES.equals(kind);
        for (int id : widgetIds) {
            manager.updateAppWidget(id, balances ? BalancesWidget.render(context, manager, store, snapshot, id) : render(context, store, snapshot, kind, id));
        }
    }

    private static RemoteViews render(Context context, WidgetStore store, JSONObject snapshot, String kind, int widgetId) {
        boolean card = WidgetStore.CARDS.equals(kind);
        JSONObject item = WidgetStore.find(snapshot, kind, store.itemFor(widgetId));
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_vault);
        views.setTextViewText(R.id.widget_title, context.getString(card ? R.string.widget_card_name : R.string.widget_bank_name));

        if (item != null) {
            String last4 = item.optString("last4");
            String bank = item.optString("bank");
            String updated = day(item.optString("updatedOn"));
            show(views, R.id.widget_label, item.optString("label"));
            show(views, R.id.widget_detail, last4.isEmpty() ? bank : bank + " ·· " + last4);
            show(views, R.id.widget_amount, amount(context, item, card));
            show(views, R.id.widget_due, card ? due(context, item) : "");
            show(views, R.id.widget_updated, stale(snapshot) ? context.getString(R.string.widget_stale) : updated == null ? "" : context.getString(R.string.widget_updated, updated));
        } else {
            show(views, R.id.widget_label, context.getString(R.string.app_name));
            show(views, R.id.widget_detail, context.getString(message(store, snapshot, card)));
            show(views, R.id.widget_amount, "");
            show(views, R.id.widget_due, "");
            show(views, R.id.widget_updated, "");
        }

        Intent intent = new Intent(context, snapshot != null && item == null ? WidgetConfigureActivity.class : MainActivity.class);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (item != null) intent.setAction(Intent.ACTION_VIEW).setData(itemUri(card, item.optString("id")));
        views.setOnClickPendingIntent(
            android.R.id.background,
            PendingIntent.getActivity(context, widgetId, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
        );
        return views;
    }

    static Uri itemUri(boolean card, String id) {
        return new Uri.Builder()
            .scheme("vault")
            .authority("widget")
            .appendPath(card ? "credit-cards" : "bank-accounts")
            .appendQueryParameter("id", id)
            .build();
    }

    static boolean stale(JSONObject snapshot) {
        long at = snapshot == null ? 0 : snapshot.optLong(WidgetStore.AT);
        return at > 0 && System.currentTimeMillis() - at > STALE_MS;
    }

    private static int message(WidgetStore store, JSONObject snapshot, boolean card) {
        if (!store.isEnabled()) return R.string.widget_off;
        if (snapshot == null) return R.string.widget_open;
        return card ? R.string.widget_choose_card : R.string.widget_choose_bank;
    }

    static void show(RemoteViews views, int id, String text) {
        views.setTextViewText(id, text);
        views.setViewVisibility(id, text.isEmpty() ? View.GONE : View.VISIBLE);
    }

    private static String amount(Context context, JSONObject item, boolean card) {
        String amount = item.optString("amount");
        if (!amount.isEmpty()) return amount;
        if (!card) return context.getString(R.string.widget_balance_hidden);
        String state = item.optString("state");
        if (state.equals("due")) return context.getString(R.string.widget_payment_due);
        return context.getString(state.equals("owed") ? R.string.widget_owed : R.string.widget_no_dues);
    }

    private static String due(Context context, JSONObject item) {
        String iso = item.optString("dueOn");
        String date = day(iso);
        if (date == null) return "";
        boolean past = iso.compareTo(LocalDate.now().toString()) < 0;
        if (item.optString("state").equals("due")) return context.getString(past ? R.string.widget_was_due : R.string.widget_due, date);
        return context.getString(past ? R.string.widget_last_due : R.string.widget_due_date, date);
    }

    static String day(String iso) {
        if (!iso.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) return null;
        return LocalDate.parse(iso).format(DateTimeFormatter.ofPattern("d MMM", Locale.ENGLISH));
    }
}
