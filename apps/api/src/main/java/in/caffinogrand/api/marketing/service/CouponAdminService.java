package in.caffinogrand.api.marketing.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.marketing.domain.Coupon;
import in.caffinogrand.api.marketing.domain.CouponTarget;
import in.caffinogrand.api.marketing.domain.DiscountType;
import in.caffinogrand.api.marketing.repository.CouponRepository;
import in.caffinogrand.api.marketing.web.CouponDtos.Analytics;
import in.caffinogrand.api.marketing.web.CouponDtos.CategoryOption;
import in.caffinogrand.api.marketing.web.CouponDtos.CouponDetail;
import in.caffinogrand.api.marketing.web.CouponDtos.CouponList;
import in.caffinogrand.api.marketing.web.CouponDtos.CouponRequest;
import in.caffinogrand.api.marketing.web.CouponDtos.CouponView;
import in.caffinogrand.api.marketing.web.CouponDtos.ItemOption;
import in.caffinogrand.api.marketing.web.CouponDtos.MenuOptions;
import in.caffinogrand.api.marketing.web.CouponDtos.RedemptionRow;
import in.caffinogrand.api.marketing.web.CouponDtos.Summary;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static in.caffinogrand.api.orders.service.OrderViews.money;

/**
 * Coupon management for staff with coupons.manage. Status (active, scheduled, expired, exhausted) is never
 * stored: it is worked out from the dates, the switch and the live redemption count, so a coupon starts and
 * stops on time without any job. Redemption counts come from the redemption rows themselves.
 */
@Service
public class CouponAdminService {

    private final CouponRepository coupons;
    private final JdbcTemplate jdbc;
    private final AuditService audit;
    private final Clock clock;

    public CouponAdminService(CouponRepository coupons, JdbcTemplate jdbc, AuditService audit, Clock clock) {
        this.coupons = coupons;
        this.jdbc = jdbc;
        this.audit = audit;
        this.clock = clock;
    }

    private record Usage(long applied, BigDecimal discount, boolean any) {
        static final Usage NONE = new Usage(0, BigDecimal.ZERO, false);
    }

    // ------------------------------------------------------------------ read

    @Transactional(readOnly = true)
    public CouponList list(String query, String status, String sort) {
        Instant now = clock.instant();
        Map<UUID, Usage> usage = usage();
        List<CouponView> all = coupons.findAllByOrderByCreatedAtDesc().stream()
                .map(c -> view(c, usage.getOrDefault(c.getId(), Usage.NONE), now)).toList();

        long redemptions = all.stream().mapToLong(CouponView::redemptions).sum();
        BigDecimal given = usage.values().stream().map(Usage::discount).reduce(BigDecimal.ZERO, BigDecimal::add);
        Summary summary = new Summary(all.size(), count(all, "ACTIVE"), count(all, "SCHEDULED"), count(all, "EXPIRED"),
                count(all, "DISABLED"), count(all, "EXHAUSTED"), redemptions, money(given));

        String q = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        String wanted = status == null || status.isBlank() || status.equalsIgnoreCase("all") ? null : status.toUpperCase(Locale.ROOT);
        Comparator<CouponView> order = switch (sort == null ? "" : sort) {
            case "discount" -> Comparator.comparing((CouponView v) -> new BigDecimal(v.discountValue())).reversed();
            case "redemptions" -> Comparator.comparingLong(CouponView::redemptions).reversed();
            case "oldest" -> Comparator.comparing(CouponView::createdAt);
            default -> Comparator.comparing(CouponView::createdAt).reversed();
        };
        List<CouponView> shown = all.stream()
                .filter(v -> q.isEmpty() || v.code().toLowerCase(Locale.ROOT).contains(q)
                        || (v.name() != null && v.name().toLowerCase(Locale.ROOT).contains(q)))
                .filter(v -> wanted == null || v.status().equals(wanted))
                .sorted(order).toList();
        return new CouponList(summary, shown);
    }

    /** @param from,to optional window on the redemption time (analytics and history) */
    @Transactional(readOnly = true)
    public CouponDetail detail(AuthPrincipal staff, UUID id, Instant from, Instant to) {
        Coupon c = coupons.findById(id).orElseThrow(() -> ApiException.notFound("Coupon"));
        StringBuilder where = new StringBuilder(" where r.coupon_id = ?");
        List<Object> args = new ArrayList<>(List.of(id));
        if (from != null) {
            where.append(" and r.created_at >= ?");
            args.add(Timestamp.from(from));
        }
        if (to != null) {
            where.append(" and r.created_at < ?");
            args.add(Timestamp.from(to));
        }
        Map<String, Object> a = jdbc.queryForMap("""
                select count(*) filter (where r.status = 'APPLIED') as applied,
                       count(*) filter (where r.status = 'REVERSED') as reversed,
                       count(distinct coalesce(r.customer_id::text, r.customer_phone, o.customer_phone_e164))
                           filter (where r.status = 'APPLIED') as customers,
                       coalesce(sum(o.total_amount) filter (where r.status = 'APPLIED'), 0) as order_value,
                       coalesce(sum(r.discount_amount) filter (where r.status = 'APPLIED'), 0) as discount
                  from coupon_redemptions r join orders o on o.id = r.order_id""" + where, args.toArray());
        long applied = ((Number) a.get("applied")).longValue();
        BigDecimal value = (BigDecimal) a.get("order_value");
        Analytics analytics = new Analytics(applied, ((Number) a.get("reversed")).longValue(),
                ((Number) a.get("customers")).longValue(), money(value), money((BigDecimal) a.get("discount")),
                applied == 0 ? null : money(value.divide(BigDecimal.valueOf(applied), 2, RoundingMode.HALF_UP)));

        boolean fullPhone = staff.hasPermission("customers.view");
        List<RedemptionRow> rows = jdbc.query("""
                select o.order_number, o.customer_name, o.customer_phone_e164, r.created_at, r.discount_amount,
                       o.subtotal_amount, o.total_amount, r.status, o.status as order_status
                  from coupon_redemptions r join orders o on o.id = r.order_id""" + where + " order by r.created_at desc limit 500",
                (rs, i) -> new RedemptionRow(rs.getLong("order_number"), rs.getString("customer_name"),
                        phone(rs.getString("customer_phone_e164"), fullPhone), rs.getTimestamp("created_at").toInstant(),
                        money(rs.getBigDecimal("discount_amount")), money(rs.getBigDecimal("subtotal_amount")),
                        money(rs.getBigDecimal("total_amount")), rs.getString("status"), rs.getString("order_status")),
                args.toArray());
        return new CouponDetail(view(c, usage().getOrDefault(id, Usage.NONE), clock.instant()), analytics, rows, from, to);
    }

    /** Categories and dishes for the "applies to" pickers. */
    @Transactional(readOnly = true)
    public MenuOptions menuOptions() {
        List<CategoryOption> categories = jdbc.query("select id, name, active from food_categories order by sort_order, name",
                (rs, i) -> new CategoryOption(rs.getObject("id", UUID.class), rs.getString("name"), rs.getBoolean("active")));
        List<ItemOption> items = jdbc.query("select id, name, category_id from menu_items where archived_at is null order by name",
                (rs, i) -> new ItemOption(rs.getObject("id", UUID.class), rs.getString("name"), rs.getObject("category_id", UUID.class)));
        return new MenuOptions(categories, items);
    }

    // ------------------------------------------------------------------ write

    @Transactional
    public CouponView create(AuthPrincipal staff, CouponRequest req) {
        String code = req.code().trim().toUpperCase(Locale.ROOT);
        if (coupons.findByCode(code).isPresent()) {
            throw new FieldValidationException("code", "A coupon with this code already exists.");
        }
        Coupon c = new Coupon(code, req.discountType(), req.discountValue());
        c.setCreatedBy(staff.userId());
        fill(c, req);
        save(c);
        CouponView v = view(c, Usage.NONE, clock.instant());
        record(staff, AuditActions.COUPON_CREATED, c.getId(), null, auditMap(v));
        return v;
    }

    @Transactional
    public CouponView update(AuthPrincipal staff, UUID id, CouponRequest req) {
        Coupon c = coupons.findById(id).orElseThrow(() -> ApiException.notFound("Coupon"));
        Usage used = usage().getOrDefault(id, Usage.NONE);
        Map<String, Object> before = auditMap(view(c, used, clock.instant()));
        String code = req.code().trim().toUpperCase(Locale.ROOT);
        if (!code.equalsIgnoreCase(c.getCode())) {
            if (used.any() || orderCount(id) > 0) {
                throw new FieldValidationException("code", "This code is on past orders, so it cannot be changed. Duplicate the coupon to use a new code.");
            }
            if (coupons.findByCode(code).isPresent()) {
                throw new FieldValidationException("code", "A coupon with this code already exists.");
            }
        }
        c.setCode(code);
        c.setDiscountType(req.discountType());
        c.setDiscountValue(req.discountValue());
        fill(c, req);
        save(c);
        CouponView v = view(c, used, clock.instant());
        record(staff, AuditActions.COUPON_UPDATED, id, before, auditMap(v));
        return v;
    }

    @Transactional
    public CouponView setActive(AuthPrincipal staff, UUID id, boolean active) {
        Coupon c = coupons.findById(id).orElseThrow(() -> ApiException.notFound("Coupon"));
        boolean was = c.isActive();
        c.setActive(active);
        coupons.flush();
        if (was != active) {
            record(staff, AuditActions.COUPON_STATUS_CHANGED, id, Map.of("coupon", c.getCode(), "active", was), Map.of("coupon", c.getCode(), "active", active));
        }
        return view(c, usage().getOrDefault(id, Usage.NONE), clock.instant());
    }

    /** Only a coupon that no order has ever used can be deleted; a used one is kept for those orders' records. */
    @Transactional
    public void delete(AuthPrincipal staff, UUID id) {
        Coupon c = coupons.findById(id).orElseThrow(() -> ApiException.notFound("Coupon"));
        if (usage().getOrDefault(id, Usage.NONE).any() || orderCount(id) > 0) {
            throw ApiException.conflict("COUPON_HAS_HISTORY",
                    "This coupon has been used on orders, so it is kept for their records. Disable it instead; it will stop working at once.");
        }
        Map<String, Object> before = auditMap(view(c, Usage.NONE, clock.instant()));
        coupons.delete(c);
        coupons.flush();
        record(staff, AuditActions.COUPON_DELETED, id, before, null);
    }

    // ------------------------------------------------------------------ helpers

    private void fill(Coupon c, CouponRequest req) {
        boolean percent = req.discountType() == DiscountType.PERCENT;
        if (percent && req.discountValue().compareTo(BigDecimal.valueOf(100)) > 0) {
            throw new FieldValidationException("discountValue", "A percentage discount can be at most 100.");
        }
        if (req.validFrom() != null && req.validUntil() != null && !req.validUntil().isAfter(req.validFrom())) {
            throw new FieldValidationException("validUntil", "The expiry must be after the start.");
        }
        if (req.minOrderAmount() != null && req.maxOrderAmount() != null && req.maxOrderAmount().compareTo(req.minOrderAmount()) < 0) {
            throw new FieldValidationException("maxOrderAmount", "The maximum order cannot be less than the minimum order.");
        }
        if (req.usageLimitTotal() != null && req.usageLimitPerCustomer() != null && req.usageLimitPerCustomer() > req.usageLimitTotal()) {
            throw new FieldValidationException("usageLimitPerCustomer", "The limit per customer cannot be more than the total limit.");
        }
        c.setName(blankToNull(req.name()));
        c.setDescription(blankToNull(req.description()));
        c.setInternalNotes(blankToNull(req.internalNotes()));
        // A cap only means something for a percentage: a fixed amount is its own cap.
        c.setMaxDiscountAmount(percent ? req.maxDiscountAmount() : null);
        c.setMinOrderAmount(req.minOrderAmount() == null || req.minOrderAmount().signum() == 0 ? null : req.minOrderAmount());
        c.setMaxOrderAmount(req.maxOrderAmount());
        c.setValidFrom(req.validFrom());
        c.setValidUntil(req.validUntil());
        c.setUsageLimitTotal(req.usageLimitTotal());
        c.setUsageLimitPerCustomer(req.usageLimitPerCustomer());
        c.setFulfilmentScope(req.fulfilmentScope());
        c.setMinItemQuantity(req.minItemQuantity());
        c.setExcludeDiscountedItems(Boolean.TRUE.equals(req.excludeDiscountedItems()));
        c.setListed(Boolean.TRUE.equals(req.listed()));
        c.setActive(!Boolean.FALSE.equals(req.active()));

        Set<UUID> categories = ids("select id from food_categories");
        Set<UUID> items = ids("select id from menu_items where archived_at is null");
        List<CouponTarget> targets = new ArrayList<>();
        Set<UUID> seen = new HashSet<>();
        add(targets, seen, req.includeCategoryIds(), categories, "includeCategoryIds", id -> CouponTarget.category(CouponTarget.Mode.INCLUDE, id));
        add(targets, seen, req.includeItemIds(), items, "includeItemIds", id -> CouponTarget.item(CouponTarget.Mode.INCLUDE, id));
        add(targets, seen, req.excludeCategoryIds(), categories, "excludeCategoryIds", id -> CouponTarget.category(CouponTarget.Mode.EXCLUDE, id));
        add(targets, seen, req.excludeItemIds(), items, "excludeItemIds", id -> CouponTarget.item(CouponTarget.Mode.EXCLUDE, id));
        c.getTargets().clear();
        c.getTargets().addAll(targets);
    }

    /** A category or dish can be in one list only: both "applies to" and "excluded" would contradict itself. */
    private static void add(List<CouponTarget> out, Set<UUID> seen, List<UUID> ids, Set<UUID> known, String field,
                            java.util.function.Function<UUID, CouponTarget> make) {
        if (ids == null) return;
        for (UUID id : ids) {
            if (!known.contains(id)) throw new FieldValidationException(field, "One of the chosen entries is no longer on the menu. Please choose again.");
            if (!seen.add(id)) throw new FieldValidationException(field, "The same category or dish is chosen more than once (or is both included and excluded).");
            out.add(make.apply(id));
        }
    }

    private void save(Coupon c) {
        try {
            coupons.saveAndFlush(c);
        } catch (DataIntegrityViolationException e) {
            // Two people saving the same new code at the same moment: the unique index decides.
            throw new FieldValidationException("code", "A coupon with this code already exists.");
        }
    }

    private Set<UUID> ids(String sql) {
        return new HashSet<>(jdbc.query(sql, (rs, i) -> rs.getObject(1, UUID.class)));
    }

    private Map<UUID, Usage> usage() {
        Map<UUID, Usage> out = new HashMap<>();
        jdbc.query("""
                select coupon_id, count(*) filter (where status = 'APPLIED') as applied,
                       coalesce(sum(discount_amount) filter (where status = 'APPLIED'), 0) as discount
                  from coupon_redemptions group by coupon_id""",
                rs -> {
                    out.put(rs.getObject("coupon_id", UUID.class), new Usage(rs.getLong("applied"), rs.getBigDecimal("discount"), true));
                });
        return out;
    }

    private long orderCount(UUID couponId) {
        Long n = jdbc.queryForObject("select count(*) from orders where coupon_id = ?", Long.class, couponId);
        return n == null ? 0 : n;
    }

    static String status(Coupon c, long applied, Instant now) {
        if (c.getValidUntil() != null && !now.isBefore(c.getValidUntil())) return "EXPIRED";
        if (!c.isActive()) return "DISABLED";
        if (c.getUsageLimitTotal() != null && applied >= c.getUsageLimitTotal()) return "EXHAUSTED";
        if (c.getValidFrom() != null && now.isBefore(c.getValidFrom())) return "SCHEDULED";
        return "ACTIVE";
    }

    private static CouponView view(Coupon c, Usage u, Instant now) {
        List<UUID> inC = new ArrayList<>(), inI = new ArrayList<>(), exC = new ArrayList<>(), exI = new ArrayList<>();
        for (CouponTarget t : c.getTargets()) {
            boolean include = t.getMode() == CouponTarget.Mode.INCLUDE;
            if (t.getCategoryId() != null) (include ? inC : exC).add(t.getCategoryId());
            if (t.getMenuItemId() != null) (include ? inI : exI).add(t.getMenuItemId());
        }
        return new CouponView(c.getId(), c.getCode().toUpperCase(Locale.ROOT), c.getName(), c.getDescription(), c.getInternalNotes(),
                c.getDiscountType().name(), money(c.getDiscountValue()), money(c.getMaxDiscountAmount()), CouponService.headline(c),
                money(c.getMinOrderAmount()), money(c.getMaxOrderAmount()), c.getValidFrom(), c.getValidUntil(),
                c.getUsageLimitTotal(), c.getUsageLimitPerCustomer(), c.getFulfilmentScope().name(), c.getMinItemQuantity(),
                c.isExcludeDiscountedItems(), c.isListed(), c.isActive(), inC, inI, exC, exI,
                status(c, u.applied(), now), u.applied(), money(u.discount()), u.any(), c.getCreatedAt(), c.getUpdatedAt());
    }

    private static long count(List<CouponView> all, String status) {
        return all.stream().filter(v -> v.status().equals(status)).count();
    }

    private static String phone(String e164, boolean full) {
        if (e164 == null) return null;
        return full || e164.length() < 4 ? e164 : "••••••" + e164.substring(e164.length() - 4);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static Map<String, Object> auditMap(CouponView v) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("coupon", v.code());
        m.put("discount", v.headline());
        m.put("minOrderAmount", v.minOrderAmount());
        m.put("maxOrderAmount", v.maxOrderAmount());
        m.put("validFrom", v.validFrom() == null ? null : v.validFrom().toString());
        m.put("validUntil", v.validUntil() == null ? null : v.validUntil().toString());
        m.put("usageLimitTotal", v.usageLimitTotal());
        m.put("usageLimitPerCustomer", v.usageLimitPerCustomer());
        m.put("pickup", v.fulfilmentScope());
        m.put("listed", v.listed());
        m.put("active", v.active());
        m.put("limitedTo", v.includeCategoryIds().size() + v.includeItemIds().size());
        m.put("excluded", v.excludeCategoryIds().size() + v.excludeItemIds().size());
        return m;
    }

    private void record(AuthPrincipal staff, String action, UUID id, Map<String, ?> before, Map<String, ?> after) {
        AuditService.AuditEvent e = new AuditService.AuditEvent(action, ActorType.STAFF, staff.userId(), "coupon", id, before, after);
        AfterCommit.run(() -> audit.record(e));
    }
}
