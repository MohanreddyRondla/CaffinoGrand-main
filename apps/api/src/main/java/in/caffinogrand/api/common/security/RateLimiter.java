package in.caffinogrand.api.common.security;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.List;

/**
 * Fixed-window rate limiter in Redis, shared by all API instances. The counter is incremented and
 * its expiry set atomically (Lua). Identifiers such as phone numbers and emails are hashed so no
 * personal data is stored in Redis keys.
 */
@Component
public class RateLimiter {

    private static final DefaultRedisScript<List> SCRIPT = new DefaultRedisScript<>("""
            local c = redis.call('INCR', KEYS[1])
            if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
            return {c, redis.call('PTTL', KEYS[1])}
            """, List.class);

    private final StringRedisTemplate redis;

    public RateLimiter(StringRedisTemplate redis) {
        this.redis = redis;
    }

    /**
     * Counts one attempt for {@code bucket}+{@code identifier}.
     *
     * @throws RateLimitedException when the limit for the current window is exceeded
     */
    public void consume(String bucket, String identifier, int limit, Duration window) {
        String key = "caffino:rl:" + bucket + ":" + sha256(identifier);
        @SuppressWarnings("unchecked")
        List<Long> result = redis.execute(SCRIPT, List.of(key), String.valueOf(window.toMillis()));
        long count = result.get(0);
        long ttlMillis = Math.max(result.get(1), 1000);
        if (count > limit) {
            throw new RateLimitedException((ttlMillis + 999) / 1000);
        }
    }

    private static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest, 0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
