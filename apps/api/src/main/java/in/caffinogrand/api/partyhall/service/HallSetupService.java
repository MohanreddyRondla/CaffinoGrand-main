package in.caffinogrand.api.partyhall.service;

import in.caffinogrand.api.audit.service.AuditActions;
import in.caffinogrand.api.audit.service.AuditService;
import in.caffinogrand.api.common.domain.ActorType;
import in.caffinogrand.api.common.exception.ApiException;
import in.caffinogrand.api.common.exception.FieldValidationException;
import in.caffinogrand.api.common.persistence.AfterCommit;
import in.caffinogrand.api.common.security.AuthPrincipal;
import in.caffinogrand.api.partyhall.domain.PartyHall;
import in.caffinogrand.api.partyhall.domain.PartyHallPackage;
import in.caffinogrand.api.partyhall.repository.PartyHallPackageRepository;
import in.caffinogrand.api.partyhall.repository.PartyHallRepository;
import in.caffinogrand.api.partyhall.web.HallDtos.HallRulesDto;
import in.caffinogrand.api.partyhall.web.HallDtos.HallSettings;
import in.caffinogrand.api.partyhall.web.HallDtos.HallSetup;
import in.caffinogrand.api.partyhall.web.HallDtos.PackageRequest;
import in.caffinogrand.api.partyhall.web.HallDtos.Requirement;
import in.caffinogrand.api.partyhall.web.HallDtos.WeeklySlot;
import in.caffinogrand.api.settings.domain.AdvanceType;
import in.caffinogrand.api.settings.domain.BusinessHours;
import in.caffinogrand.api.settings.domain.BusinessService;
import in.caffinogrand.api.settings.repository.BusinessHoursRepository;
import in.caffinogrand.api.settings.repository.RestaurantSettingsRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static in.caffinogrand.api.partyhall.service.HallRules.money;

/**
 * Party hall configuration. Reading needs party_hall.view; every change needs settings.manage
 * (owner only, by the approved decision). Values are stored exactly as entered: an empty field is
 * NULL ("not set"), never a default.
 */
@Service
public class HallSetupService {

    private final HallRules rules;
    private final PartyHallRepository halls;
    private final PartyHallPackageRepository packages;
    private final BusinessHoursRepository hours;
    private final RestaurantSettingsRepository settings;
    private final AuditService audit;

    public HallSetupService(HallRules rules, PartyHallRepository halls, PartyHallPackageRepository packages, BusinessHoursRepository hours,
                            RestaurantSettingsRepository settings, AuditService audit) {
        this.rules = rules;
        this.halls = halls;
        this.packages = packages;
        this.hours = hours;
        this.settings = settings;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public HallSetup get(AuthPrincipal staff) {
        HallRules.Context ctx = rules.load();
        PartyHall h = hall();
        var s = ctx.settings();
        List<Requirement> missing = ctx.missing().stream().map(m -> new Requirement(m.name(), m.message)).toList();
        return new HallSetup(ctx.open(), missing, h.getName(),
                new HallSettings(h.getDescription(), h.getMinGuests(), h.getMaxGuests(), h.getBasePrice(), h.getPricePerPerson()),
                new HallRulesDto(s.getHallAdvanceType() == null ? null : s.getHallAdvanceType().name(), s.getHallAdvanceValue(),
                        s.getHallMinNoticeDays(), s.getHallHoldHours(), s.getHallCancellationPolicy()),
                ctx.hours().stream().map(x -> new WeeklySlot(x.getDayOfWeek(), x.getOpensAt(), x.getClosesAt(), x.isClosesNextDay())).toList(),
                packages.findByPartyHallIdOrderBySortOrderAscNameAsc(h.getId()).stream().map(HallViews::pkg).toList(),
                staff.hasPermission("settings.manage"));
    }

    @Transactional
    public HallSetup saveHall(AuthPrincipal staff, HallSettings req) {
        if (req.minGuests() != null && req.maxGuests() != null && req.maxGuests() < req.minGuests()) {
            throw new FieldValidationException("maxGuests", "Maximum guests must be at least the minimum.");
        }
        PartyHall h = hall();
        h.setDescription(blankToNull(req.description()));
        h.setMinGuests(req.minGuests());
        h.setMaxGuests(req.maxGuests());
        h.setBasePrice(scale(req.basePrice()));
        h.setPricePerPerson(scale(req.pricePerPerson()));
        halls.flush();
        record(staff, "hall", Map.of("minGuests", String.valueOf(req.minGuests()), "maxGuests", String.valueOf(req.maxGuests())));
        return get(staff);
    }

    @Transactional
    public HallSetup saveRules(AuthPrincipal staff, HallRulesDto req) {
        if ((req.advanceType() == null) != (req.advanceValue() == null)) {
            throw new FieldValidationException("advanceValue", "Set both the advance type and its value, or neither.");
        }
        if ("PERCENT".equals(req.advanceType()) && req.advanceValue().compareTo(BigDecimal.valueOf(100)) > 0) {
            throw new FieldValidationException("advanceValue", "A percentage cannot be more than 100.");
        }
        var s = settings.findSingleton().orElseThrow();
        s.setHallAdvanceType(req.advanceType() == null ? null : AdvanceType.valueOf(req.advanceType()));
        s.setHallAdvanceValue(scale(req.advanceValue()));
        s.setHallMinNoticeDays(req.minNoticeDays());
        s.setHallHoldHours(req.holdHours());
        s.setHallCancellationPolicy(blankToNull(req.cancellationPolicy()));
        settings.flush();
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("advanceType", req.advanceType());
        d.put("advanceValue", money(req.advanceValue()));
        d.put("minNoticeDays", req.minNoticeDays());
        d.put("holdHours", req.holdHours());
        record(staff, "rules", d);
        return get(staff);
    }

    /** Replaces the PARTY_HALL opening windows (each window is one bookable slot). */
    @Transactional
    public HallSetup saveHours(AuthPrincipal staff, List<WeeklySlot> windows) {
        List<WeeklySlot> sorted = windows.stream().sorted(Comparator.comparingInt(WeeklySlot::dayOfWeek).thenComparing(WeeklySlot::opensAt)).toList();
        for (int i = 0; i < sorted.size(); i++) {
            WeeklySlot w = sorted.get(i);
            if (!w.closesNextDay() && !w.closesAt().isAfter(w.opensAt())) {
                throw new FieldValidationException("windows[" + i + "]", "Closing time must be after opening time (or mark it as ending after midnight).");
            }
            if (i > 0) {
                WeeklySlot prev = sorted.get(i - 1);
                if (prev.dayOfWeek() == w.dayOfWeek() && (prev.closesNextDay() || prev.closesAt().isAfter(w.opensAt()))) {
                    throw new FieldValidationException("windows[" + i + "]", "Slots on the same day must not overlap.");
                }
            }
        }
        List<BusinessHours> existing = hours.findByServiceOrderByDayOfWeekAscOpensAtAsc(BusinessService.PARTY_HALL);
        hours.deleteAll(existing);
        hours.flush();
        for (WeeklySlot w : sorted) {
            BusinessHours h = new BusinessHours();
            h.setService(BusinessService.PARTY_HALL);
            h.setDayOfWeek(w.dayOfWeek());
            h.setOpensAt(w.opensAt());
            h.setClosesAt(w.closesAt());
            h.setClosesNextDay(w.closesNextDay());
            hours.save(h);
        }
        hours.flush();
        record(staff, "slots", Map.of("windows", sorted.size()));
        return get(staff);
    }

    @Transactional
    public HallSetup savePackage(AuthPrincipal staff, UUID id, PackageRequest req) {
        PartyHall h = hall();
        String name = req.name().trim();
        PartyHallPackage p;
        if (id == null) {
            if (packages.existsByPartyHallIdAndNameIgnoreCase(h.getId(), name)) throw ApiException.conflict("PACKAGE_NAME_TAKEN", "A package with this name already exists.");
            p = new PartyHallPackage(h, name);
        } else {
            p = packages.findById(id).filter(x -> x.getPartyHall().getId().equals(h.getId())).orElseThrow(() -> ApiException.notFound("Package"));
            if (!p.getName().equalsIgnoreCase(name) && packages.existsByPartyHallIdAndNameIgnoreCase(h.getId(), name)) {
                throw ApiException.conflict("PACKAGE_NAME_TAKEN", "A package with this name already exists.");
            }
            p.setName(name);
        }
        p.setDescription(blankToNull(req.description()));
        p.setInclusions(blankToNull(req.inclusions()));
        p.setPricePerPerson(scale(req.pricePerPerson()));
        p.setMinGuests(req.minGuests());
        p.setActive(req.active());
        p.setSortOrder(req.sortOrder());
        packages.saveAndFlush(p);
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("package", name);
        d.put("pricePerPerson", money(req.pricePerPerson()));
        d.put("active", req.active());
        record(staff, "package", d);
        return get(staff);
    }

    private PartyHall hall() {
        return halls.findAll().stream().findFirst().orElseThrow(() -> ApiException.notFound("Party hall"));
    }

    private void record(AuthPrincipal staff, String part, Map<String, ?> details) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("part", part);
        d.putAll(details);
        AuditService.AuditEvent e = AuditService.AuditEvent.of(AuditActions.HALL_SETUP_UPDATED, ActorType.STAFF, staff.userId(), "party_hall", hall().getId(), d);
        AfterCommit.run(() -> audit.record(e));
    }

    private static BigDecimal scale(BigDecimal v) {
        return v == null ? null : v.setScale(2, RoundingMode.HALF_UP);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
