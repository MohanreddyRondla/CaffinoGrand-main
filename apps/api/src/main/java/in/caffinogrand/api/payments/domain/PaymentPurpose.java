package in.caffinogrand.api.payments.domain;

/** What a payment is for. Online party hall payments are always Razorpay (database check). */
public enum PaymentPurpose {
    ORDER, PARTY_HALL_ADVANCE, PARTY_HALL_BALANCE;

    public boolean isHall() {
        return this != ORDER;
    }
}
