package in.caffinogrand.api.system;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class StatusService {

    private static final Logger log = LoggerFactory.getLogger(StatusService.class);

    private final JdbcTemplate jdbc;

    public StatusService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Status status() {
        boolean dbUp;
        try {
            Integer one = jdbc.queryForObject("select 1", Integer.class);
            dbUp = Integer.valueOf(1).equals(one);
        } catch (RuntimeException ex) {
            log.warn("Database check failed: {}", ex.getMessage());
            dbUp = false;
        }
        return new Status("caffino-api", "UP", dbUp ? "UP" : "DOWN");
    }

    public record Status(String service, String api, String database) {
    }
}
