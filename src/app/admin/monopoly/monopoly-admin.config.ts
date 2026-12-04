const RENT_EXCUSES_STORAGE_KEY = 'monopoly_admin_rent_excuses_v1';
const JAIL_REASONS_STORAGE_KEY = 'monopoly_admin_jail_reasons_v1';

export const DEFAULT_RENT_SKIP_EXCUSES: readonly string[] = [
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

export const DEFAULT_JAIL_OWNER_REASONS: readonly string[] = [
  'tội đòi tiền thuê quá gắt',
  'nghi vấn trốn thuế bất động sản',
  'xây nhà không phép tại Quy Nhơn',
  'dám nhìn đểu trùm hacker',
  'tội làm chủ đất mà không giảm giá cho khách VIP',
  'vi phạm quy định thu phí vô lý',
  'tàng trữ quá nhiều sổ đỏ trái phép',
  'tội dám cản đường đại gia đi dạo',
];

function loadStringList(storageKey: string, fallback: readonly string[]): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [...fallback];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const cleaned = parsed
        .map((x) => (typeof x === 'string' ? x.trim() : ''))
        .filter((x) => x.length > 0);
      if (cleaned.length > 0) return cleaned;
    }
  } catch {
    // ignore storage errors
  }
  return [...fallback];
}

function saveStringList(storageKey: string, list: string[]): string[] {
  const cleaned = list.map((x) => x.trim()).filter((x) => x.length > 0);
  try {
    localStorage.setItem(storageKey, JSON.stringify(cleaned));
  } catch {
    // ignore storage errors
  }
  return cleaned;
}

export function loadRentSkipExcuses(): string[] {
  return loadStringList(RENT_EXCUSES_STORAGE_KEY, DEFAULT_RENT_SKIP_EXCUSES);
}

export function saveRentSkipExcuses(list: string[]): string[] {
  return saveStringList(RENT_EXCUSES_STORAGE_KEY, list);
}

export function resetRentSkipExcuses(): string[] {
  return saveStringList(RENT_EXCUSES_STORAGE_KEY, [...DEFAULT_RENT_SKIP_EXCUSES]);
}

export function loadJailOwnerReasons(): string[] {
  return loadStringList(JAIL_REASONS_STORAGE_KEY, DEFAULT_JAIL_OWNER_REASONS);
}

export function saveJailOwnerReasons(list: string[]): string[] {
  return saveStringList(JAIL_REASONS_STORAGE_KEY, list);
}

export function resetJailOwnerReasons(): string[] {
  return saveStringList(JAIL_REASONS_STORAGE_KEY, [...DEFAULT_JAIL_OWNER_REASONS]);
}

export function pickRandomFrom(list: readonly string[], fallback: string): string {
  if (!list.length) return fallback;
  return list[Math.floor(Math.random() * list.length)] || fallback;
}
