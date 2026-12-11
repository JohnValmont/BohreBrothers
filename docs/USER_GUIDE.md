# User guide

For the people who use the console every day. Open the console at `/admin` (or install it: in Chrome on a phone, menu → "Add to Home screen").

What you see in the left menu depends on your role. If something in this guide is missing for you, your role does not allow it; ask the owner.

## Daily routine

1. **Dashboard**: today's sales, money in, EMIs due and overdue, follow-ups, low stock.
2. **Bell icon**: reminders created at 8:30 AM: EMIs due in 3 days, due today, overdue; follow-ups; service due; insurance renewals. Each has a link to the record.
3. **EMI & collections → Overdue**: call or WhatsApp each customer (the WhatsApp button fills in the message for you).
4. **Leads & follow-ups → Due today**: call, then press **Log call** and set the next follow-up date.
5. **Day close** (closing time): count the cash drawer note by note and press **Close the day**.

## Selling a vehicle

1. **Customer**: Customers → **Add customer**. Mobile number is required. Aadhaar and PAN are checked as you type (a mistyped Aadhaar fails its checksum) and stored encrypted; afterwards only the last 4 digits show. Owners and managers can press **Show full numbers** when really needed; that is recorded.
   - Faster: **Scan & OCR** → take a photo of the Aadhaar/PAN/RC → **Read on this device (free, private)** → check every field → **Create customer from this**.
2. **Bill**: Billing → **New bill**.
   - Pick the customer, then pick the vehicle from stock by chassis number. The price, HSN and GST rate fill in.
   - Add accessories with the quick buttons (helmet, insurance, registration, extended warranty…) or **Add line**.
   - Insurance and RTO lines are printed as "collected on behalf": no GST, not counted as your income.
   - Choose **Full payment / bank finance** or **In-house EMI**. For EMI, enter down payment, rate, flat or reducing, months and first due date; the schedule preview appears on the right.
   - Enter what the customer pays today.
   - **Save as draft** if not ready, or **Save & issue invoice**. Issuing gives the next invoice number, marks the vehicle sold, records the payment and creates the EMI schedule.
3. **Hand over**: on the invoice page use **PDF**, **Print**, **WhatsApp** or **Email**. The receipt for today's payment is under Payments.

Staff can prepare bills; issuing needs an accountant, manager or owner.

### Changing or cancelling a bill

- A draft can be edited or discarded freely.
- An issued bill can be **amended** with a reason. The number stays the same and the old version is kept in the history on the invoice page.
- **Cancel** returns the vehicle to stock and reverses the income. The number is never reused (GST requires an unbroken series).

### Quotations

Quotations → **New quotation** for a price on paper before the sale. Download the PDF and share it. When the customer agrees, create the bill.

## EMI collections

- **EMI & collections** shows Overdue, Due today, Upcoming, Defaulters and all Plans, with totals at the top.
- Open a plan → **Record EMI payment** → amount, date, mode, reference → **Save & print receipt**. The amount is applied to the oldest instalment first: late fee, then interest, then principal. Part payments and advance payments both work.
- Late fees are added automatically after the grace days set on the plan.
- **Foreclose loan** → choose the date and charge % → **Get settlement amount** → collect → the plan closes and future interest is waived.

## Stock

- **Inventory → Stock**: every vehicle with chassis, motor, battery and charger numbers, cost, age in stock ("slow" after 90 days). **Add vehicle** when stock arrives. **Reserve** holds a vehicle for a customer.
- **Sold-vehicle register**: search any sold vehicle by chassis, customer name, mobile, registration or invoice number; filter by dates; see margin per vehicle. **Excel** downloads the register.
- **Suppliers & purchases**: record a supplier bill and payments against it.

## Paperwork after the sale

**RTO, insurance, subsidy** has a tab for each. Update RTO status and the registration number when it comes, insurance policy number and expiry (renewal reminders use this), and subsidy claim status.

## Service

**Service & battery** → **New job** with the chassis number. Record the work, charges, battery health (State of Health %), and the next service date (a reminder goes out 3 days before). Completed paid jobs are added to income automatically.

## Money

- **Income & expenses**: everything posted automatically from bills and receipts, plus manual entries (rent, salary, electricity…). **Add entry** for a manual one; attach the bill photo.
- No internet? You can still add an entry: it is saved on the phone and syncs by itself when the connection is back. A yellow bar shows when you are offline.
- Automatic entries cannot be edited here; change the bill or receipt instead.
- Profit is shown after the cost of vehicles sold. Pick a date range, then **Excel** or **P&L PDF**.

### Owner's money (owner and accountant)

One page that answers "where is my money?":

- **Cash in hand and bank** are worked out from every receipt, expense entry, supplier payment and owner entry. Cash, and UPI/card/cheque/transfer/financer payouts, land in cash and bank respectively; in-house EMI is not money until the customer pays.
- **First time**: press **Owner entry → Opening balance** once for cash and once for bank, dated before your first entry in the app, so the balances match your drawer and passbook.
- **Owner entry** is for money that is not income or expense: capital you put in, money you take home (drawings: they do not reduce profit), and cash deposited in or withdrawn from the bank (a transfer).
- **Day close**: at closing time someone counts the drawer note by note. Managers and accountants count *blind*; they do not see what the book expects. The app records any shortage or excess and adjusts the cash book to match the drawer. The owner sees every difference on Owner's money and on Day close, and can **Reopen** a day to count again.
- **Cash & bank book**: every entry in and out of each account with the running balance, for any date range.
- **Spending vs budget**: set a monthly limit per expense category. Bars turn amber at 80 % and red above 100 %.
- **Monthly bills**: add rent, salaries, electricity and other fixed bills with their due day. Each month they show as upcoming, due soon, overdue or paid; **Pay** adds a normal expense entry you can edit later.
- **Who owes you / What you owe**: unpaid bill balances (including financer payouts still to come), the EMI book, and unpaid supplier bills, grouped by age.
- **GST estimate**: tax on your bills minus tax on purchase bills, per month. A planning figure; your CA files the return.
- **Suppliers & purchases → Pay** now asks the date and how you paid, so supplier payments show in the bank or cash book on the right day.

## Staff

**Staff & attendance**: mark attendance, see 14 days at a glance, commission earned per sale and **Mark paid** when you pay it (recorded as an expense). Owners add users and set roles here.

## Owner only

- **Settings & bill templates**: business details (GSTIN, PAN, bank, UPI, address, map), invoice prefix and terms, reminder settings. Bill templates: colours, logo, which columns and sections to show, with a live preview.
- **Backup & import**: backups run every night; **Back up now** for an extra one, download any backup, or a JSON snapshot of all data. **Import** customers, vehicles or income/expenses from Excel or CSV: **Download template**, fill it, **Check file**. Nothing is imported until every row is valid; rows already present are skipped.
- **Audit log**: who changed what and when, with before/after values.

## Search

The search box at the top finds customers (by name, mobile, or exact Aadhaar/PAN), vehicles (chassis, motor, battery, registration), invoices and leads.

## Website

The public site at `/en` (English) and `/hi` (Hindi) shows the catalogue from **Website catalogue**, an EMI calculator, the enquiry and test-ride form, map and WhatsApp button. Enquiries arrive in **Leads & follow-ups**.
