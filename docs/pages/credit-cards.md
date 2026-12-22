# Credit Cards — `/credit-cards`

**Purpose:** Manage credit cards, limits, statements and upcoming bills.
**Source:** `credit-cards-view.tsx` (229), `lib/card-bills.ts` (279), `lib/credit-cards.ts` **[V/I]**.

## Current functionality
- Model: nickname, bank, holder, number, expiry, cvv, network, tier, contactless, creditLimit, outstanding, availableCredit, minimumDue, statementDay, dueDay, `statements[]` (statementDate, dueDate, amount, paidOn), autopay + `autopayAccountId`, rewards, annualFee, notes, balance history **[V]**.
- Carousel, details, form sheet, **BillList** (also on dashboard), bill form, mark paid, utilization meter, card usage, secret fields **[V names]**.
- Bill urgency: overdue / warning (`billUrgency`) **[V]**. Reminder settings in `/settings/reminders` (days before, hour) **[V types]**.
- OCR scan to prefill (`card-scan-step`) **[V names]**.

## Strengths
Best-modelled module: statements, urgency, autopay link, reminders, utilization.

## Problems
Bills live both here and as reminders in `/notes/dates`; autopay account link isn't navigable from the account page.

## Missing
Payment history timeline, reward expiry date, link to the card's online-banking password.

## Recommendations
Add related passwords/contacts via `links`; show "paid vs due" history from `statements`; unify bill list label across pages.

## Visual
Utilization meter: neutral below 30%, warning from 30%, destructive from 60% (`utilizationTone` in `lib/credit-cards.ts`) **[V]**.

## Mobile
Bill actions need ≥44px; native notifications are Android only.

## Priority / complexity
P2 · S–M.
