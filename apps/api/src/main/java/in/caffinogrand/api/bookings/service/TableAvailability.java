package in.caffinogrand.api.bookings.service;

import in.caffinogrand.api.bookings.domain.RestaurantTable;
import in.caffinogrand.api.bookings.domain.TableBookingStatus;
import in.caffinogrand.api.bookings.repository.RestaurantTableRepository;
import in.caffinogrand.api.bookings.repository.TableBookingTableRepository;
import in.caffinogrand.api.bookings.repository.TableBookingTableRepository.Block;
import in.caffinogrand.api.bookings.web.BookingDtos.SeatingOption;
import in.caffinogrand.api.bookings.web.BookingDtos.Slot;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Free tables per time window, for showing slots (no locks) and for allocating (locks every active
 * table in id order first, so concurrent bookings queue up instead of double-booking; the database
 * EXCLUDE constraint ex_tbt_no_overlap remains the final guarantee).
 */
@Component
public class TableAvailability {

    private final RestaurantTableRepository tables;
    private final TableBookingTableRepository allocations;
    private final BookingRules rules;

    public TableAvailability(RestaurantTableRepository tables, TableBookingTableRepository allocations, BookingRules rules) {
        this.tables = tables;
        this.allocations = allocations;
        this.rules = rules;
    }

    /**
     * Slots on a date for a group: FULL when no table (or set of joinable tables) is free for the whole
     * window, NEEDS_APPROVAL when the group is above the approval threshold, otherwise AVAILABLE.
     * With a seating preference only that area counts.
     */
    public List<Slot> slots(BookingRules.Context ctx, LocalDate date, int partySize, String area, boolean applyApproval) {
        List<Instant> starts = rules.slotStarts(ctx, date);
        if (starts.isEmpty() || ctx.tables().isEmpty()) return starts.stream()
                .map(s -> new Slot(s, s.plus(ctx.slotLength()), "FULL", List.of())).toList();
        Instant from = starts.getFirst();
        Instant to = starts.getLast().plus(ctx.blockLength());
        List<Block> blocks = allocations.findBlocks(from, to, TableBookingStatus.BLOCKING);
        boolean approval = applyApproval && ctx.needsApproval(partySize);
        return starts.stream().map(s -> {
            Instant end = s.plus(ctx.blockLength());
            List<RestaurantTable> free = free(ctx.tables(), blocks, s, end);
            List<RestaurantTable> scoped = area == null ? free : free.stream().filter(t -> area.equals(t.getSeatingArea())).toList();
            List<SeatingOption> options = TableAllocator.optionsPerArea(scoped, partySize).stream()
                    .map(o -> new SeatingOption(o.seatingArea(), o.tables().size(), o.seats(), o.combined()))
                    .toList();
            String status = options.isEmpty() ? "FULL" : approval ? "NEEDS_APPROVAL" : "AVAILABLE";
            return new Slot(s, s.plus(ctx.slotLength()), status, options);
        }).toList();
    }

    /** How many tables are held during each slot's own time (for the admin "Slot capacity" panel). */
    public int tablesInUse(List<Block> blocks, Instant from, Instant to) {
        Set<UUID> ids = new HashSet<>();
        for (Block b : blocks) if (b.overlaps(from, to)) ids.add(b.tableId());
        return ids.size();
    }

    public List<Block> blocks(Instant from, Instant to) {
        return allocations.findBlocks(from, to, TableBookingStatus.BLOCKING);
    }

    /**
     * Locks every active table, then allocates for [from, to). Tries the preferred area first and,
     * when {@code fallbackToAnyArea}, any area. Must run inside a transaction.
     */
    public Optional<TableAllocator.Option> lockAndAllocate(Instant from, Instant to, int partySize, String area,
                                                           boolean fallbackToAnyArea) {
        List<RestaurantTable> locked = tables.findActiveForUpdate();
        List<RestaurantTable> free = free(locked, allocations.findBlocks(from, to, TableBookingStatus.BLOCKING), from, to);
        Optional<TableAllocator.Option> option = TableAllocator.allocate(free, partySize, area);
        if (option.isEmpty() && area != null && fallbackToAnyArea) option = TableAllocator.allocate(free, partySize, null);
        return option;
    }

    private static List<RestaurantTable> free(List<RestaurantTable> all, List<Block> blocks, Instant from, Instant to) {
        Set<UUID> held = new HashSet<>();
        for (Block b : blocks) if (b.overlaps(from, to)) held.add(b.tableId());
        return all.stream().filter(t -> !held.contains(t.getId())).toList();
    }
}
