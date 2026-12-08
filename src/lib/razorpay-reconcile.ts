export type RzpPaymentEntity = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  error_description?: string | null;
};

export function findExactCapturedPayment(
  items: readonly RzpPaymentEntity[],
  expectedAmountPaise: number,
): RzpPaymentEntity | undefined {
  return items.find(
    (x) =>
      x.status === "captured" &&
      x.currency.toUpperCase() === "INR" &&
      x.amount === expectedAmountPaise,
  );
}

export function findExactAuthorizedPayment(
  items: readonly RzpPaymentEntity[],
  expectedAmountPaise: number,
): RzpPaymentEntity | undefined {
  return items.find(
    (x) =>
      x.status === "authorized" &&
      x.currency.toUpperCase() === "INR" &&
      x.amount === expectedAmountPaise,
  );
}

export function findTerminalFailure(
  items: readonly RzpPaymentEntity[],
): RzpPaymentEntity | undefined {
  if (!items.length) return undefined;
  const allFailed = items.every((x) => x.status === "failed");
  if (!allFailed) return undefined;
  return items[items.length - 1];
}
