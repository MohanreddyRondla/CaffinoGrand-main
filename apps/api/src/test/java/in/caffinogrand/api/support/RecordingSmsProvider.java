package in.caffinogrand.api.support;

import in.caffinogrand.api.notifications.sms.SmsMessage;
import in.caffinogrand.api.notifications.sms.SmsProvider;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/** Test SMS provider: keeps messages in memory so tests can read the OTP like a phone would. */
public class RecordingSmsProvider implements SmsProvider {

    private final List<SmsMessage> sent = new CopyOnWriteArrayList<>();

    @Override
    public void send(SmsMessage message) {
        sent.add(message);
    }

    @Override
    public String name() {
        return "recording";
    }

    public String lastOtpFor(String e164) {
        for (int i = sent.size() - 1; i >= 0; i--) {
            if (sent.get(i).toE164().equals(e164)) {
                return sent.get(i).variables().get("otp");
            }
        }
        throw new AssertionError("No SMS sent to " + e164);
    }

    public int countFor(String e164) {
        return (int) sent.stream().filter(m -> m.toE164().equals(e164)).count();
    }

    public List<SmsMessage> all() {
        return List.copyOf(sent);
    }

    public void clear() {
        sent.clear();
    }
}
