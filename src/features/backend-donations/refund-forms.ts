import { hasControlCharacter } from './forms';
import { parseMoney, type Donation } from './model';

export function refundableAmount(d: Donation) {
  return Math.max(
    0,
    (d.confirmedAmount ?? 0) -
      (d.refundedAmount ?? 0) -
      (d.reservedRefundAmount ?? 0) -
      (d.allocatedAmount ?? 0),
  );
}
export function refundRequestBody(
  d: Donation,
  input: {
    amount: string;
    reason: string;
    bank: string;
    account: string;
    holder: string;
  },
) {
  const amount = parseMoney(input.amount);
  if (amount > refundableAmount(d))
    throw new Error('Số tiền yêu cầu vượt phần còn được phép hoàn.');
  const reason = input.reason.trim();
  const bank = input.bank.trim().toUpperCase();
  const account = input.account.trim();
  const holder = input.holder.trim();
  if (!reason || reason.length > 2000 || hasControlCharacter(reason))
    throw new Error('Nhập lý do hợp lệ, tối đa 2.000 ký tự.');
  if (!/^[A-Z0-9]{2,20}$/.test(bank)) throw new Error('Chọn ngân hàng nhận hoàn.');
  if (!/^[A-Za-z0-9]{3,64}$/.test(account))
    throw new Error('Số tài khoản gồm 3–64 chữ hoặc số, không có khoảng trắng.');
  if (holder.length < 3 || holder.length > 120 || hasControlCharacter(holder))
    throw new Error('Nhập tên chủ tài khoản hợp lệ, từ 3–120 ký tự.');
  return {
    expectedVersion: d.version,
    amount,
    reason,
    destinationBankCode: bank,
    destinationAccountNumber: account,
    destinationHolderName: holder,
  };
}
