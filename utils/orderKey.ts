/**
 * Idempotency-Key for POST /api/order: one per order being placed. Sending the same order again (dropped
 * connection, double click) returns the order that already exists instead of creating a second one.
 */
export const newOrderKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
