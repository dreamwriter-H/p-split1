(function (root) {
    'use strict';

    const number = '[+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?';
    const price = '(?:(?:NT\\$|NTD|TWD|\\$)\\s*)?' + number + '(?:\\s*[元圓])?';
    const count = '(?:\\d+(?:\\.\\d+)?|[Il|])';
    const multiplier = '(?:' + count + '\\s*[xX×*＊]|[xX×*＊]\\s*' + count + ')';
    const money = new RegExp('(' + price + ')\\s*$', 'i');
    const numeric = new RegExp('^' + price + '$', 'i');
    const skuDetail = new RegExp('^(?:(\\d{4,8})\\s+)?(' + multiplier + ')\\s+(' + price + ')(?:\\s+(' + price + '))?$', 'i');
    const columns = new RegExp('^(.+?)\\s+(\\d+(?:\\.\\d+)?)\\s+(?:單價\\s*|@\\s*)?(' + price + ')$', 'i');
    const quantityColumn = /數量|\bQTY\b|\bQUANTITY\b/i;
    const total = /^(?:總計|合計|總額|總金額|帳單總額|消費總額|應付(?:金額|總額)?|應收(?:金額)?|實付(?:金額)?|實收(?:金額)?|合計金額|結帳金額|grand\s+total|amount\s+due|total)\s*(?:\([TA]\))?\s*[:：]?\s*$/i;
    const ignore = /^(?:小計|商品數小計|現金|找零|找回|信用卡|聯名卡|刷卡|支付方式|付款方式|稅額|營業稅|subtotal|cash|change|visa|mastercard)(?:\s|[:：=]|$)/i;
    const meta = /^(?:日期|時間|電話|TEL|統編|統一編號|發票號碼|交易序號|訂單編號|桌號|收銀員|店員|地址|收據|電子發票|購買明細|消費明細|金星會員|會員(?:卡號|編號)?|店號)(?:\s|[:：#]|$)/i;
    const header = /^(?:品名|品項|商品名稱|商品編號|貨號|項目|單價|數量|金額|QTY|QUANTITY|ITEM|DESCRIPTION|SKU)(?:\s|$)/i;
    const compactHeader = /^(?:品名|品項|商品名稱)(?:數量|單價|小計|金額)+$/;
    const adjustment = /(?:折扣|折讓|折價(?:券)?|折抵|回饋金|優惠金額|discount|coupon)\s*(?:[#＃]\s*\d+)?$|^(?:優惠|折扣|折讓|折價券?|折抵|discount|coupon)\s*(?:\d+(?:\.\d+)?%)?$/i;
    const coupon = /^(?:\*+\s*)?(?:IRC\s+)?COUPON\b/i;
    const hasName = value => /[A-Za-z\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(value);
    const clean = value => value.trim().replace(/[:：]+$/, '').trim();
    const normalize = value => String(value == null ? '' : value)
        .replace(/[０-９]/g, character => String.fromCharCode(character.charCodeAt(0) - 65248))
        .replace(/＄/g, '$').replace(/－/g, '-').replace(/＋/g, '+')
        .replace(/，/g, ',').replace(/．/g, '.').replace(/\u3000/g, ' ').trim();
    const amountOf = value => Number(value.replace(/(?:NT\$|NTD|TWD|\$|元|圓|,|\s)/gi, ''));
    const countOf = value => Number(value.replace(/[xX×*＊\s]/g, '').replace(/^[Il|]$/i, '1'));

    function quantity(value) {
        const match = value.match(new RegExp('^(.*?)\\s*(' + multiplier + ')$', 'i'));
        if (match) {
            // Ix/lx are OCR corrections only in a separate quantity token. A name
            // such as "Trail Mix" must not become "Trail M" with quantity one.
            const fuzzy = /^(?:[Il|]\s*[xX×*＊]|[xX×*＊]\s*[Il|])$/i.test(match[2]);
            const markerStart = value.length - match[2].length;
            if (!fuzzy || !match[1] || /\s/.test(value[markerStart - 1])) return { name: clean(match[1]), quantity: countOf(match[2]) };
        }
        const units = value.match(/^(.*?)\s*(\d+(?:\.\d+)?)\s*(?:碗|份|個|杯|盤|瓶|包|盒|顆|串|片|塊|條|支|套)$/)
            || value.match(/^(.*?)\s*數量\s*(\d+(?:\.\d+)?)$/);
        return units ? { name: clean(units[1]), quantity: Number(units[2]) } : null;
    }

    function taxSuffix(value) {
        const discount = /\d\s*-\s*T\s*$/i.test(value);
        const text = value.replace(/\s*-?\s*T\s*$/i, match => /\d/.test(value.slice(0, -match.length)) ? '' : match).trim();
        return { text, discount };
    }

    function details(value, context) {
        const suffix = taxSuffix(value), text = suffix.text;
        const match = text.match(skuDetail);
        if (match) return { quantity: countOf(match[2]), amount: amountOf(match[4] || match[3]), sku: match[1] || null, discount: suffix.discount };
        const three = text.match(new RegExp('^(\\d+(?:\\.\\d+)?)\\s+(' + price + ')\\s+(' + price + ')$', 'i'));
        if (three) {
            const quantityValue = context.quantityBeforeUnitPrice === false ? amountOf(three[2]) : Number(three[1]);
            if (quantityValue <= 1000) return { quantity: quantityValue, amount: amountOf(three[3]), discount: suffix.discount };
        }
        const two = context.hasQuantityColumn && text.match(new RegExp('^(\\d+(?:\\.\\d+)?)\\s+(' + price + ')$', 'i'));
        if (two) return { quantity: Number(two[1]), amount: amountOf(two[2]), discount: suffix.discount };
        if (numeric.test(text)) return { quantity: 1, amount: amountOf(text), discount: suffix.discount };
        return null;
    }

    function inlineItem(value, context) {
        const suffix = taxSuffix(value), match = suffix.text.match(money);
        if (!match) return null;
        let prefix = suffix.text.slice(0, match.index).trim(), quantityValue = 1, amount = amountOf(match[1]);
        if (!prefix || /[.,]$/.test(prefix)) return null;
        // Digits within a product name (B12, 1.5L, 12S) are not price columns.
        if (match.index > 0 && !/\s|[:：$]/.test(suffix.text[match.index - 1]) && !/(?:NT\$|NTD|TWD|\$|元|圓)/i.test(match[1])) return null;
        if (/(?:單價|@)\s*$/.test(prefix)) {
            const explicit = quantity(prefix.replace(/(?:單價|@)\s*$/, '').trim());
            if (!explicit) return null;
            prefix = explicit.name; quantityValue = explicit.quantity;
            amount = Math.round(amount * quantityValue * 100) / 100;
        } else {
            const columnMatch = prefix.match(columns), explicit = quantity(prefix);
            const unitPrice = prefix.match(new RegExp('^(.*?)\\s+(' + price + ')$', 'i'));
            const beforeUnitPrice = unitPrice && quantity(unitPrice[1]);
            if (beforeUnitPrice && beforeUnitPrice.name) { prefix = beforeUnitPrice.name; quantityValue = beforeUnitPrice.quantity; }
            else if (explicit) { prefix = explicit.name; quantityValue = explicit.quantity; }
            else if (columnMatch) {
                prefix = clean(columnMatch[1]);
                quantityValue = context.quantityBeforeUnitPrice === false ? amountOf(columnMatch[3]) : Number(columnMatch[2]);
            } else {
                const bareQuantity = context.hasQuantityColumn && prefix.match(/^(.+?)\s+(\d+(?:\.\d+)?)$/);
                if (bareQuantity) { prefix = clean(bareQuantity[1]); quantityValue = Number(bareQuantity[2]); }
                else if (/(?:\s|^)\d+(?:\.\d+)?$/.test(prefix)) return null;
            }
        }
        const leading = prefix.match(new RegExp('^(' + multiplier + ')\\s+(.+)$', 'i'));
        if (leading) { quantityValue = countOf(leading[1]); prefix = leading[2]; }
        else if (context.quantityFirst) {
            const first = prefix.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
            if (first) { quantityValue = Number(first[1]); prefix = first[2]; }
        }
        if (context.hasSkuColumn) prefix = prefix.replace(/^\d{4,8}\s+/, '');
        if (!hasName(prefix) || !(quantityValue > 0) || !Number.isFinite(amount)) return null;
        return { name: clean(prefix), quantity: quantityValue, amount: suffix.discount ? -Math.abs(amount) : amount };
    }

    function parseRecords(records) {
        const out = { items: [], unresolved: [], ignored: [], total: null };
        const context = { hasQuantityColumn: false, quantityFirst: false, hasSkuColumn: false, quantityBeforeUnitPrice: true };
        let pending = [], couponLabel = '', waitingTotal = false, totalRank = 0;
        const unresolved = rows => rows.forEach(row => out.unresolved.push(row.raw));
        const flush = () => { unresolved(pending); pending = []; };
        const push = (item, source) => {
            if (!(item.quantity > 0) || !Number.isFinite(item.quantity) || !Number.isFinite(item.amount)) { unresolved(source); return; }
            const kind = item.amount < 0 || adjustment.test(item.name) ? 'discount' : /^(?:服務費|service\s*charge)\s*(?:\d+(?:\.\d+)?%?)?$/i.test(item.name) ? 'service' : 'item';
            if (kind === 'item' && item.amount === 0) { unresolved(source); return; }
            if (kind === 'discount') item.amount = -Math.abs(item.amount);
            out.items.push({ ...item, kind, rawLine: source.map(row => row.raw).join('\n'), sourceLines: source.map(row => row.index) });
        };
        records.forEach(record => {
            const line = record.text;
            if (!line) return;
            const stripped = taxSuffix(line).text, last = stripped.match(money);
            const prefix = last ? stripped.slice(0, last.index).trim() : '';
            if (total.test(line) || (last && total.test(prefix))) {
                flush(); couponLabel = '';
                const rank = /^(?:實付|實收)/.test(line) ? 2 : 1;
                if (last && rank >= totalRank) { out.total = amountOf(last[1]); totalRank = rank; }
                waitingTotal = !last; out.ignored.push(record.raw); return;
            }
            if (waitingTotal && numeric.test(stripped)) {
                out.total = amountOf(stripped); waitingTotal = false; out.ignored.push(record.raw); return;
            }
            waitingTotal = false;
            if (coupon.test(line)) { flush(); couponLabel = line; out.ignored.push(record.raw); return; }
            if (header.test(line) || compactHeader.test(line)) {
                flush(); context.hasQuantityColumn = quantityColumn.test(line);
                context.quantityFirst = /^(?:數量(?:\s|$)|(?:QTY|QUANTITY)\b)/i.test(line);
                context.hasSkuColumn = /商品編號|貨號|\bSKU\b|\bCODE\b/i.test(line);
                const quantityIndex = line.search(quantityColumn), priceIndex = line.search(/單價|\b(?:UNIT\s+)?PRICE\b/i);
                context.quantityBeforeUnitPrice = priceIndex < 0 || quantityIndex < 0 || quantityIndex < priceIndex;
                out.ignored.push(record.raw); return;
            }
            if (ignore.test(line) || meta.test(line)
                || /^(?:COSTCO(?:\s+WHOLESALE)?|WHOLESALE|SALE)$/i.test(line)
                || /^\d{2,4}[-/]\d{1,2}[-/]\d{1,2}(?:\s|$)/.test(line)
                || /^(?:0\d[- ]?\d{3,4}[- ]?\d{4}|0\d{2}[- ]?\d{3}[- ]?\d{3})$/.test(line)
                || /^[-_=—─*]+$/.test(line)
                || /^.+店\s*#\s*\d+$/.test(line)
                || /(?:路|街).{0,20}\d+號$/.test(line)
                || /^.{2,5}市\s*.{1,5}區\s*\d{3,5}$/.test(line)
                || /^\(?T\s*[-=]\s*含稅\)?$/i.test(line)) {
                flush(); out.ignored.push(record.raw); return;
            }
            const detail = details(line, context);
            if (detail) {
                if (pending.length) {
                    // Only join additional name lines when indentation or punctuation
                    // supports it; ambiguous fragments remain available for correction.
                    let start = pending.length - 1;
                    while (start > 0) {
                        const before = pending[start - 1], after = pending[start];
                        const indented = Number.isFinite(before.x0) && Number.isFinite(after.x0)
                            && after.x0 >= before.x0 && after.x0 - before.x0 <= (after.height || 20)
                            && after.y0 - before.y0 <= (after.height || 20) * 2.2;
                        if (!indented && !/[（(\-]$/.test(before.text) && !/^[)）]/.test(after.text)) break;
                        start--;
                    }
                    unresolved(pending.slice(0, start));
                    const names = pending.slice(start), name = names.map(row => row.text).join(' ').replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '$1');
                    push({ name, quantity: detail.quantity, amount: detail.discount || couponLabel || adjustment.test(name) ? -Math.abs(detail.amount) : detail.amount }, [...names, record]);
                    pending = []; couponLabel = ''; return;
                }
                if (couponLabel) { push({ name: couponLabel, quantity: detail.quantity, amount: -Math.abs(detail.amount) }, [record]); couponLabel = ''; return; }
                out.unresolved.push(record.raw); return;
            }
            const item = inlineItem(line, context);
            if (item) { flush(); push(item, [record]); couponLabel = ''; return; }
            if (hasName(line)) { pending.push(record); return; }
            flush(); out.unresolved.push(record.raw);
        });
        flush();
        return out;
    }

    function parse(text) {
        return parseRecords(String(text == null ? '' : text).split(/\r?\n/).map((raw, index) => ({ raw, text: normalize(raw), index })));
    }

    function ocrLines(data) {
        let words = data.words;
        if (!Array.isArray(words) || !words.length) {
            words = (Array.isArray(data.lines) ? data.lines : []).flatMap(line => line.words || []);
            if (!words.length) words = (Array.isArray(data.blocks) ? data.blocks : []).flatMap(block => (block.paragraphs || []).flatMap(paragraph => (paragraph.lines || []).flatMap(line => line.words || [])));
        }
        words = words.filter(word => String(word.text || '').trim());
        // Fall back to text rather than losing words that have no usable positions.
        if (!words.length || words.some(word => !word.bbox || !['x0', 'y0', 'x1', 'y1'].every(key => Number.isFinite(word.bbox[key]))
            || word.bbox.x1 <= word.bbox.x0 || word.bbox.y1 <= word.bbox.y0)) return null;
        const median = values => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];
        const height = Math.max(1, median(words.map(word => word.bbox.y1 - word.bbox.y0)));
        const rows = [];
        words.slice().sort((a, b) => (a.bbox.y0 + a.bbox.y1) - (b.bbox.y0 + b.bbox.y1) || a.bbox.x0 - b.bbox.x0).forEach(word => {
            const box = word.bbox, center = (box.y0 + box.y1) / 2;
            let target = null, distance = Infinity;
            rows.forEach(row => {
                const delta = Math.abs(row.center - center);
                const overlap = Math.min(row.y1, box.y1) - Math.max(row.y0, box.y0);
                if (delta <= height * 0.6 && overlap >= Math.min(row.y1 - row.y0, box.y1 - box.y0) * 0.35 && delta < distance) { target = row; distance = delta; }
            });
            if (!target) { target = { words: [], center, y0: box.y0, y1: box.y1 }; rows.push(target); }
            target.words.push(word); target.y0 = Math.min(target.y0, box.y0); target.y1 = Math.max(target.y1, box.y1);
            target.center = target.words.reduce((sum, part) => sum + (part.bbox.y0 + part.bbox.y1) / 2, 0) / target.words.length;
        });
        rows.forEach(row => row.words.sort((a, b) => a.bbox.x0 - b.bbox.x0));
        // Repeated SKU rows locate receipt columns, excluding far-away background
        // fragments from names. The untouched OCR text is still kept by the caller.
        const anchors = rows.flatMap(row => {
            const start = row.words.findIndex((word, index) => /^\d{4,8}$/.test(normalize(word.text))
                && [1, 2].some(length => new RegExp('^' + multiplier + '$', 'i').test(row.words.slice(index + 1, index + 1 + length).map(part => normalize(part.text)).join(' '))));
            return start >= 0 && details(row.words.slice(start).map(word => normalize(word.text)).join(' '), {})
                ? [{ left: row.words[start].bbox.x0, right: row.words[row.words.length - 1].bbox.x1 }] : [];
        });
        const left = anchors.length >= 3 ? median(anchors.map(anchor => anchor.left)) - height * 2 : -Infinity;
        const right = anchors.length >= 3 ? median(anchors.map(anchor => anchor.right)) + height * 2 : Infinity;
        return rows.sort((a, b) => a.center - b.center).flatMap(row => {
            const parts = row.words.filter(word => (word.bbox.x0 + word.bbox.x1) / 2 >= left && (word.bbox.x0 + word.bbox.x1) / 2 <= right);
            if (!parts.length) return [];
            const raw = parts.map(word => word.text.trim()).join(' ').replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '$1');
            return [{ raw, text: normalize(raw), x0: parts[0].bbox.x0, y0: row.y0, height: row.y1 - row.y0 }];
        }).map((row, index) => ({ ...row, index }));
    }

    function parseOcr(data) {
        if (!data || typeof data !== 'object') return parse(data);
        const lines = ocrLines(data);
        return lines ? parseRecords(lines) : parse(data.text);
    }

    const formatItems = items => items.filter(item => item.kind === 'item' && item.amount > 0)
        .map(item => item.name + ' ×' + item.quantity + ' ' + item.amount).join('\n');

    root.SplitEasyReceiptItems = { parse, parseOcr, formatItems };
    if (typeof module === 'object' && module.exports) module.exports = root.SplitEasyReceiptItems;
})(typeof window !== 'undefined' ? window : globalThis);
