/** Student balance values shared by server code and the UI (client-safe). */
export const PAYMENT_METHODS = ['cash', 'eft', 'card'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]
export const isPaymentMethod = (v: unknown): v is PaymentMethod => (PAYMENT_METHODS as readonly unknown[]).includes(v)

/** pay: money taken now · balance: from the balance (debt allowed on request) · gift: free */
export const SALE_MODES = ['pay', 'balance', 'gift'] as const
export type SaleMode = (typeof SALE_MODES)[number]
export const isSaleMode = (v: unknown): v is SaleMode => (SALE_MODES as readonly unknown[]).includes(v)
