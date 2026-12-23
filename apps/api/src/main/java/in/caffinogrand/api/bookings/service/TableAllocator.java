package in.caffinogrand.api.bookings.service;

import in.caffinogrand.api.bookings.domain.RestaurantTable;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * Chooses tables for a group from the tables that are free for the whole booking window.
 *
 * <ol>
 *   <li>One table whose capacity range fits the group, smallest first (keeps large tables free).</li>
 *   <li>Otherwise several <em>combinable</em> tables in the same seating area whose seats add up to
 *       the group: the fewest spare seats, then the fewest tables. This is how large groups get a table
 *       booking instead of being sent elsewhere.</li>
 * </ol>
 * Only capacities the owner configured are used. Pure logic, no database access.
 */
public final class TableAllocator {

    /** Exhaustive search is used up to this many combinable tables per area; above it, a greedy pick. */
    static final int EXACT_SEARCH_LIMIT = 16;

    private TableAllocator() {
    }

    /** A possible seating: the tables, their area (null when unnamed) and the total seats. */
    public record Option(List<RestaurantTable> tables, String seatingArea, int seats) {
        public boolean combined() {
            return tables.size() > 1;
        }
    }

    /**
     * Best allocation for the group. {@code area} null means "no preference".
     */
    public static Optional<Option> allocate(List<RestaurantTable> freeTables, int partySize, String area) {
        List<RestaurantTable> candidates = freeTables.stream()
                .filter(t -> area == null || area.equals(t.getSeatingArea()))
                .toList();
        Optional<Option> single = candidates.stream()
                .filter(t -> t.getMinCapacity() <= partySize && partySize <= t.getMaxCapacity())
                .min(Comparator.comparingInt(RestaurantTable::getMaxCapacity)
                        .thenComparingInt(RestaurantTable::getSortOrder)
                        .thenComparing(RestaurantTable::getCode))
                .map(t -> new Option(List.of(t), t.getSeatingArea(), t.getMaxCapacity()));
        if (single.isPresent()) return single;

        Option best = null;
        for (List<RestaurantTable> group : byArea(candidates).values()) {
            List<RestaurantTable> combinable = group.stream().filter(RestaurantTable::isCombinable).toList();
            Option o = combination(combinable, partySize);
            if (o != null && (best == null || better(o, best))) best = o;
        }
        return Optional.ofNullable(best);
    }

    /** The best allocation in each seating area (for showing customers what each area can offer). */
    public static List<Option> optionsPerArea(List<RestaurantTable> freeTables, int partySize) {
        List<Option> out = new ArrayList<>();
        for (Map.Entry<String, List<RestaurantTable>> e : byArea(freeTables).entrySet()) {
            allocate(e.getValue(), partySize, null).ifPresent(out::add);
        }
        return out;
    }

    private static Map<String, List<RestaurantTable>> byArea(List<RestaurantTable> tables) {
        Map<String, List<RestaurantTable>> out = new LinkedHashMap<>();
        for (RestaurantTable t : tables) out.computeIfAbsent(Objects.toString(t.getSeatingArea(), ""), k -> new ArrayList<>()).add(t);
        return out;
    }

    private static boolean better(Option a, Option b) {
        if (a.seats() != b.seats()) return a.seats() < b.seats();
        return a.tables().size() < b.tables().size();
    }

    private static Option combination(List<RestaurantTable> tables, int partySize) {
        if (tables.size() < 2) return null;
        int total = tables.stream().mapToInt(RestaurantTable::getMaxCapacity).sum();
        if (total < partySize) return null;
        List<RestaurantTable> sorted = tables.stream()
                .sorted(Comparator.comparingInt(RestaurantTable::getMaxCapacity).reversed().thenComparing(RestaurantTable::getCode))
                .toList();
        String area = sorted.get(0).getSeatingArea();
        if (sorted.size() <= EXACT_SEARCH_LIMIT) {
            List<RestaurantTable> bestSet = null;
            int bestSeats = Integer.MAX_VALUE;
            int n = sorted.size();
            for (int mask = 1; mask < (1 << n); mask++) {
                if (Integer.bitCount(mask) < 2) continue;
                int seats = 0;
                for (int i = 0; i < n; i++) if ((mask & (1 << i)) != 0) seats += sorted.get(i).getMaxCapacity();
                if (seats < partySize) continue;
                int count = Integer.bitCount(mask);
                if (seats < bestSeats || (seats == bestSeats && bestSet != null && count < bestSet.size())) {
                    List<RestaurantTable> set = new ArrayList<>();
                    for (int i = 0; i < n; i++) if ((mask & (1 << i)) != 0) set.add(sorted.get(i));
                    bestSet = set;
                    bestSeats = seats;
                }
            }
            return bestSet == null ? null : new Option(List.copyOf(bestSet), area, bestSeats);
        }
        List<RestaurantTable> set = new ArrayList<>();
        int seats = 0;
        for (RestaurantTable t : sorted) {
            set.add(t);
            seats += t.getMaxCapacity();
            if (seats >= partySize && set.size() >= 2) break;
        }
        return new Option(List.copyOf(set), area, seats);
    }
}
