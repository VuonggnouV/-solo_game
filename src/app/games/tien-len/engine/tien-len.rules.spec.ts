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
    const downOneTriple = computeSmartSelection(card(9, 3), upTriple, hand, tableTriple, true);
    expect(downOneTriple).toEqual([card(9, 0), card(9, 1)]);

    // Bàn đánh đôi 5 -> bấm 1 con Q tự lên đôi Q; bấm lại 1 con chỉ hạ 1 con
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
    const downOnePair = computeSmartSelection(card(9, 1), upPair, hand, tablePair, true);
    expect(downOnePair).toEqual([card(9, 0)]);
  });

  it('chọn bài thông minh cho Sảnh và các bộ Chặt Heo', () => {
    const hand = [
      card(1, 0),
      card(1, 1),
      card(2, 0),
      card(2, 2),
      card(3, 1),
      card(3, 3), // 3 đôi thông 4-5-6
      card(5, 0),
      card(6, 2),
      card(7, 1),
      card(8, 3), // sảnh 8-9-10-J
    ];

    // Bàn đánh sảnh 3 (3-4-5) -> bấm 8♠ tự lên 8-9-10; bấm lại 9♦ tự hạ hết
    const tableStraight: TablePlay = {
      seatIndex: 1,
      cards: [card(0, 0), card(1, 2), card(2, 3)],
      type: 'straight',
      length: 3,
      highCard: card(2, 3),
      highRank: 2,
    };
    const upStraight = computeSmartSelection(card(5, 0), [], hand, tableStraight, true);
    expect(upStraight).toEqual([card(5, 0), card(6, 2), card(7, 1)]);
    expect(computeSmartSelection(card(6, 2), upStraight, hand, tableStraight, true)).toEqual([
      card(5, 0),
      card(7, 1),
    ]);

    // Bàn đánh 2♥ -> bấm 4♠ tự lên cả 3 đôi thông 4-5-6; bấm lại 5♥ chỉ hạ 5♥
    const tableTwo: TablePlay = {
      seatIndex: 1,
      cards: [card(12, 3)],
      type: 'single',
      length: 1,
      highCard: card(12, 3),
      highRank: 12,
    };
    const upChop = computeSmartSelection(card(1, 0), [], hand, tableTwo, true);
    expect(upChop).toEqual([
      card(1, 0),
      card(1, 1),
      card(2, 0),
      card(2, 2),
      card(3, 1),
      card(3, 3),
    ]);
    expect(computeSmartSelection(card(2, 2), upChop, hand, tableTwo, true)).toEqual([
      card(1, 0),
      card(1, 1),
      card(2, 0),
      card(3, 1),
      card(3, 3),
    ]);
  });

  it('chọn bài thông minh khi đi đầu/vòng mới: ưu tiên Sảnh -> Sám/Đôi', () => {
    const hand = [
      card(0, 0), // 3♠
      card(0, 2), // 3♦
      card(1, 0), // 4♠
      card(1, 1), // 4♣
      card(1, 3), // 4♥ (Sám 4)
      card(2, 3), // 5♥
      card(7, 0), // 10♠
      card(7, 2), // 10♦
      card(11, 3), // A♥
    ];

    // Ván 1 có 3♠ + sảnh 3-4-5 -> bấm 3♠ tự nhấc sảnh 3-4-5
    const firstTurn = computeSmartSelection(card(0, 0), [], hand, null, true, true);
    expect(firstTurn).toEqual([card(0, 0), card(1, 0), card(2, 3)]);

    // Vòng mới tự do: bấm 10♠ -> tự nhấc đôi 10; bấm 10♦ -> chỉ hạ 10♦
    const freePair = computeSmartSelection(card(7, 0), [], hand, null, true, false);
    expect(freePair).toEqual([card(7, 0), card(7, 2)]);
    expect(computeSmartSelection(card(7, 2), freePair, hand, null, true, false)).toEqual([
      card(7, 0),
    ]);

    // Vòng mới tự do: có 3 đôi thông 10-J-Q -> bấm 10 lên sảnh 10-J-Q, bấm thêm 10/J/Q còn lại tự ghép thành 3 đôi thông
    const hand3Pair = [
      card(7, 0),
      card(7, 2), // 10♠, 10♦
      card(8, 0),
      card(8, 2), // J♠, J♦
      card(9, 0),
      card(9, 2), // Q♠, Q♦
    ];
    let sel = computeSmartSelection(card(7, 0), [], hand3Pair, null, true, false);
    expect(sel).toEqual([card(7, 0), card(8, 0), card(9, 0)]);
    sel = computeSmartSelection(card(7, 2), sel, hand3Pair, null, true, false);
    sel = computeSmartSelection(card(8, 2), sel, hand3Pair, null, true, false);
    sel = computeSmartSelection(card(9, 2), sel, hand3Pair, null, true, false);
    expect(sel).toEqual(hand3Pair);
  });
});
