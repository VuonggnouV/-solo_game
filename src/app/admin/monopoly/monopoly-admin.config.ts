/**
 * Danh sách lý do hài hước cho quyền tối cao (có thể thêm / sửa / xóa trực tiếp tại đây).
 * Trong game hệ thống sẽ chọn ngẫu nhiên 1 câu từ danh sách này.
 */
export const RENT_SKIP_EXCUSES: readonly string[] = [
  'quên mang ví ở nhà',
  'đang bận hack hệ thống ngân hàng',
  'mạng lag nên giao dịch bị hủy',
  'tiền đang kẹt trong chứng khoán',
  'sổ đỏ ô này chưa thấy công chứng',
  'chủ đất thu giá cắt cổ quá',
  'hôm nay đẹp trời nên miễn phí',
  'thẻ ngân hàng đang bảo trì định kỳ',
  'đang giảm cân nên không mang tiền nặng túi',
  'chủ đất nhìn hơi khó ưa',
  'vừa chuyển nhầm tiền sang tài khoản bí mật',
  'có thẻ VIP miễn phí toàn thành phố Quy Nhơn',
];

export const JAIL_OWNER_REASONS: readonly string[] = [
  'tội đòi tiền thuê quá gắt',
  'nghi vấn trốn thuế bất động sản',
  'xây nhà không phép tại Quy Nhơn',
  'dám nhìn đểu trùm hacker',
  'tội làm chủ đất mà không giảm giá cho khách VIP',
  'vi phạm quy định thu phí vô lý',
  'tàng trữ quá nhiều sổ đỏ trái phép',
  'tội dám cản đường đại gia đi dạo',
];

export function pickRandomFrom(list: readonly string[], fallback: string): string {
  if (!list.length) return fallback;
  return list[Math.floor(Math.random() * list.length)] || fallback;
}
