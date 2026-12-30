import {
  CardId,
  ComboAnalysis,
  ComboType,
  RANK_LABELS,
  SUIT_SYMBOLS,
  SuitIndex,
  TablePlay,
} from '../models/tien-len.models';

export function getCardRank(card: CardId): number {
  return Math.floor(card / 4);
}

export function getCardSuit(card: CardId): SuitIndex {
  return (card % 4) as SuitIndex;
}

export function isRedSuit(card: CardId): boolean {
  const suit = getCardSuit(card);
  return suit === 2 || suit === 3;
}

export function formatCardLabel(card: CardId): string {
  return `${RANK_LABELS[getCardRank(card)]}${SUIT_SYMBOLS[getCardSuit(card)]}`;
}

export function normalizeCards(cards: readonly CardId[]): CardId[] {
  const unique = Array.from(
    new Set(cards.filter((c) => Number.isInteger(c) && c >= 0 && c <= 51))
  );
  unique.sort((a, b) => a - b);
  return unique;
}

/**
 * Phân tích tổ hợp bài theo chuẩn Tiến Lên Miền Nam.
 * Phải khớp 100% với hàm SQL `public.tl_analyze_combo`.
 */
export function analyzeCombo(rawCards: readonly CardId[]): ComboAnalysis {
  const cards = normalizeCards(rawCards);
  if (cards.length === 0 || cards.length !== rawCards.length) {
    return { valid: false };
  }

  const len = cards.length;
  const ranks = cards.map(getCardRank);
  const highCard = cards[len - 1];
  const highRank = ranks[len - 1];

  if (len === 1) {
    return { valid: true, type: 'single', length: 1, highCard, highRank };
  }

  if (len === 2 && ranks[0] === ranks[1]) {
    return { valid: true, type: 'pair', length: 2, highCard, highRank };
  }

  if (len === 3 && ranks[0] === ranks[1] && ranks[1] === ranks[2]) {
    return { valid: true, type: 'triple', length: 3, highCard, highRank };
  }

  if (len === 4 && ranks[0] === ranks[1] && ranks[1] === ranks[2] && ranks[2] === ranks[3]) {
    return { valid: true, type: 'four_of_a_kind', length: 4, highCard, highRank };
  }

  // Sảnh >= 3 lá liên tiếp, không chứa 2 (rank 12)
  if (len >= 3 && highRank < 12) {
    let isStraight = true;
    for (let i = 1; i < len; i++) {
      if (ranks[i] !== ranks[i - 1] + 1) {
        isStraight = false;
        break;
      }
    }
    if (isStraight) {
      return { valid: true, type: 'straight', length: len, highCard, highRank };
    }
  }

  // 3 đôi thông (6 lá) hoặc 4 đôi thông (8 lá), không chứa 2
  if ((len === 6 || len === 8) && highRank < 12) {
    let isPairStraight = true;
    const pairCount = len / 2;
    for (let i = 0; i < pairCount; i++) {
      if (ranks[i * 2] !== ranks[i * 2 + 1]) {
        isPairStraight = false;
        break;
      }
      if (i > 0 && ranks[i * 2] !== ranks[(i - 1) * 2] + 1) {
        isPairStraight = false;
        break;
      }
    }
    if (isPairStraight) {
      const type: ComboType = len === 6 ? 'three_pair_straight' : 'four_pair_straight';
      return { valid: true, type, length: len, highCard, highRank };
    }
  }

  return { valid: false };
}

/**
 * Kiểm tra tổ hợp `play` có chặn được `table` theo luật Tiến Lên Miền Nam không.
 * Khớp 100% với hàm SQL `public.tl_can_beat`.
 */
export function canBeat(
  play: ComboAnalysis,
  table: Pick<TablePlay, 'type' | 'length' | 'highCard' | 'highRank'> | null
): boolean {
  if (!play.valid || !play.type || play.highCard === undefined || play.highRank === undefined) {
    return false;
  }

  if (!table) {
    return true;
  }

  if (play.type === table.type) {
    if (play.type === 'straight' && play.length !== table.length) {
      return false;
    }
    return play.highCard > table.highCard;
  }

  // Chặt 1 cây Heo (2)
  if (table.type === 'single' && table.highRank === 12) {
    return (
      play.type === 'three_pair_straight' ||
      play.type === 'four_of_a_kind' ||
      play.type === 'four_pair_straight'
    );
  }

  // Chặt đôi Heo (2)
  if (table.type === 'pair' && table.highRank === 12) {
    return play.type === 'four_of_a_kind' || play.type === 'four_pair_straight';
  }

  // Chặt 3 đôi thông
  if (table.type === 'three_pair_straight') {
    return play.type === 'four_of_a_kind' || play.type === 'four_pair_straight';
  }

  // Chặt Tứ quý
  if (table.type === 'four_of_a_kind') {
    return play.type === 'four_pair_straight';
  }

  return false;
}

export function validateSelection(
  selected: readonly CardId[],
  table: TablePlay | null,
  mustInclude3S: boolean
): { valid: boolean; combo: ComboAnalysis; reason?: string } {
  const cards = normalizeCards(selected);
  if (cards.length === 0) {
    return { valid: false, combo: { valid: false }, reason: 'Chọn lá bài để đánh' };
  }
  if (mustInclude3S && !cards.includes(0)) {
    return {
      valid: false,
      combo: { valid: false },
      reason: 'Lượt đầu ván 1 bắt buộc có 3♠',
    };
  }
  const combo = analyzeCombo(cards);
  if (!combo.valid) {
    return { valid: false, combo, reason: 'Tổ hợp bài không hợp lệ' };
  }
  if (!canBeat(combo, table)) {
    return { valid: false, combo, reason: 'Chưa đủ mạnh để chặn bài trên bàn' };
  }
  return { valid: true, combo };
}

/**
 * Tìm danh sách các nước đi gợi ý hợp lệ (sắp từ nhẹ đến mạnh) để nút "Gợi ý" xoay vòng qua.
 */
export function findHints(
  rawHand: readonly CardId[],
  table: TablePlay | null,
  mustInclude3S: boolean
): CardId[][] {
  const hand = normalizeCards(rawHand);
  if (hand.length === 0) return [];

  const byRank = new Map<number, CardId[]>();
  for (const c of hand) {
    const r = getCardRank(c);
    const arr = byRank.get(r) ?? [];
    arr.push(c);
    byRank.set(r, arr);
  }

  const hints: CardId[][] = [];

  if (!table) {
    if (mustInclude3S) {
      if (!hand.includes(0)) return [];
      // Sảnh bắt đầu từ 3♠
      const run: CardId[] = [0];
      for (let r = 1; r <= 11; r++) {
        const list = byRank.get(r);
        if (list && list.length > 0) run.push(list[0]);
        else break;
      }
      if (run.length >= 3) hints.push(run);

      const threes = byRank.get(0) ?? [];
      if (threes.length >= 2) hints.push(threes.slice(0, 2));
      if (threes.length >= 3) hints.push(threes.slice(0, 3));
      hints.push([0]);
      return hints;
    }

    // Nếu cả tay bài là 1 tổ hợp hợp lệ -> gợi ý đánh hết luôn
    if (analyzeCombo(hand).valid) {
      hints.push([...hand]);
    }

    // Gợi ý sảnh dài nhất
    let bestStraight: CardId[] = [];
    for (let r = 0; r <= 9; r++) {
      if (!byRank.has(r)) continue;
      const run: CardId[] = [byRank.get(r)![0]];
      for (let r2 = r + 1; r2 <= 11; r2++) {
        const list = byRank.get(r2);
        if (list && list.length > 0) run.push(list[0]);
        else break;
      }
      if (run.length >= 3 && run.length > bestStraight.length) {
        bestStraight = run;
      }
    }
    if (bestStraight.length >= 3) hints.push(bestStraight);

    // Gợi ý đôi nhỏ nhất, sám nhỏ nhất, lá nhỏ nhất
    for (let r = 0; r <= 12; r++) {
      const g = byRank.get(r);
      if (g && g.length === 2) {
        hints.push([...g]);
        break;
      }
    }
    for (let r = 0; r <= 12; r++) {
      const g = byRank.get(r);
      if (g && g.length === 3) {
        hints.push([...g]);
        break;
      }
    }
    hints.push([hand[0]]);
    return hints;
  }

  // Chặn cùng loại
  if (table.type === 'single') {
    for (const c of hand) {
      if (c > table.highCard) hints.push([c]);
    }
  } else if (table.type === 'pair') {
    for (let r = table.highRank; r <= 12; r++) {
      const g = byRank.get(r);
      if (!g || g.length < 2) continue;
      if (r === table.highRank) {
        if (g[g.length - 1] > table.highCard) {
          hints.push([g[0], g[g.length - 1]]);
        }
      } else {
        hints.push([g[0], g[1]]);
      }
    }
  } else if (table.type === 'triple') {
    for (let r = table.highRank + 1; r <= 12; r++) {
      const g = byRank.get(r);
      if (g && g.length >= 3) hints.push([g[0], g[1], g[2]]);
    }
  } else if (table.type === 'straight') {
    const len = table.length;
    for (let r = 0; r <= 12 - len; r++) {
      if (r + len - 1 < table.highRank) continue;
      const run: CardId[] = [];
      let ok = true;
      for (let k = 0; k < len; k++) {
        const g = byRank.get(r + k);
        if (!g || g.length === 0) {
          ok = false;
          break;
        }
        if (k === len - 1 && r + k === table.highRank) {
          const higher = g.find((c) => c > table.highCard);
          if (higher === undefined) {
            ok = false;
            break;
          }
          run.push(higher);
        } else {
          run.push(g[0]);
        }
      }
      if (ok) hints.push(run);
    }
  }

  // Chặt Heo / Hàng
  const canUseSpecial =
    ((table.type === 'single' || table.type === 'pair') && table.highRank === 12) ||
    table.type === 'three_pair_straight' ||
    table.type === 'four_of_a_kind' ||
    table.type === 'four_pair_straight';

  if (canUseSpecial) {
    // 3 đôi thông
    for (let r = 0; r <= 9; r++) {
      const g0 = byRank.get(r);
      const g1 = byRank.get(r + 1);
      const g2 = byRank.get(r + 2);
      if (g0 && g0.length >= 2 && g1 && g1.length >= 2 && g2 && g2.length >= 2) {
        const cand = [g0[0], g0[1], g1[0], g1[1], g2[0], g2[1]];
        if (canBeat(analyzeCombo(cand), table)) hints.push(cand);
      }
    }

    // Tứ quý
    for (let r = 0; r <= 12; r++) {
      const g = byRank.get(r);
      if (g && g.length === 4 && canBeat(analyzeCombo(g), table)) {
        hints.push([...g]);
      }
    }

    // 4 đôi thông
    for (let r = 0; r <= 8; r++) {
      const groups = [byRank.get(r), byRank.get(r + 1), byRank.get(r + 2), byRank.get(r + 3)];
      if (groups.every((g) => g && g.length >= 2)) {
        const cand = groups.flatMap((g) => [g![0], g![1]]);
        if (canBeat(analyzeCombo(cand), table)) hints.push(cand);
      }
    }
  }

  return hints;
}

/**
 * Xếp bài theo 2 chế độ:
 * - 'rank': tăng dần 3 -> 2 (mặc định)
 * - 'grouped': gom Sảnh / Tứ quý / Sám / Đôi lên trước, rác xếp sau
 */
export function sortHand(rawHand: readonly CardId[], mode: 'rank' | 'grouped'): CardId[] {
  const hand = normalizeCards(rawHand);
  if (mode === 'rank') return hand;

  const remaining = new Set<CardId>(hand);
  const grouped: CardId[] = [];

  const getRankMap = () => {
    const map = new Map<number, CardId[]>();
    for (const c of remaining) {
      const r = getCardRank(c);
      const arr = map.get(r) ?? [];
      arr.push(c);
      map.set(r, arr);
    }
    return map;
  };

  // 1. Gom Tứ quý và Sám cô
  const map1 = getRankMap();
  for (let r = 0; r <= 12; r++) {
    const g = map1.get(r);
    if (g && g.length >= 3) {
      for (const c of g) {
        grouped.push(c);
        remaining.delete(c);
      }
    }
  }

  // 2. Gom Sảnh >= 3 lá từ phần còn lại
  let foundStraight = true;
  while (foundStraight) {
    foundStraight = false;
    const map = getRankMap();
    for (let r = 0; r <= 9; r++) {
      if (!map.has(r)) continue;
      const run: CardId[] = [map.get(r)![0]];
      for (let r2 = r + 1; r2 <= 11; r2++) {
        const list = map.get(r2);
        if (list && list.length > 0) run.push(list[0]);
        else break;
      }
      if (run.length >= 3) {
        for (const c of run) {
          grouped.push(c);
          remaining.delete(c);
        }
        foundStraight = true;
        break;
      }
    }
  }

  // 3. Gom Đôi
  const map2 = getRankMap();
  for (let r = 0; r <= 12; r++) {
    const g = map2.get(r);
    if (g && g.length === 2) {
      for (const c of g) {
        grouped.push(c);
        remaining.delete(c);
      }
    }
  }

  // 4. Phần rác còn lại tăng dần
  const leftovers = Array.from(remaining).sort((a, b) => a - b);
  return [...grouped, ...leftovers];
}

function groupByRank(hand: readonly CardId[]): Map<number, CardId[]> {
  const map = new Map<number, CardId[]>();
  for (const c of hand) {
    const r = getCardRank(c);
    const arr = map.get(r) ?? [];
    arr.push(c);
    map.set(r, arr);
  }
  return map;
}

function findWinningStraightWithCard(
  card: CardId,
  byRank: Map<number, CardId[]>,
  table: TablePlay
): CardId[] | null {
  const rank = getCardRank(card);
  const len = table.length;
  if (rank >= 12 || len < 3) return null;

  // Ưu tiên sảnh bắt đầu từ `card`, sau đó mới thử các vị trí dịch trái
  const maxStart = Math.min(rank, 12 - len);
  const minStart = Math.max(0, rank - len + 1);
  const candidateStarts: number[] = [];
  if (maxStart >= minStart && maxStart === rank) {
    candidateStarts.push(rank);
  }
  for (let s = minStart; s <= maxStart; s++) {
    if (s !== rank) candidateStarts.push(s);
  }

  for (const start of candidateStarts) {
    const end = start + len - 1;
    if (end < table.highRank) continue;

    const run: CardId[] = [];
    let ok = true;
    for (let r = start; r <= end; r++) {
      if (r === rank) {
        run.push(card);
        continue;
      }
      const g = byRank.get(r);
      if (!g || g.length === 0) {
        ok = false;
        break;
      }
      if (r === end && end === table.highRank) {
        const higher = g.find((c) => c > table.highCard);
        if (higher === undefined) {
          ok = false;
          break;
        }
        run.push(higher);
      } else {
        run.push(g[0]);
      }
    }

    if (ok) {
      const sorted = run.sort((a, b) => a - b);
      if (canBeat(analyzeCombo(sorted), table)) {
        return sorted;
      }
    }
  }

  return null;
}

function findPairStraightWithCard(
  card: CardId,
  byRank: Map<number, CardId[]>,
  pairCount: 3 | 4,
  table: TablePlay
): CardId[] | null {
  const rank = getCardRank(card);
  if (rank >= 12) return null;

  const maxStart = Math.min(rank, 12 - pairCount);
  const minStart = Math.max(0, rank - pairCount + 1);

  for (let start = maxStart; start >= minStart; start--) {
    const end = start + pairCount - 1;
    const cand: CardId[] = [];
    let ok = true;

    for (let r = start; r <= end; r++) {
      const g = byRank.get(r);
      if (!g || g.length < 2) {
        ok = false;
        break;
      }
      if (r === rank) {
        const partner =
          r === end && table.type === (pairCount === 3 ? 'three_pair_straight' : 'four_pair_straight')
            ? g.find((c) => c !== card && Math.max(c, card) > table.highCard) ?? g.find((c) => c !== card)
            : g.find((c) => c !== card);
        if (partner === undefined) {
          ok = false;
          break;
        }
        cand.push(card, partner);
      } else if (
        r === end &&
        table.type === (pairCount === 3 ? 'three_pair_straight' : 'four_pair_straight') &&
        r === table.highRank
      ) {
        const higher = g.find((c) => c > table.highCard);
        const lower = g.find((c) => c !== higher);
        if (higher === undefined || lower === undefined) {
          ok = false;
          break;
        }
        cand.push(lower, higher);
      } else {
        cand.push(g[0], g[1]);
      }
    }

    if (ok) {
      const sorted = cand.sort((a, b) => a - b);
      if (canBeat(analyzeCombo(sorted), table)) {
        return sorted;
      }
    }
  }

  return null;
}

function findWinningChopWithCard(
  card: CardId,
  byRank: Map<number, CardId[]>,
  table: TablePlay
): CardId[] | null {
  const rank = getCardRank(card);
  const sameRank = byRank.get(rank) ?? [];

  // Ưu tiên từ hàng nhỏ đến lớn: 3 đôi thông -> Tứ quý -> 4 đôi thông
  const threePairs = findPairStraightWithCard(card, byRank, 3, table);
  if (threePairs) return threePairs;

  if (sameRank.length === 4 && canBeat(analyzeCombo(sameRank), table)) {
    return [...sameRank];
  }

  const fourPairs = findPairStraightWithCard(card, byRank, 4, table);
  if (fourPairs) return fourPairs;

  return null;
}

function findFreeTurnComboWithCard(
  card: CardId,
  currentSelected: readonly CardId[],
  byRank: Map<number, CardId[]>,
  mustInclude3S: boolean
): CardId[] {
  const rank = getCardRank(card);
  const sameRank = byRank.get(rank) ?? [];

  if (mustInclude3S) {
    // Bắt buộc chứa 3♠ (card 0)
    if (rank < 12 && byRank.get(0)?.includes(0)) {
      const run: CardId[] = [0];
      for (let r = 1; r <= 11; r++) {
        if (r === rank) {
          run.push(card);
          continue;
        }
        const g = byRank.get(r);
        if (g && g.length > 0) run.push(g[0]);
        else break;
      }
      if (run.length >= 3 && run.includes(card)) {
        return run.sort((a, b) => a - b);
      }
    }
    if (rank === 0 && sameRank.length >= 2) {
      return [...sameRank];
    }
    return [card];
  }

  // 1. Ưu tiên Sảnh (>= 3 lá, không chứa 2)
  if (rank < 12) {
    // Ưu tiên sảnh bắt đầu từ `card`
    const forward: CardId[] = [card];
    for (let r = rank + 1; r <= 11; r++) {
      const g = byRank.get(r);
      if (g && g.length > 0) forward.push(g[0]);
      else break;
    }
    if (forward.length >= 3) {
      return forward.sort((a, b) => a - b);
    }

    // Nếu bấm vào lá giữa/cuối của sảnh -> gom cả dãy liên tiếp chứa `card`
    let start = rank;
    while (start > 0 && (byRank.get(start - 1)?.length ?? 0) > 0) {
      start--;
    }
    let end = rank;
    while (end < 11 && (byRank.get(end + 1)?.length ?? 0) > 0) {
      end++;
    }
    if (end - start + 1 >= 3) {
      const fullRun: CardId[] = [];
      for (let r = start; r <= end; r++) {
        fullRun.push(r === rank ? card : byRank.get(r)![0]);
      }
      return fullRun.sort((a, b) => a - b);
    }
  }

  // 2. Sau đó gom tất cả lá cùng số (Tứ quý -> Sám cô -> Đôi)
  if (sameRank.length >= 2) {
    return [...sameRank];
  }

  return [card];
}

/**
 * Xử lý chọn bài thông minh khi click 1 lá bài:
 * - Đi đầu / đi vòng mới (table === null): chạm 1 phát ưu tiên Sảnh -> Đôi -> Rác; bấm lại hạ cả bộ.
 * - Bàn đánh lẻ (không phải 2): bấm lá mới tự thay lá cũ; bàn là 2 thì hỗ trợ nhấc cả bộ chặt (3/4 đôi thông, Tứ quý).
 * - Bàn đánh Đôi / Sám / Sảnh / 3-4 đôi thông / Tứ quý: bấm 1 lá trong bộ hợp lệ tự nhấc cả bộ lên; bấm lại thì hạ cả bộ xuống.
 */
export function computeSmartSelection(
  card: CardId,
  currentSelected: readonly CardId[],
  rawHand: readonly CardId[],
  table: TablePlay | null,
  isMyTurn: boolean,
  mustInclude3S = false
): CardId[] {
  const hand = normalizeCards(rawHand);
  if (!hand.includes(card)) {
    return [...currentSelected];
  }

  const toggleSingle = (): CardId[] =>
    currentSelected.includes(card)
      ? currentSelected.filter((c) => c !== card)
      : [...currentSelected, card];

  if (!isMyTurn) {
    return toggleSingle();
  }

  const byRank = groupByRank(hand);
  const rank = getCardRank(card);
  const sameRank = byRank.get(rank) ?? [];

  // Khi click vào lá ĐÃ ĐƯỢC CHỌN -> chỉ hạ riêng lá đó xuống (không hạ cả cụm)
  if (currentSelected.includes(card)) {
    return currentSelected.filter((c) => c !== card);
  }

  if (!table) {
    if (currentSelected.length > 0) {
      const selectedRanks = new Set(currentSelected.map(getCardRank));
      const sameRankSelected = selectedRanks.has(rank);
      const adjacentToCombo =
        currentSelected.length >= 2 &&
        rank < 12 &&
        !selectedRanks.has(12) &&
        (selectedRanks.has(rank - 1) || selectedRanks.has(rank + 1));

      if (sameRankSelected || adjacentToCombo) {
        return [...currentSelected, card].sort((a, b) => a - b);
      }
    }
    return findFreeTurnComboWithCard(card, currentSelected, byRank, mustInclude3S);
  }

  if (table.type === 'single') {
    // Nếu bàn là Heo (2) và bấm vào lá không phải 2 nằm trong bộ chặt -> nhấc cả bộ chặt
    if (table.highRank === 12 && rank < 12) {
      const chop = findWinningChopWithCard(card, byRank, table);
      if (chop) return chop;
    }
    return [card];
  }

  if (table.type === 'pair') {
    if (sameRank.length >= 2) {
      const others = sameRank.filter((c) => c !== card);
      for (const partner of others) {
        const pair = [card, partner].sort((a, b) => a - b);
        if (canBeat(analyzeCombo(pair), table)) {
          return pair;
        }
      }
    }

    if (table.highRank === 12) {
      const chop = findWinningChopWithCard(card, byRank, table);
      if (chop) return chop;
    }

    return [card];
  }

  if (table.type === 'triple') {
    if (sameRank.length >= 3) {
      const others = sameRank.filter((c) => c !== card);
      const triple = [card, others[0], others[1]].sort((a, b) => a - b);
      if (canBeat(analyzeCombo(triple), table)) {
        return triple;
      }
    }
    return [card];
  }

  if (table.type === 'straight') {
    const straight = findWinningStraightWithCard(card, byRank, table);
    if (straight) return straight;
    return [card];
  }

  if (
    table.type === 'three_pair_straight' ||
    table.type === 'four_of_a_kind' ||
    table.type === 'four_pair_straight'
  ) {
    const chop = findWinningChopWithCard(card, byRank, table);
    if (chop) return chop;
    return [card];
  }

  return toggleSingle();
}
