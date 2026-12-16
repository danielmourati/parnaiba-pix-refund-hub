import { createServerFn } from "@tanstack/react-start";
import { queryInput, submitPixInput, verifyCodeInput } from "./otp-bridge";
import { runRefundOp } from "./refund-ops.server";

export type { RefundStatus } from "./refund-ops.server";

export const searchCandidate = createServerFn({ method: "POST" })
  .inputValidator((d) => queryInput.parse(d))
  .handler(({ data }) => runRefundOp("searchCandidate", data));

export const requestCode = createServerFn({ method: "POST" })
  .inputValidator((d) => queryInput.parse(d))
  .handler(({ data }) => runRefundOp("requestCode", data));

export const verifyCode = createServerFn({ method: "POST" })
  .inputValidator((d) => verifyCodeInput.parse(d))
  .handler(({ data }) => runRefundOp("verifyCode", data));

export const submitPix = createServerFn({ method: "POST" })
  .inputValidator((d) => submitPixInput.parse(d))
  .handler(({ data }) => runRefundOp("submitPix", data));
