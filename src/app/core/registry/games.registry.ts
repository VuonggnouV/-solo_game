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
    accentBg: 'bg-neo-yellow',
    badgeText: 'Đang mở',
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
    accentBg: 'bg-neutral-200',
    badgeText: 'Sắp ra mắt',
    status: 'coming_soon',
  },
  {
    id: 'xiangqi',
    name: 'Cờ Tướng',
    subtitle: 'Chinese Chess',
    description: 'Sở Hà Hán Giới — đại chiến Xe Pháo Mã với luật chuẩn và đồng hồ bấm giờ.',
    route: '/xiangqi',
    icon: '🏯',
    playersLabel: '2 người + Khán giả',
    durationLabel: '~15 phút',
    accentBg: 'bg-neutral-200',
    badgeText: 'Sắp ra mắt',
    status: 'coming_soon',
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
    accentBg: 'bg-neutral-200',
    badgeText: 'Sắp ra mắt',
    status: 'coming_soon',
  },
] as const;
