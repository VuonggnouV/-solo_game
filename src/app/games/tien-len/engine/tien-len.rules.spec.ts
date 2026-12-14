import {
  analyzeCombo,
  canBeat,
  computeSmartSelection,
  findHints,
  sortHand,
  validateSelection,
} from './tien-len.rules';
import { CardId, TablePlay } from '../models/tien-len.models';

// Helper tạo CardId từ rank (0=3..11=A, 12=2) và suit (0=♠,1=♣,2=♦,3=♥)
const card = (rank: number, suit: number): CardId => rank * 4 + suit;

describe('Tiến Lên Miền Nam Rules Engine', () => {
  it('nhận diện chính xác các tổ hợp hợp lệ', () => {
    expect(analyzeCombo([card(0, 0)]).type).toBe('single');
    expect(analyzeCombo([card(4, 0), card(4, 3)]).type).toBe('pair');
    expect(analyzeCombo([card(7, 0), card(7, 1), card(7, 2)]).type).toBe('triple');
    expect(analyzeCombo([card(9, 0), card(9, 1), card(9, 2), card(9, 3)]).type).toBe(
      'four_of_a_kind'
    );
    expect(analyzeCombo([card(0, 0), card(1, 2), card(2, 3), card(3, 1)]).type).toBe('straight');
    expect(
      analyzeCombo([
        card(1, 0),
        card(1, 1),
        card(2, 0),
        card(2, 2),
        card(3, 1),
        card(3, 3),
      ]).type
    ).toBe('three_pair_straight');
    expect(
      analyzeCombo([
        card(5, 0),
        card(5, 1),
        card(6, 0),
        card(6, 2),
        card(7, 1),
        card(7, 3),
        card(8, 0),
        card(8, 3),
      ]).type
    ).toBe('four_pair_straight');
  });

  it('từ chối sảnh chứa 2 hoặc tổ hợp không hợp lệ', () => {
    expect(analyzeCombo([card(10, 0), card(11, 1), card(12, 2)]).valid).toBe(false);
    expect(analyzeCombo([card(0, 0), card(2, 1), card(3, 2)]).valid).toBe(false);
    expect(analyzeCombo([]).valid).toBe(false);
  });

  it('xử lý chính xác luật chặt Heo và chặt Hàng', () => {
    const twoHearts: TablePlay = {
      seatIndex: 0,
      cards: [card(12, 3)],
      type: 'single',
      length: 1,
      highCard: card(12, 3),
      highRank: 12,
    };

    const pairTwos: TablePlay = {
      seatIndex: 0,
      cards: [card(12, 0), card(12, 3)],
      type: 'pair',
      length: 2,
      highCard: card(12, 3),
      highRank: 12,
    };

    const threePairs = analyzeCombo([
      card(0, 0),
      card(0, 1),
      card(1, 0),
      card(1, 1),
      card(2, 0),
      card(2, 1),
    ]);
    const fourKind = analyzeCombo([card(3, 0), card(3, 1), card(3, 2), card(3, 3)]);
    const fourPairs = analyzeCombo([
      card(4, 0),
      card(4, 1),
      card(5, 0),
      card(5, 1),
      card(6, 0),
      card(6, 1),
      card(7, 0),
      card(7, 1),
    ]);

    // 3 đôi thông chặt 1 cây 2 nhưng không chặt được đôi 2
    expect(canBeat(threePairs, twoHearts)).toBe(true);
    expect(canBeat(threePairs, pairTwos)).toBe(false);

    // Tứ quý chặt 1 cây 2, đôi 2, và 3 đôi thông
    expect(canBeat(fourKind, twoHearts)).toBe(true);
    expect(canBeat(fourKind, pairTwos)).toBe(true);
    expect(
      canBeat(fourKind, {
        seatIndex: 1,
        cards: [],
        type: 'three_pair_straight',
        length: 6,
        highCard: card(2, 1),
        highRank: 2,
      })
    ).toBe(true);

    // 4 đôi thông chặt Tứ quý
    expect(
      canBeat(fourPairs, {
        seatIndex: 1,
        cards: [],
        type: 'four_of_a_kind',
        length: 4,
        highCard: card(3, 3),
        highRank: 3,
      })
    ).toBe(true);
  });

  it('bắt buộc có 3♠ ở lượt đầu ván 1', () => {
    expect(validateSelection([card(0, 1)], null, true).valid).toBe(false);
    expect(validateSelection([card(0, 0)], null, true).valid).toBe(true);
  });

  it('gợi ý nước chặn hợp lệ và xếp bài không làm mất lá', () => {
    const hand = [
      card(0, 0),
      card(0, 2),
      card(1, 1),
      card(2, 3),
      card(12, 0),
      card(12, 3),
    ];
    const hints = findHints(hand, null, true);
    expect(hints.length).toBeGreaterThan(0);
    expect(hints.every((h) => h.includes(0))).toBe(true);

    const grouped = sortHand(hand, 'grouped');
    expect(grouped.length).toBe(hand.length);
    expect(new Set(grouped).size).toBe(hand.length);
  });

  it('chọn bài thông minh: tự thay lá lẻ, tự nhấc/hạ đôi và sám cô', () => {
    const hand = [
      card(3, 0), // 6♠
      card(7, 2), // 10♦
      card(9, 0), // Q♠
      card(9, 1), // Q♣
      card(9, 3), // Q♥
    ];

    const tableSeven: TablePlay = {
      seatIndex: 1,
      cards: [card(4, 0)],
      type: 'single',
      length: 1,
      highCard: card(4, 0),
      highRank: 4,
    };

    // Đang chọn 6♠, bấm 10♦ -> tự thả 6♠ xuống và chọn [10♦]
    const replaced = computeSmartSelection(card(7, 2), [card(3, 0)], hand, tableSeven, true);
    expect(replaced).toEqual([card(7, 2)]);

    // Bàn đánh 333 -> bấm 1 con Q tự lên cả 3 con Q; bấm lại 1 con Q tự xuống hết
    const tableTriple: TablePlay = {
      seatIndex: 1,
      cards: [card(0, 0), card(0, 1), card(0, 2)],
      type: 'triple',
      length: 3,
      highCard: card(0, 2),
      highRank: 0,
    };
    const upTriple = computeSmartSelection(card(9, 0), [], hand, tableTriple, true);
    expect(upTriple).toEqual([card(9, 0), card(9, 1), card(9, 3)]);
    const downTriple = computeSmartSelection(card(9, 3), upTriple, hand, tableTriple, true);
    expect(downTriple).toEqual([]);

    // Bàn đánh đôi 5 -> bấm 1 con Q tự lên đôi Q; bấm lại tự xuống hết
    const tablePair: TablePlay = {
      seatIndex: 1,
      cards: [card(2, 0), card(2, 1)],
      type: 'pair',
      length: 2,
      highCard: card(2, 1),
      highRank: 2,
    };
    const upPair = computeSmartSelection(card(9, 0), [], hand, tablePair, true);
    expect(upPair).toEqual([card(9, 0), card(9, 1)]);
    const downPair = computeSmartSelection(card(9, 1), upPair, hand, tablePair, true);
    expect(downPair).toEqual([]);
  });
});
