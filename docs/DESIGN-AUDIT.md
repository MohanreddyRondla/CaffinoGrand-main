# Caffino Grand: design implementation audit (Phase 0)

Date: 2026-11-11. Source of truth: `designs/` (read-only, never modify).

## 1. Inventory

| File | What it is | Use in code |
|---|---|---|
| `1 - Foundations.html` | Colour, typography, spacing/radius/elevation, favicon spec (4 boards) | Tokens in `apps/web/src/app/globals.css` |
| `2 - Customer Website.html` | 35 boards: 24 screens + 7 feedback overlays + drawer (desktop, mobile, home tablet) | Phases 4–7 |
| `3 - Admin Dashboard.html` | 29 boards: 8 desktop screens, 4 mobile, 2 drawers, 15 toasts | Phase 8 |
| `Caffino Grand - All Screens.html` | All of the above on one canvas | Reference |
| `00 Foundations.pdf` … `04 Organisms.pdf` | Design-system pages (4/1/16/10/12 pages) | Component reference |
| `10 Customer Website.pdf` (28 pp), `40 Admin Dashboard.pdf` (33 pp) | PDF exports of the screens | Reference |
| `ChatGPT Image … 11_30_16/28/42/59 AM.png` | Original logos: G monogram, horizontal lockup, stacked badge, app icon | Copied (not moved) to `apps/web/public/brand/` |
| `Caffino Grand_ A Grand Dining Experience.png` | Original reference mockup | Reference only |

Notes:
- `01 Icons.pdf` holds one nearly empty page. The 58 icons exist in the Penpot file and in the HTML exports, and will be implemented as an SVG icon set in Phase 4.
- Logos are gold on transparent. Use them on deep green (`#173A2A`) or green backgrounds only. Scale them, never recolour or redraw them.

## 2. Design tokens (implemented)

- Brand: Forest Green `#3F7256`, Deep `#173A2A`, Secondary `#2B5A42`, Soft `#E4EEE8`; Gold `#FBD034`, Hover `#E6B91A`, Soft `#FEF5D2`.
- Neutrals: `#FFFFFF`, Warm White `#FFFDF8` (page background), Cream `#F6F1E9`, Border `#E5DFD4`, Grey `#8A8F89`, Charcoal Soft `#555A55`, Deep Charcoal `#292D29`.
- Status: success, warning, error and info, each with a background tint. Veg `#1E8E3E` and Non-veg `#B3261E` markers.
- Type: Playfair Display for Display 56, H1 44, H2 36 and H3 28; Inter for H4 22, body 18/16/14, label 13, caption 12, price 20/28 Bold and buttons 16 SemiBold.
- Spacing on an 8-point grid (4 and 12 for tight UI only). Radius 4/8/12/16/24/pill. Shadows sm/md/lg.
- Rule: never put white text on gold. Use charcoal on gold.

## 3. Reusable components (to build in Phase 4)

Atoms: Button (primary green, gold CTA, outline, ghost; sizes), Icon Button, Input / Phone input (+91), Textarea with counter, Select, Chip / Filter chip, Badge / Status pill (New, Preparing, Ready, Approval, Confirmed, Booked, Full…), Veg/Non-veg marker, Quantity stepper, Toggle, Radio card, OTP input (6 boxes), Breadcrumb.

Molecules: Food card (photo, name, description, price, Add to Cart, unavailable state), Category card, Service highlight, Info card, Testimonial, Time-slot pill (Available / Selected / Booked / Needs approval / Full), Date pill, Pickup-method card (Self pickup / Drive-in / Delivery "Coming soon"), Order-summary row, Stepper section header (numbered 1–5), Package card, KPI card, Table row, Toast/feedback overlay.

Organisms: Announcement bar, Navigation bar (with cart count, Login), Mobile app bar, Mobile menu drawer, Bottom tab bar, Footer, Order summary panel, Order-status timeline, WhatsApp floating button, Admin sidebar, Admin top bar ("Accepting orders" toggle, search, user), Admin drawers (Add menu item, New booking), Kanban order columns.

## 4. Customer workflows

1. **Browse**: Home → Menu (search, Veg/Non-veg, Available now, sort, categories) → Item Detail (portion required, add-ons, cooking note, quantity).
2. **Order (pickup only)**: Cart (collection method, coupon, subtotal, GST, packaging, discount) → Login with OTP if needed → Checkout (contact; Self pickup or Drive-in with vehicle number and car colour/model; ASAP or scheduled slot; Pay online or Pay at pickup; kitchen note) → Order Tracking (Placed → Accepted → Preparing → Ready → Picked up; "I've arrived" for drive-in once the order is ready).
3. **Table booking (hybrid)**: date (bookings open n days ahead) → guests (groups above n go to Party Hall) → slot (Available / Needs approval / Booked / Full) → seating preference → details → Confirmed (calendar, directions).
4. **Party hall (request-based)**: hall info and packages → event details (type, date, slot, guests, budget) → contact → Enquiry Sent. It is not a booking until the advance is paid.
5. **Login**: mobile number → Send OTP → 6-digit code with resend timer and "Change number".
6. **Contact**: details, map, directions, and a message form (500 characters).

## 5. Admin workflows

- **Overview**: KPIs (today's orders, revenue, table bookings, open enquiries), live orders, today's bookings, party enquiries.
- **Orders**: board New → Preparing → Ready → Picked up, with Accept/Reject, Mark ready, "Customer arrived · vehicle", Handed over, Pause new orders. Rejecting an order refunds online payments automatically.
- **Table bookings**: Today/Tomorrow/This week/Needs approval; Approve/Decline, Seat, Complete, No-show; slot capacity; walk-in or phone booking drawer.
- **Party hall**: enquiry pipeline New → Quotation sent → Confirmed / Lost; internal notes; Call/WhatsApp; Send quotation; "Mark as confirmed (advance received)".
- **Menu**: categories, items table (price, type, availability toggle), Add-item drawer.
- **Customers**: list (OTP-verified), Export CSV.
- **Reports**: date ranges, revenue, order count, AOV, 7-day chart, top items, pickup split.
- **Settings**: ordering toggles, prep time, payment methods, GST %, table-booking rules (slot length, max guests, approval threshold), restaurant info.
- **Mobile admin**: Orders, Order Detail, Bookings.

## 6. Gaps and questions (decisions needed before the relevant phase)

| # | Gap | Proposal |
|---|---|---|
| 1 | No **kitchen-staff screen** is designed, although the brief has a Kitchen role. | Kitchen staff use a restricted Orders board (Accept/Mark ready only) from the admin design. Confirm. |
| 2 | **Party-hall advance payment** is designed as manual ("Mark as confirmed (advance received)"). The brief asks for advance payments, and Razorpay could be added. | Phase 9: the quotation includes a Razorpay payment link; manual marking stays as a fallback. |
| 3 | **Customer account pages** (my orders, my bookings, profile) are not designed. | Build them from existing components in Phase 5, then review. |
| 4 | **About** and the **policy pages** (Privacy, Terms, Refund) are linked but not designed, and their content is missing. | Simple content template; content to come from Caffino Grand. |
| 5 | No admin screens for **coupons**, **staff management**, **reviews** or **refunds**, though the brief lists those entities. | Add them as Settings sub-sections using existing components; reviews stay out of scope until real reviews exist. |
| 6 | OTP and notifications are "SMS / WhatsApp", but no **SMS provider** is chosen. | Choose a provider (e.g. MSG91 or Twilio) and get a DLT-registered template for Indian SMS. |
| 7 | **COD**: the designs show "Pay at pickup" (cash or UPI at the counter). COD only applies to delivery, which is disabled. | Model "pay at pickup" now and keep COD as a disabled setting. |
| 8 | Only the **Home** screen has a tablet design. | Other screens use responsive desktop/mobile breakpoints. |
| 9 | **Business data** is all placeholder: menu, prices, address, hours, phone, GST %, policies, packages, slots, capacity. | Shown as admin-configurable data with no seeded values. Never invented. |

## 7. Approved deviations recorded after implementation

### 7.1 Admin sidebar: "Payments" (Phase 9)

Gap 5 above noted that the designs have no **refunds** screen. Phase 9 adds Admin → Payments (`/admin/payments`), which is where payments are listed and checked, refunds are made and reconciliation runs. Reviewed against §4.12 of `design/COMPONENT-SPECS.md`:

| Spec (§4.12 Admin sidebar) | Payments item | Result |
|---|---|---|
| Item h 40, radius 8, padding 10 / 12, gap 12, icon 20, Inter 16/600 lh 1.2 | Same `AdminSidebar` item component as the designed items | Matches |
| Inactive white label/icon; active bg #FBD034, label/icon #292D29 | Same tokens | Matches |
| Outline icons, 2 px stroke (§1.8); design icon set includes `credit-card` | `CardIcon` (credit-card outline, also used for "Pay online" at checkout) | Matches |
| Fixed order of 8 items (Overview … Settings) | 9th item, placed after **Party hall** and before **Menu** | **Deviation** |
| Section labels / count badges not designed | None added | Matches |
| Mobile drawer: Orders and Table bookings only, plus a note listing desktop sections | Not in the mobile drawer; note now reads "Menu, party hall, payments, reports and settings are on the desktop dashboard." | **Deviation (copy)** |

**Why after Party hall:** the first block of the sidebar is day-to-day operations (orders, bookings, party hall). Payments belongs with them: staff go there from an order or an enquiry to check a payment or refund it. The catalogue and management sections (Menu, Customers, Reports, Settings) come after it. **Who sees it:** owners and managers (`payments.view`); kitchen staff never see it. The page itself (summary card, chips, filters, `DataTable`, side panel / drawer, modal) is built only from existing design-system components; it is responsive (checked at 390 px with data, no sideways scroll).

**Needs design sign-off:** the item's position and the updated mobile note. If the designer prefers Payments under Reports or as a Settings sub-section (as gap 5 suggested for refunds), it is a one-line change in `src/lib/permissions.ts` (`ADMIN_NAV`).
