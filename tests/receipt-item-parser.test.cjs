'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parse, parseOcr, parsePreview, formatItems, formatOcrPreview } = require('../receipt-item-parser.js');
const merchandise = result => result.items.filter(item => item.kind === 'item');
const values = result => merchandise(result).map(({ name, quantity, amount }) => ({ name, quantity, amount }));

// Transcribed from the supplied receipt; membership details are deliberately omitted.
const costco = `COSTCO WHOLESALE
中和店 #888
新北市 中和區 235
中山路二段347號
SALE
中衛精棉片網孔
214619 1x 319 319 T
鮮一杯烤地瓜拿鐵
163983 1x 399 399 T
維力素飄香麻辣麵
162542 1x 249 249 T
立得清酒精擦12S
154316 1x 425 425 T
***COUPON
立得清酒精擦折價
8894 1x 86 86-T
西雅圖嚴焙大濾掛
101940 1x 749 749 T
***COUPON
#101940折價券
7440 1x 150 150-T
馬鈴薯牛肉咖哩
195995 1x 339 339 T
格力高無糖杏仁飲
235621 1x 339 339 T
***COUPON
IRC COUPON #235621
7615 1x 84 84-T
玉米鬚茶1.5L
154421 1x 329 329 T
進口氣泡蘋果汁
134756 1x 479 479 T
無花果果醬
145499 1x 215 215 T
LOREAL玻尿酸洗髮
159913 1x 899 899 T
***COUPON
髮類回饋金
154386 1x 200 200-T
珍珍燻烤魷魚絲
79731 1x 349 349 T
台豬黑胡椒肉
99066 1x 385 385 T
KS藍莓乾
968318 1x 399 399 T
紐奧良風味雞胸肉
165978 1x 298 298 T
酪梨佐雞肉沙拉
139841 1x 394 394 T
客萊斯麥丹麥吐司
149715 1x 79 79 T
商品數小計 = 17
(T-含稅)
總金額 (T) 6,125
聯名卡 6,125
找零 0`;

test('Costco transcription produces all 17 merchandise rows without subtracting coupons', () => {
    const result = parse(costco);
    assert.equal(merchandise(result).length, 17);
    assert.equal(merchandise(result).reduce((sum, item) => sum + item.amount, 0), 6645);
    assert.equal(result.items.filter(item => item.kind === 'discount').length, 4);
    assert.equal(result.total, 6125);
    assert.deepEqual(result.unresolved, []);
    const preview = formatItems(result.items);
    assert.equal(preview.split('\n').length, 17);
    assert.ok(preview.includes('格力高無糖杏仁飲 ×1 339'));
    assert.ok(!/COUPON|235621|折價|會員|6,125/.test(preview));
});

test('formatted text can be imported and organized repeatedly without changing amounts', () => {
    const original = parse(costco), text = formatItems(original.items), result = parse(text);
    assert.deepEqual(values(result), values(original));
    assert.deepEqual(result.unresolved, []);
    assert.equal(formatItems(result.items), text);
});

test('missing quantities default to one; two real orders remain two rows', () => {
    const result = parse('牛肉麵 150\n牛肉麵 150\n牛肉麵 ×2 300');
    assert.deepEqual(values(result), [
        { name: '牛肉麵', quantity: 1, amount: 150 },
        { name: '牛肉麵', quantity: 1, amount: 150 },
        { name: '牛肉麵', quantity: 2, amount: 300 }
    ]);
    assert.equal(formatItems(result.items), '牛肉麵 ×1 150\n牛肉麵 ×1 150\n牛肉麵 ×2 300');
});

test('quantity markers work in both directions, with unit prices and tax suffixes', () => {
    for (const marker of ['×2', 'x2', 'X2', '2x', '2×', '2X', '2份']) {
        const result = parse('牛肉麵 ' + marker + ' 150 300 T');
        assert.deepEqual(values(result), [{ name: '牛肉麵', quantity: 2, amount: 300 }], marker);
    }
    assert.deepEqual(values(parse('玉米鬚茶1.5L\n154421 Ix 329 329 T')), [{ name: '玉米鬚茶1.5L', quantity: 1, amount: 329 }]);
});

test('restaurant headers distinguish quantity, unit price and subtotal columns', () => {
    assert.deepEqual(values(parse('品名 數量 單價 小計\n牛肉麵 2 150 300\n紅茶 3 30 90')), [
        { name: '牛肉麵', quantity: 2, amount: 300 }, { name: '紅茶', quantity: 3, amount: 90 }
    ]);
    assert.deepEqual(values(parse('品名 數量 小計\n牛肉麵\n2 300')), [{ name: '牛肉麵', quantity: 2, amount: 300 }]);
    assert.deepEqual(values(parse('QTY DESCRIPTION PRICE TOTAL\n2 Beef noodles 150 300')), [{ name: 'Beef noodles', quantity: 2, amount: 300 }]);
    assert.deepEqual(values(parse('品名 單價 數量 小計\n牛肉麵 150 2 300')), [{ name: '牛肉麵', quantity: 2, amount: 300 }]);
    assert.deepEqual(values(parse('品名 單價 數量 小計\n牛肉麵\n150 2 300')), [{ name: '牛肉麵', quantity: 2, amount: 300 }]);
});

test('numbers and mixed scripts within product names remain intact', () => {
    const text = '玉米鬚茶1.5L 329\n立得清酒精擦12S 425\n維他命B12 399\n3M 清潔用品 180\nCOSTCO 杏仁 ×1 100\nラーメン ×2 1800';
    assert.deepEqual(values(parse(text)).map(item => item.name), ['玉米鬚茶1.5L', '立得清酒精擦12S', '維他命B12', '3M 清潔用品', 'COSTCO 杏仁', 'ラーメン']);
    assert.deepEqual(values(parse('維他命B12\n1x 399 399')), [{ name: '維他命B12', quantity: 1, amount: 399 }]);
});

test('English product names ending in Mix are not mistaken for an OCR quantity token', () => {
    const result = parse('Trail Mix 399\nMIX 339\n商品 Ix 150 150');
    assert.deepEqual(values(result), [
        { name: 'Trail Mix', quantity: 1, amount: 399 },
        { name: 'MIX', quantity: 1, amount: 339 },
        { name: '商品', quantity: 1, amount: 150 }
    ]);
});

test('full-width characters, currencies and decimals survive the preview round trip', () => {
    const result = parse('咖啡 ×２ ＄１，２３４．５０\n紅茶 ×３ ７５．２５');
    assert.deepEqual(values(result), [{ name: '咖啡', quantity: 2, amount: 1234.5 }, { name: '紅茶', quantity: 3, amount: 75.25 }]);
    assert.deepEqual(values(parse(formatItems(result.items))), values(result));
});

test('totals, tender, tax and adjustments never become merchandise or change its subtotal', () => {
    const result = parse('日期 2026/12/07\n牛肉麵 150\n服務費 15\n優惠 -10\n總計 155\n現金 200\n找零 45');
    assert.deepEqual(values(result), [{ name: '牛肉麵', quantity: 1, amount: 150 }]);
    assert.equal(formatItems(result.items), '牛肉麵 ×1 150');
    assert.equal(result.total, 155);
    assert.deepEqual(result.unresolved, []);
    assert.equal(parse('牛肉麵 150\n總金額 (T)\n150').total, 150);
});

test('promotion wording within an ordinary product name does not remove the product', () => {
    const result = parse('優惠套餐 250\n免服務費套餐 300\n優惠10% 55');
    assert.deepEqual(values(result), [{ name: '優惠套餐', quantity: 1, amount: 250 }, { name: '免服務費套餐', quantity: 1, amount: 300 }]);
    assert.equal(result.items.filter(item => item.kind === 'discount').length, 1);
});

test('unpaired and malformed data is kept for correction rather than guessed or dropped', () => {
    const input = '看不清楚的品名\n牛肉麵 150\n123456\n0x 150 0\n未辨識文字\n咖啡 1,23\n免費贈品 0';
    const result = parse(input);
    assert.deepEqual(values(result), [{ name: '牛肉麵', quantity: 1, amount: 150 }]);
    assert.deepEqual(result.unresolved, ['看不清楚的品名', '123456', '0x 150 0', '未辨識文字', '咖啡 1,23', '免費贈品 0']);
});

const word = (text, x, y, width = 45) => ({ text, bbox: { x0: x, y0: y, x1: x + width, y1: y + 16 } });
const detailWords = (sku, amount, y) => [word(sku, 100, y), word('1x', 180, y, 20), word(String(amount), 240, y), word(String(amount), 310, y), word('T', 365, y, 10)];

test('word positions recover physical rows when OCR reads names and prices as separate columns', () => {
    const words = [word('格力高無糖杏仁飲', 120, 0, 180), word('玉米鬚茶1.5L', 120, 48, 160), ...detailWords('235621', 339, 24), ...detailWords('154421', 329, 72)];
    const data = { text: '格力高無糖杏仁飲\n玉米鬚茶1.5L\n235621 1x 339 339 T\n154421 1x 329 329 T', words };
    const result = parseOcr(data);
    assert.deepEqual(values(result), [{ name: '格力高無糖杏仁飲', quantity: 1, amount: 339 }, { name: '玉米鬚茶1.5L', quantity: 1, amount: 329 }]);
    assert.deepEqual(result.unresolved, []);
    assert.ok(data.text.includes('235621'));
});

test('repeated receipt columns exclude distant background fragments and preserve duplicate orders', () => {
    const words = [0, 1, 2].flatMap(index => [word('es', 0, index * 48), word('牛肉麵', 120, index * 48, 90), ...detailWords('123456', 150, index * 48 + 24)]);
    const result = parseOcr({ text: 'background es', words });
    assert.equal(merchandise(result).length, 3);
    assert.deepEqual(values(result), [0, 1, 2].map(() => ({ name: '牛肉麵', quantity: 1, amount: 150 })));
    assert.deepEqual(result.unresolved, []);
});

test('aligned wrapped names are combined before a numeric row', () => {
    const result = parseOcr({ text: '', words: [word('格力高無糖', 120, 0, 120), word('杏仁飲', 120, 24, 80), ...detailWords('235621', 339, 48)] });
    assert.deepEqual(values(result), [{ name: '格力高無糖杏仁飲', quantity: 1, amount: 339 }]);
});

test('nested OCR blocks work; missing position data safely falls back to raw text', () => {
    const words = [word('牛肉麵', 120, 0, 90), ...detailWords('123456', 150, 24)];
    assert.deepEqual(values(parseOcr({ blocks: [{ paragraphs: [{ lines: [{ words }] }] }] })), [{ name: '牛肉麵', quantity: 1, amount: 150 }]);
    const input = '牛肉麵 150\n未配對的品名';
    assert.deepEqual(parseOcr({ text: input, words: [{ text: '牛肉麵' }] }), parse(input));
});

test('cropped and noisy receipt rows use the printed subtotal without importing identifiers', () => {
    const noisy = [
        'WHOLESALE', '參星會員 00001234567', '二一三夸    中衛精棉朋網孔    4 (條)',
        'BIITD   214619 Ix 319 319 T |',
        'RF — FF 09% # J1L om', '163983 1x 399',
        '維力素王香麻辣麵', '162542 。 。 Ix 249 249 T',
        '立得清酒精擦12S', '154316 1x', '*#+C0UPON', '立得清酒精擦折價', '8894 1x 86 86-T',
        '台豬黑胡椒肉', '99066 x 385 385 T',
        'KS藍莓乾', '968318 968318x 399 399 T',
        '商品數小計 = 17'
    ].join('\n');
    const scan = parseOcr({ text: noisy });
    assert.equal(scan.itemCount, 17);
    assert.equal(formatOcrPreview(scan), [
        '中衛精棉朋網孔 ×1 319', '×1 399', '維力素王香麻辣麵 ×1 249',
        '立得清酒精擦12S ×1', '台豬黑胡椒肉 ×1 385', 'KS藍莓乾 × 399'
    ].join('\n'));
    assert.equal(scan.items.filter(item => item.kind === 'discount').length, 1);
});

test('incomplete items stay in the only preview and do not borrow fields from another row', () => {
    const preview = '牛肉麵 ×2\n×1 399\n玉米茶 × 329\n紅茶 35\n紅茶 ×1 35';
    const review = parsePreview(preview);
    assert.deepEqual(review.unresolved, ['牛肉麵 ×2', '×1 399', '玉米茶 × 329']);
    assert.equal(review.formatted, '牛肉麵 ×2\n×1 399\n玉米茶 × 329\n紅茶 ×1 35\n紅茶 ×1 35');
    assert.deepEqual(review.items.map(({ name, quantity, amount }) => [name, quantity, amount]), [['紅茶', 1, 35], ['紅茶', 1, 35]]);
    const corrected = parsePreview('牛肉麵 ×2 300\n鮮一杯烤地瓜拿鐵 ×1 399\n玉米茶 ×1 329');
    assert.equal(corrected.unresolved.length, 0);
    assert.equal(corrected.items.reduce((sum, item) => sum + item.amount, 0), 1028);
});

test('a badly misread label retains its quantity and amount for correction', () => {
    const name = { ...word('FKMMAL 5L', 120, 49, 145), confidence: 2 };
    const words = [
        word('WHOLESALE', 90, 0, 120),
        name, ...detailWords('154421', 329, 73),
        word('進口氣泡蘋果汁', 120, 97, 160), ...detailWords('134756', 479, 121)
    ];
    const scan = parseOcr({ text: 'incorrect label', words });
    assert.equal(formatOcrPreview(scan), '×1 329\n進口氣泡蘋果汁 ×1 479');
    assert.deepEqual(scan.drafts[0].nameBox, name.bbox);
});

test('a receipt with repeated leading quantities and currency amounts works without column headings', () => {
    const result = parseOcr({ text: '1 牛腩(麵) $45.0\n2 檸茶(凍)(少冰) $32.0\n3 水餃(河) $96.0' });
    assert.deepEqual(values(result), [
        { name: '牛腩(麵)', quantity: 1, amount: 45 },
        { name: '檸茶(凍)(少冰)', quantity: 2, amount: 32 },
        { name: '水餃(河)', quantity: 3, amount: 96 }
    ]);
    assert.deepEqual(values(parse('4 季春茶 $40.0')), [{ name: '4 季春茶', quantity: 1, amount: 40 }]);
});

test('three-column tables work with merged headings or repeated widely separated quantity cells', () => {
    const rows = '古香荷葉飯/2入   1   106\n4人 台菜   1   2000\n普洱   4   120';
    for (const heading of ['項目數量 金額\n', '項目\n數量\n金額\n', '']) {
        const result = parseOcr({ text: heading + rows + '\n小 計: 2226\n服務費（10%）：223\n合 計: 2449' });
        assert.deepEqual(values(result), [
            { name: '古香荷葉飯/2入', quantity: 1, amount: 106 },
            { name: '4人 台菜', quantity: 1, amount: 2000 },
            { name: '普洱', quantity: 4, amount: 120 }
        ]);
        assert.equal(result.printedSubtotal, 2226);
        assert.equal(result.total, 2449);
    }
    const partial = parse('項目數量金額\n普洱   過   120');
    assert.equal(formatOcrPreview(partial), '普洱 × 120');
    assert.equal(parsePreview(formatOcrPreview(partial)).items.length, 0);
});

test('a translation is not used as the item name when prices wrap below a bilingual item', () => {
    const result = parse('品項名稱 數量 單價 金額\n泰式鮮蝦炒河粉\nPhad Thai Prawns\n2 390 780\n小 計: 780');
    assert.equal(formatOcrPreview(result), '泰式鮮蝦炒河粉 ×2 780');
});

test('OCR-only letters do not become prices and a repeated price does not become a quantity', () => {
    const noPrices = parseOcr({ text: 'THER(R) (Dak) MSA\n| 機泪 WUA\n{R(R) MA' });
    assert.equal(formatOcrPreview(noPrices), '');
    const missingQuantity = parse('品項名稱 數量 單價 金額\n泰式奶茶（熱） 120 120');
    assert.equal(formatOcrPreview(missingQuantity), '泰式奶茶（熱） × 120');
});

test('Chinese name rereading uses just the label area on a same-line restaurant item', () => {
    const words = [
        word('品項名稱', 40, 0, 78), word('數量', 205, 0), word('單價', 265, 0), word('金額', 325, 0),
        { ...word('RF 1tl', 40, 26, 100), confidence: 5 },
        word('2', 205, 26, 12), word('390', 265, 26, 36), word('780', 325, 26, 36)
    ];
    const data = { words, text: '品項名稱 數量 單價 金額\nRF 1tl 2 390 780' };
    assert.equal(formatOcrPreview(parseOcr(data)), 'RF 1tl ×2 780');
    const result = parseOcr(data, { rereadChinese: true });
    assert.equal(formatOcrPreview(result), '×2 780');
    assert.deepEqual(result.drafts[0].nameBox, { x0: 40, x1: 140, y0: 26, y1: 42, clipLeft: undefined, clipRight: 205 });
});
