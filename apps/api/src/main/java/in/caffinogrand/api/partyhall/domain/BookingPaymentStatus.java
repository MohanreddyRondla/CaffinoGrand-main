package in.caffinogrand.api.partyhall.domain;

/** Only RECEIVED counts towards the advance paid. VOIDED corrects a mistaken entry without deleting it. */
public enum BookingPaymentStatus { PENDING, RECEIVED, FAILED, VOIDED }
