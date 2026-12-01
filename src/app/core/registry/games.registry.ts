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
    accentBg: 'from-cyan-500/25 via-slate-900 to-indigo-950/90',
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
    accentBg: 'from-slate-800/60 to-slate-900/90',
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
    accentBg: 'from-amber-500/25 via-red-950/60 to-slate-950/95',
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
    accentBg: 'from-slate-800/60 to-slate-900/90',
    badgeText: 'LOCKED',
    status: 'coming_soon',
  },
] as const;
