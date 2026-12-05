import type { CheckoutOrder } from "../api/store";

const KEY = "vee-order-receipt";

export type ReceiptReference = { orderNumber: number; receiptToken: string };

export function saveReceipt(order: CheckoutOrder) {
  try {
    sessionStorage.setItem(
      KEY,
      JSON.stringify({
        orderNumber: order.orderNumber,
        receiptToken: order.receiptToken,
      }),
    );
  } catch {
    // The just-placed confirmation still works if browser storage is disabled.
  }
}

export function readReceipt(): ReceiptReference | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || "null");
    // The token is opaque here: the store adapter defines and checks its
    // format, and answers 404 for one it cannot use (e.g. an old backend's).
    if (
      Number.isSafeInteger(value?.orderNumber) &&
      value.orderNumber > 0 &&
      typeof value.receiptToken === "string" &&
      value.receiptToken.length > 0 &&
      value.receiptToken.length <= 512
    )
      return value;
  } catch {
    // Treat unavailable or corrupt tab storage as no receipt.
  }
  return null;
}

export function clearReceipt() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Storage may be disabled.
  }
}
