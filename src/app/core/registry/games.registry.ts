export interface GameEntry {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  route: string;
  icon: string;
  playersLabel: string;
  durationLabel: string;
  accentBg: string;
  badgeText: string;
  status: 'active' | 'coming_soon';
}

/**
 * Danh sách tập trung các mini-game trong nền tảng.
 * Để thêm game mới: chỉ cần thêm 1 object vào mảng này và đăng ký route tương ứng trong app.routes.ts.
 */
export const GAMES_REGISTRY: readonly GameEntry[] = [
  {
    id: 'chess',
    name: 'Cờ Vua',
    subtitle: 'Chess Multiplayer',
    description:
      'Đấu trí 1vs1 thời gian thực, đồng hồ 10 phút, hỗ trợ khán giả xem trực tiếp & thả cảm xúc.',
    route: '/chess',
    icon: '♟️',
    playersLabel: '2 người + Khán giả',
    durationLabel: '~10 phút',
    accentBg: 'arena-banner-chess',
    badgeText: 'ONLINE • MULTIPLAYER',
    status: 'active',
  },
  {
    id: 'war-chess',
    name: 'Cờ Vua 3D',
    subtitle: 'War Chess • Thành Cổ',
    description:
      'Cờ vua chiến trường 3D kiểu War Chess: chiến binh hành quân, giao chiến chém kiếm/phóng phép nổ mảnh & camera xoay 360°.',
    route: '/war-chess',
    icon: '⚔️',
    playersLabel: '3D Arena • Bot AI',
    durationLabel: '~10 phút',
    accentBg: 'arena-banner-xiangqi',
    badgeText: '3D • WAR CHESS',
    status: 'active',
  },
  {
    id: 'monopoly',
    name: 'Cờ Tỉ Phú',
    subtitle: 'Bản đồ Quy Nhơn 40 ô',
    description:
      'Mua đất đường phố Quy Nhơn, xây nhà & khách sạn, thẻ Cơ Hội/Khí Vận tuần tự, đấu giá phá sản cho 2–4 người chơi.',
    route: '/monopoly',
    icon: '🎲',
    playersLabel: '2–4 người + Khán giả',
    durationLabel: '60 phút',
    accentBg: 'arena-banner-chess',
    badgeText: 'ONLINE • MULTIPLAYER',
    status: 'active',
  },
  {
    id: 'tien-len',
    name: 'Tiến Lên Miền Nam',
    subtitle: 'Card Arena • Anti-Cheat',
    description:
      'Đánh bài Tiến Lên Miền Nam 2–4 người chế độ Nhất–Nhì–Ba–Bét, hỗ trợ Bot AI, Voice Chat và chống soi bài trên Server.',
    route: '/tien-len',
    icon: '🃏',
    playersLabel: '2–4 người + Bot AI',
    durationLabel: '~5 phút/ván',
    accentBg: 'arena-banner-chess',
    badgeText: 'ONLINE • MULTIPLAYER',
    status: 'active',
  },
  {
    id: 'caro',
    name: 'Cờ Caro',
    subtitle: 'Gomoku 5-in-a-row',
    description: 'Bàn cờ caro 15x15 kinh điển, đánh chặn 2 đầu cực căng với bạn bè.',
    route: '/caro',
    icon: '⭕',
    playersLabel: '2 người',
    durationLabel: '~3 phút',
    accentBg: 'arena-banner-locked',
    badgeText: 'LOCKED',
    status: 'coming_soon',
  },
  {
    id: 'xiangqi',
    name: 'Cờ Tướng',
    subtitle: 'Xiangqi Multiplayer',
    description:
      'Sở Hà Hán Giới — đại chiến Xe Pháo Mã chuẩn luật Việt Nam, đồng hồ 10 phút, khán giả & thả cảm xúc.',
    route: '/xiangqi',
    icon: '🏯',
    playersLabel: '2 người + Khán giả',
    durationLabel: '~10 phút',
    accentBg: 'arena-banner-xiangqi',
    badgeText: 'ONLINE • MULTIPLAYER',
    status: 'active',
  },
  {
    id: 'word-chain',
    name: 'Nối Từ',
    subtitle: 'Word Chain Battle',
    description: 'Đấu trí tiếng Việt tốc độ cao cùng nhiều người chơi trong cùng một phòng.',
    route: '/word-chain',
    icon: '💬',
    playersLabel: '2–8 người',
    durationLabel: '~5 phút',
    accentBg: 'arena-banner-locked',
    badgeText: 'LOCKED',
    status: 'coming_soon',
  },
] as const;
