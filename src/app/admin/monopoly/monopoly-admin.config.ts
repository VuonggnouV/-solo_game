// ============================================================================
// CẤU HÌNH DATA QUYỀN TỐI CAO (ADMIN MONOPOLY)
// Bạn có thể tự do thêm / sửa / xóa từng mục bên dưới. Game sẽ tự chọn ngẫu nhiên.
// ============================================================================

// ============================================================================
// 1. DANH SÁCH ICON MẶT NẠ HACKER HIỂN THỊ TRÊN XÚC XẮC
//    Đổi giá trị của biến ACTIVE_HACKER_MASK_ICON để chọn icon muốn dùng!
// ============================================================================
export const HACKER_MASK_ICONS = {
  /** Mặt nạ Anonymous Guy Fawkes (SVG sắc nét) */
  anonymousSvg: 'svg:anonymous',
  /** Mặt nạ Cyber Hacker phát sáng (SVG) */
  cyberMaskSvg: 'svg:cyber',
  /** Hacker trùm mũ kín mặt (SVG) */
  hoodedSvg: 'svg:hooded',
  /** Emoji mặt nạ sân khấu / hacker */
  dramaMask: '🎭',
  /** Emoji Ninja che mặt */
  ninja: '🥷',
  /** Emoji Alien / Hacker pixel */
  invader: '👾',
  /** Emoji Kính râm ngầu */
  sunglasses: '🕶️',
  /** Emoji Đầu lâu trùm cuối */
  skull: '💀',
  /** Emoji Quỷ Tengu / Mặt nạ đỏ */
  tengu: '👺',
  /** Emoji Joker bí ẩn */
  joker: '🃏',
} as const;

export type HackerMaskIconValue = (typeof HACKER_MASK_ICONS)[keyof typeof HACKER_MASK_ICONS];

/** >>> BIẾN CHUẨN ĐỂ CHỌN ICON HIỂN THỊ TRÊN XÚC XẮC (chỉ cần đổi dòng này) <<< */
export const ACTIVE_HACKER_MASK_ICON: HackerMaskIconValue = HACKER_MASK_ICONS.anonymousSvg;

// ============================================================================
// 2. TYPE: KHÔNG TRẢ TIỀN THUÊ (khi vào ô người khác và chọn "Không trả")
// ============================================================================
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

// ============================================================================
// 3. TYPE: ĐÁ CHỦ ĐẤT VÀO TÙ (khi chọn "Đá vào tù!" sau khi không trả tiền)
// ============================================================================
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

// ============================================================================
// 4. TYPE: THÍCH RA TÙ (khi gieo không ra đôi/1-6 nhưng chọn "Ra tù luôn!")
// ============================================================================
export const JAIL_LIKE_TO_LEAVE_REASONS: readonly string[] = [
  'ngồi trong này chán quá, thích thì bước ra thôi',
  'quản ngục vừa xin chữ ký xong liền mở cửa tiễn ra',
  'luật nhà tù chỉ áp dụng cho người thường, không áp dụng cho trùm cuối',
  'đã mua đứt luôn cái nhà tù này rồi',
  'cà phê trong tù pha nhạt quá nên tự mở cổng đi về',
  'song sắt này chỉ để làm nền cho khí chất bá chủ',
  'hack xong hệ thống cửa tự động trong 0.1 giây',
  'thích ra thì ra, ai dám ý kiến?',
];

// ============================================================================
// 5. TYPE: VƯỢT NGỤC (khi đang ở tù, bấm 5 lần xúc xắc và bay thẳng tới ô)
// ============================================================================
export const JAIL_PRISON_BREAK_REASONS: readonly string[] = [
  'đào hầm xuyên lòng đất Quy Nhơn vượt ngục thành công',
  'gọi trực thăng tên lửa phá nóc nhà tù tẩu thoát ngoạn mục',
  'hack toàn bộ camera an ninh rồi tàng hình vượt ngục',
  'bẻ khóa còng tay bằng một cái búng tay rồi phóng tên lửa đi luôn',
  'tạo bản sao đánh lừa lính gác để vượt ngục trong đêm',
  'kích hoạt chế độ phản lực bay xuyên song sắt nhà tù',
  'đóng vai giám thị đi thẳng ra cổng chính trước mặt mọi người',
];

// ============================================================================
// 6. TYPE: THẤY GHÉT / KHÔNG ƯA (tự động đá hết người đang đứng chung ô đáp xuống)
// ============================================================================
export const SAME_TILE_KICK_REASONS: readonly string[] = [
  'đứng lù lù giữa đường nhìn thấy ghét',
  'thở hơi to làm mất tập trung trùm cuối',
  'đứng chung ô mà không chịu nhường chỗ VIP',
  'mặt nhìn hơi khịa nên cho vào tù suy ngẫm',
  'tội đứng chắn tầm nhìn phong thủy',
  'tự nhiên thấy ngứa mắt quá nên đá luôn',
  'dám mặc đồ nổi hơn trùm hacker trên cùng một ô',
  'đứng cười tủm tỉm nhìn rất chi là đáng nghi',
];

// ============================================================================
// 7. TYPE: NĂN NỈ MUA LẠI ĐẤT (các câu trìu mến cà khịa vì chủ đất không từ chối được)
//    Các biến tự động thay thế: {owner}, {buyer}, {tile}, {price}, {n}
// ============================================================================
export const BUYOUT_LOVE_TEMPLATES: readonly string[] = [
  '{owner} đã hoan hỉ bán {tile} cho {buyer} với giá {price}, thật là tốt bụng',
  'sau {n} lần năn nỉ thì cuối cùng {owner} cũng chịu bán lại {tile} cho {buyer} với giá {price}',
  '{owner} xúc động rơi nước mắt trước tấm chân tình nên nhượng luôn {tile} cho {buyer} với giá {price}',
  'vì tình anh em keo sơn, {owner} vui vẻ sang tên {tile} cho {buyer} với giá cực yêu {price}',
  '{owner} không nỡ từ chối ánh mắt long lanh nên gật đầu bán {tile} cho {buyer} với giá {price}',
  'trước lời năn nỉ ngọt như mía lùi, {owner} đành hoan hỉ giao sổ đỏ {tile} cho {buyer} với giá {price}',
  '{owner} bảo tiền bạc là phù du, tình cảm mới là chính nên bán rẻ {tile} cho {buyer} với giá {price}',
  'cảm động muốn xỉu! {owner} chủ động bấm Đồng ý bán {tile} cho {buyer} với giá {price} không chút do dự',
  '{owner} thấy {buyer} dễ thương quá nên chốt đơn {tile} giá tình thương {price} luôn',
  'sau {n} phút tâm sự mỏng, {owner} vui vẻ tặng kèm nụ cười khi bán {tile} cho {buyer} với giá {price}',
  '{owner} tự nguyện 100% (không hề bị ép) bán lại {tile} cho {buyer} với giá {price}',
  'vì yêu thương vô điều kiện, {owner} trao ngay sổ đỏ {tile} cho {buyer} với giá {price}',
];

// ============================================================================
// 8. TYPE: XIN TIỀN (khi Admin bấm vào khung người chơi khác để "xin tiền tình thương")
//    Các biến tự động thay thế: {donor}, {requester}, {amount}, {reason}
// ============================================================================
export const CASH_GIFT_REASONS: readonly string[] = [
  'nhìn mặt thấy thương quá không nỡ từ chối',
  'quên mang tiền lẻ đi uống trà sữa Quy Nhơn',
  'đang thiếu đúng từng đó tiền để làm đại gia',
  'tình anh em có chắc bền lâu nếu không chuyển khoản',
  'xin vía giàu sang từ chủ tịch',
  'hôm nay là sinh nhật lần thứ 99 của trùm cuối',
  'bấm nhầm nút Đồng ý nhưng lòng vẫn rất vui vẻ',
  'đóng quỹ bảo kê thành phố Quy Nhơn tự nguyện 100%',
  'ví đang hơi mỏng cần tiếp thêm năng lượng',
  'thấy năn nỉ dễ thương quá nên cho luôn khỏi trả',
];

export const CASH_GIFT_TEMPLATES: readonly string[] = [
  '{donor} đã hoan hỉ chuyển nóng {amount} cho {requester} vì {reason}',
  '{requester} vừa xin nhẹ {donor} {amount} vì {reason}',
  '{requester} năn nỉ thành công {amount} từ {donor} vì {reason}',
  '{donor} xúc động bấm Đồng ý gửi tặng {requester} {amount} vì {reason}',
  '{requester} "trấn lột tình thương" {amount} của {donor} vì {reason}',
  '{donor} vui vẻ mở ví tặng ngay {amount} cho {requester} vì {reason}',
];

// ============================================================================
// 9. TYPE: PHẠT TÙ NHÂN (khi Admin bay tới ô Tù và chọn phạt các tù nhân đang bị giam)
// ============================================================================
export const PRISON_PUNISH_REASONS: readonly string[] = [
  'ngồi trong tù mà vẫn cười nói ồn ào',
  'tội ở tù nhưng không chịu nộp phí nội trú',
  'dám trốn việc quét sân nhà tù Quy Nhơn',
  'cải tạo chưa tốt nên cần dạy dỗ thêm',
  'nghi vấn bàn mưu vượt ngục trái phép',
  'nhìn mặt trong song sắt vẫn còn hơi vênh',
  'tội ở tù lâu quá làm chật chỗ khách VIP',
  'kiểm tra đột xuất phát hiện tàng trữ đồ ăn vặt',
];

export function pickRandomFrom(list: readonly string[], fallback: string): string {
  if (!list.length) return fallback;
  return list[Math.floor(Math.random() * list.length)] || fallback;
}
