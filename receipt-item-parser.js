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
    const header = /^(?:品項名稱|品名|品項|商品名稱|商品編號|貨號|項目|單價|數量|金額|QTY|QUANTITY|ITEM|DESCRIPTION|SKU)(?:\s|$)/i;
    const compactHeader = /^(?:品項名稱|品名|品項|商品名稱|項目|數量)(?:品項名稱|品名|品項|商品名稱|項目|數量|單價|小計|金額)+$/;
    const unitPriceColumn = /單價|\b(?:UNIT\s+)?PRICE\b/i;
    const plainLeadingQuantity = /^(\d{1,3}(?:\.\d+)?)\s+(.+)$/;
    const spacedQuantityAndAmount = new RegExp('^(.+?)\\s{2,}(\\d{1,3}(?:\\.\\d+)?)\\s{2,}(' + price + ')$', 'i');
    const service = /^(?:服務費|service\s*charge)(?:\s*(?:\d+(?:\.\d+)?\s*[%％]?|[(（]\s*\d+(?:\.\d+)?\s*[%％]?\s*[)）]))?\s*$/i;
    const adjustment = /(?:折扣|折讓|折價(?:券)?|折抵|回饋金|優惠金額|discount|coupon)\s*(?:[#＃]\s*\d+)?$|^(?:優惠|折扣|折讓|折價券?|折抵|discount|coupon)\s*(?:\d+(?:\.\d+)?%)?$/i;
    const coupon = /^(?:[*#+＋•.=_—‘’“”"-]\s*)*(?:IRC\s+)?C[O0]UP[O0]N\b/i;
    const printedCount = /^(?:商品\s*數\s*小計|商品\s*件\s*數|ITEMS?\s+PURCHASED)\s*[:：=]?\s*(\d{1,3})$/i;
    const identifier = /^(?:[\u3400-\u9fff]{0,4}會員(?:卡號|號碼|編號)?|(?:會員|商品|貨品|交易|訂單|發票)(?:編號|號碼)|卡號|統編|統一編號)\s*[:：#]?\s*[\d -]{4,}$/;
    const standaloneId = /^\d{8,}$/;
    const warehouseHeader = /\b(?:COSTCO|WHOLESALE)\b/i;
    const storeHeading = /^(?:COSTCO(?:\s+WHOLESALE)?|WHOLESALE|SALE)(?:\s*[|!])?$/i;
    const warehouseMultiplier = '(?:' + count + '\\s*[xX×*＊]|[xX×*＊]' + count + '|[xX×])';
    const warehouseUnits = new RegExp('^\\d{4,8}\\s+(' + warehouseMultiplier + ')(?:\\s+(' + price + '))?(?:\\s+(' + price + '))?$', 'i');
    const warehousePrices = new RegExp('^\\d{4,8}\\s+(?:(\\d{1,3}(?:\\.\\d+)?)\\s+)?(' + price + ')\\s+(' + price + ')$', 'i');
    const warehouseSubtotal = new RegExp('^\\d{4,8}\\s+(' + price + ')$', 'i');
    const canonicalItem = new RegExp('^(.+?)\\s+×\\s*(\\d+(?:\\.\\d+)?)\\s+(' + price + ')$', 'i');
    const han = /[\u3400-\u9fff]/;
    const hasName = value => /[A-Za-z\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(value);
    const clean = value => value.trim().replace(/[:：]+$/, '').trim();
    const normalize = value => String(value == null ? '' : value)
        .replace(/[０-９]/g, character => String.fromCharCode(character.charCodeAt(0) - 65248))
        .replace(/＄/g, '$').replace(/－/g, '-').replace(/＋/g, '+')
        .replace(/，/g, ',').replace(/．/g, '.').replace(/\u3000/g, ' ').trim();
    const amountOf = value => Number(value.replace(/(?:NT\$|NTD|TWD|\$|元|圓|,|\s)/gi, ''));
    const countOf = value => Number(value.replace(/[xX×*＊\s]/g, '').replace(/^[Il|]$/i, '1'));
    const joinHan = value => value.replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '$1');
    const footerLabel = value => joinHan(value).replace(/^[|)）—\s]+/, '');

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
        const match = value.match(/(\d)\s*(-\s*)?T\s*[|!]?$/i);
        return match ? { text: value.slice(0, match.index + 1), discount: Boolean(match[2]), hasTax: true }
            : { text: value, discount: false, hasTax: false };
    }

    const validQuantity = value => Number.isFinite(value) && value > 0;
    const agreesWithSubtotal = (quantity, unit, subtotal) => Math.abs(quantity * unit - Math.abs(subtotal)) < 0.011;
    const itemKind = (name, amount) => amount < 0 || adjustment.test(name) ? 'discount'
        : service.test(joinHan(name)) ? 'service' : 'item';

    function inferQuantityColumns(records) {
        let left = 0, right = 0;
        for (const { text } of records) {
            const ending = text.match(money);
            if (!ending || amountOf(ending[1]) <= 0) continue;
            const start = text.slice(0, ending.index).trim().match(plainLeadingQuantity);
            // An explicit currency amount plus several rows with the same
            // leading quantity is stronger evidence than a single bare digit.
            if (start && Number(start[1]) < 100 && hasName(start[2]) && /\$|元|圓/.test(ending[1])) left++;
            const table = text.match(spacedQuantityAndAmount);
            if (table && Number(table[2]) < 100 && hasName(table[1]) && itemKind(table[1], 1) === 'item') right++;
        }
        if (left >= 2 && left > right) return 'left';
        return right >= 2 ? 'right' : null;
    }

    function warehouseDetail(line) {
        const suffix = taxSuffix(line);
        const text = suffix.text.replace(/\s+[.。·]+(?=\s)/g, '');
        const marked = text.match(warehouseUnits);
        if (marked) {
            const count = countOf(marked[1]), unitAndSubtotal = Boolean(marked[3]);
            const quantity = /^[x×]$/i.test(marked[1]) ? 1 : validQuantity(count) && count < 1000 ? count : null;
            const amountText = marked[3] || (quantity === 1 || suffix.hasTax ? marked[2] : null);
            const amount = amountText && !standaloneId.test(amountText) ? amountOf(amountText) : null;
            const unit = unitAndSubtotal ? amountOf(marked[2]) : null;
            const consistent = unit === null || amount === null || agreesWithSubtotal(quantity, Math.abs(unit), amount);
            return { quantity: consistent ? quantity : null, amount, discount: suffix.discount, marked: true };
        }
        const unmarked = text.match(warehousePrices);
        if (!unmarked) {
            // A tax marker identifies the last column even if the scanner
            // missed both the quantity marker and the unit price.
            const onlySubtotal = suffix.hasTax && text.match(warehouseSubtotal);
            return onlySubtotal && !standaloneId.test(onlySubtotal[1])
                ? { quantity: 1, amount: amountOf(onlySubtotal[1]), discount: suffix.discount } : null;
        }
        const quantity = unmarked[1] === undefined ? 1 : Number(unmarked[1]);
        const unit = Math.abs(amountOf(unmarked[2])), amount = standaloneId.test(unmarked[3]) ? null : amountOf(unmarked[3]);
        return { quantity: agreesWithSubtotal(quantity, unit, amount) ? quantity : null, amount, discount: suffix.discount };
    }

    function findWarehouseDetail(line) {
        for (const match of line.matchAll(/(?:^|\s+)\d{4,8}(?=\s)/g)) {
            const detail = warehouseDetail(line.slice(match.index).trim());
            if (detail) return { ...detail, start: match.index };
        }
        return null;
    }

    function isWarehouse(records) {
        const count = records.filter(row => findWarehouseDetail(row.text)?.marked).length;
        return count >= 3 || (count > 0 && records.some((row, index) => (index < 12 && warehouseHeader.test(row.text))
            || printedCount.test(row.text) || coupon.test(row.text)));
    }

    function warehouseName(value) {
        if (!value) return '';
        // A distant group on the same line often comes from the backdrop or a
        // neighboring column. Use the group containing the printed name.
        const groups = value.trim().split(/\s{3,}/).filter(hasName);
        const chinese = groups.filter(group => (group.match(/[\u3400-\u9fff]/g) || []).length > 1);
        const name = (chinese.length ? chinese : groups).reduce((best, group) => group.length > best.length ? group : best, '');
        if (identifier.test(name) || coupon.test(name) || storeHeading.test(name)) return '';
        const looksScrambled = !han.test(name) && !/\b[A-Z]{3,}\b/i.test(name)
            && name.split(/\s+/).length >= 4 && /\d/.test(name);
        return looksScrambled ? '' : clean(name);
    }

    function details(value, context) {
        const suffix = taxSuffix(value), text = suffix.text;
        const match = text.match(skuDetail);
        if (match) return { quantity: countOf(match[2]), amount: amountOf(match[4] || match[3]), sku: match[1] || null, discount: suffix.discount };
        const three = text.match(new RegExp('^(\\d+(?:\\.\\d+)?)\\s+(' + price + ')\\s+(' + price + ')$', 'i'));
        if (three) {
            const quantityValue = context.quantityBeforeUnitPrice === false ? amountOf(three[2]) : Number(three[1]);
            const amount = amountOf(three[3]);
            const unit = context.quantityBeforeUnitPrice === false ? Number(three[1]) : amountOf(three[2]);
            if (quantityValue < 1000 && (context.hasQuantityColumn || agreesWithSubtotal(quantityValue, Math.abs(unit), amount))) {
                return { quantity: quantityValue, amount, discount: suffix.discount, hasUnitPrice: true };
            }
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
        if (!prefix || /[.,]$/.test(prefix) || standaloneId.test(match[1])) return null;
        // Digits within a product name (B12, 1.5L, 12S) are not price columns.
        if (match.index > 0 && !/\s|[:：$]/.test(suffix.text[match.index - 1]) && !/(?:NT\$|NTD|TWD|\$|元|圓)/i.test(match[1])) return null;
        const first = context.quantityFirst && prefix.match(plainLeadingQuantity);
        if (first && hasName(first[2])) {
            quantityValue = Number(first[1]);
            prefix = first[2];
            const unitPrice = context.hasUnitPriceColumn && prefix.match(new RegExp('^(.+?)\\s+(' + price + ')$', 'i'));
            if (unitPrice && agreesWithSubtotal(quantityValue, Math.abs(amountOf(unitPrice[2])), amount)) prefix = unitPrice[1];
            return { name: clean(prefix), quantity: quantityValue, amount: suffix.discount ? -Math.abs(amount) : amount };
        }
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
                const unit = context.quantityBeforeUnitPrice === false ? Number(columnMatch[2]) : amountOf(columnMatch[3]);
                if (quantityValue >= 1000 || (!context.hasQuantityColumn && !agreesWithSubtotal(quantityValue, Math.abs(unit), amount))) return null;
            } else {
                const bareQuantity = context.hasQuantityColumn && prefix.match(/^(.+?)\s+(\d+(?:\.\d+)?)$/);
                if (bareQuantity) {
                    prefix = clean(bareQuantity[1]); quantityValue = Number(bareQuantity[2]);
                    // With an explicit unit-price column, these may be two
                    // copies of the price after OCR missed the quantity.
                    if (context.hasUnitPriceColumn && quantityValue > 1 && agreesWithSubtotal(1, quantityValue, amount)) quantityValue = null;
                }
                else if (/(?:\s|^)\d+(?:\.\d+)?$/.test(prefix)) return null;
                else if (context.hasQuantityColumn && !context.quantityFirst && /\s{2,}$/.test(suffix.text.slice(0, match.index))) {
                    const cell = prefix.match(/^(.+?)\s{2,}(\S)$/);
                    if (cell && hasName(cell[1])) {
                        prefix = cell[1];
                        quantityValue = /^[Il|]$/.test(cell[2]) ? 1 : null;
                    }
                }
            }
        }
        const leading = prefix.match(new RegExp('^(' + multiplier + ')\\s+(.+)$', 'i'));
        if (leading) { quantityValue = countOf(leading[1]); prefix = leading[2]; }
        else if (context.quantityFirst) {
            const first = prefix.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
            if (first) { quantityValue = Number(first[1]); prefix = first[2]; }
        }
        if (context.hasSkuColumn) prefix = prefix.replace(/^\d{4,8}\s+/, '');
        if (!hasName(prefix) || (quantityValue !== null && !validQuantity(quantityValue)) || !Number.isFinite(amount)) return null;
        return { name: clean(prefix), quantity: quantityValue, amount: suffix.discount ? -Math.abs(amount) : amount };
    }

    function parseRecords(records) {
        const out = { items: [], drafts: [], unresolved: [], ignored: [], total: null, itemCount: null, printedSubtotal: null };
        const warehouse = isWarehouse(records);
        const inferred = warehouse ? null : inferQuantityColumns(records);
        const context = {
            hasQuantityColumn: inferred !== null, quantityFirst: inferred === 'left',
            hasSkuColumn: false, hasUnitPriceColumn: false, quantityBeforeUnitPrice: true
        };
        let pending = [], couponLabel = '', waitingTotal = false, totalRank = 0;
        const unresolved = rows => rows.forEach(row => out.unresolved.push(row.raw));
        const flush = () => { unresolved(pending); pending = []; };
        const push = (item, source) => {
            const kind = itemKind(item.name, item.amount);
            if (item.quantity === null && kind === 'item' && item.amount > 0) {
                out.drafts.push({ ...item, sourceLines: source.map(row => row.index) }); return;
            }
            if (!validQuantity(item.quantity) || !Number.isFinite(item.amount)) { unresolved(source); return; }
            if (kind === 'item' && item.amount === 0) { unresolved(source); return; }
            if (kind === 'discount') item.amount = -Math.abs(item.amount);
            out.items.push({ ...item, kind, rawLine: source.map(row => row.raw).join('\n'), sourceLines: source.map(row => row.index) });
        };
        records.forEach(record => {
            const line = record.text;
            if (!line) return;
            const countMatch = line.match(printedCount);
            if (countMatch) {
                flush(); out.itemCount = Number(countMatch[1]); out.ignored.push(record.raw); return;
            }
            const stripped = taxSuffix(line).text, last = stripped.match(money);
            const prefix = last ? stripped.slice(0, last.index).trim() : '';
            const label = footerLabel(last ? prefix : line);
            if (last && /^(?:商品小計|品項小計|小計|sub\s*total)\s*[:：]?$/i.test(label)) {
                flush(); waitingTotal = false; out.printedSubtotal = amountOf(last[1]); out.ignored.push(record.raw); return;
            }
            if (total.test(label)) {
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
            const heading = footerLabel(line);
            const compact = heading.replace(/[\s.。|:：]+/g, '');
            if (header.test(line) || compactHeader.test(compact)) {
                flush();
                const quantityIndex = heading.search(quantityColumn), priceIndex = heading.search(unitPriceColumn);
                const nameIndex = heading.search(/品項名稱|品名|品項|商品名稱|項目|\b(?:ITEM|DESCRIPTION)\b/i);
                context.hasQuantityColumn ||= quantityIndex >= 0;
                context.hasUnitPriceColumn ||= priceIndex >= 0;
                context.hasSkuColumn ||= /商品編號|貨號|\bSKU\b|\bCODE\b/i.test(heading);
                if (quantityIndex >= 0 && nameIndex >= 0) context.quantityFirst = quantityIndex < nameIndex;
                if (quantityIndex >= 0 && priceIndex >= 0) context.quantityBeforeUnitPrice = quantityIndex < priceIndex;
                out.ignored.push(record.raw); return;
            }
            if (ignore.test(heading) || ignore.test(label) || meta.test(line) || identifier.test(line)
                || storeHeading.test(line)
                || /^\d{2,4}[-/]\d{1,2}[-/]\d{1,2}(?:\s|$)/.test(line)
                || /^(?:0\d[- ]?\d{3,4}[- ]?\d{4}|0\d{2}[- ]?\d{3}[- ]?\d{3})$/.test(line)
                || /^[-_=—─*]+$/.test(line)
                || /^.+店\s*#\s*\d+$/.test(line)
                || /(?:路|街).{0,20}\d+號$/.test(line)
                || /^.{2,5}市\s*.{1,5}區\s*\d{3,5}$/.test(line)
                || /^\(?T\s*[-=]\s*含稅\)?$/i.test(line)) {
                flush(); out.ignored.push(record.raw); return;
            }
            if (warehouse) {
                const detail = findWarehouseDetail(line);
                if (!detail) {
                    if (hasName(line)) pending.push(record);
                    else { flush(); out.unresolved.push(record.raw); }
                    return;
                }
                const { start } = detail;
                const previous = pending.pop();
                const nearby = previous && (!Number.isFinite(record.y0) || record.y0 - previous.y0 <= Math.max(record.height, previous.height) * 3);
                const previousName = nearby ? warehouseName(previous.text) : '';
                const inlineName = start > 0 ? warehouseName(line.slice(0, start)) : '';
                const detachedPrefix = start > 0 && /^\s{3,}/.test(line.slice(start)) && han.test(previousName) && !han.test(inlineName);
                const usePrevious = nearby && (start === 0 || detachedPrefix);
                const candidate = usePrevious ? previousName : inlineName;
                const nameBox = usePrevious && !han.test(candidate) && previous.confidence < 40 ? previous.box : null;
                const label = nameBox ? '' : candidate;
                const source = usePrevious ? [previous, record] : [record];
                if (previous && !usePrevious) pending.push(previous);
                flush();
                if (detail.discount || adjustment.test(candidate) || (couponLabel && !candidate && !nameBox)) {
                    if (detail.amount) push({ name: candidate || couponLabel || '折扣', quantity: detail.quantity || 1, amount: -Math.abs(detail.amount) }, source);
                } else if (label && validQuantity(detail.quantity) && detail.amount > 0) {
                    push({ name: label, quantity: detail.quantity, amount: detail.amount }, source);
                } else {
                    out.drafts.push({ name: label, quantity: detail.quantity, amount: detail.amount > 0 ? detail.amount : null, sourceLines: source.map(row => row.index), nameBox });
                }
                couponLabel = '';
                return;
            }
            const detail = details(line, context);
            if (detail) {
                if (pending.length) {
                    // Only join additional name lines when indentation or punctuation
                    // supports it; ambiguous fragments remain available for correction.
                    let start = pending.length - 1;
                    const translated = pending[start], chinese = pending[start - 1];
                    const translation = detail.hasUnitPrice && context.hasUnitPriceColumn && chinese && han.test(chinese.text)
                        && !han.test(translated.text) && /^[A-Za-z][A-Za-z\s'()-]+$/.test(translated.text)
                        && (!Number.isFinite(chinese.y0) || (translated.y0 - chinese.y0 <= chinese.height * 2.5
                            && record.y0 - chinese.y0 <= chinese.height * 4.5));
                    if (translation) start--;
                    while (!translation && start > 0) {
                        const before = pending[start - 1], after = pending[start];
                        const indented = Number.isFinite(before.x0) && Number.isFinite(after.x0)
                            && after.x0 >= before.x0 && after.x0 - before.x0 <= (after.height || 20)
                            && after.y0 - before.y0 <= (after.height || 20) * 2.2;
                        if (!indented && !/[（(\-]$/.test(before.text) && !/^[)）]/.test(after.text)) break;
                        start--;
                    }
                    unresolved(pending.slice(0, start));
                    const names = pending.slice(start);
                    const name = translation ? chinese.text : joinHan(names.map(row => row.text).join(' '));
                    if (standaloneId.test(stripped)) { unresolved([...names, record]); pending = []; return; }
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

    function bounds(words) {
        return {
            x0: Math.min(...words.map(word => word.bbox.x0)),
            x1: Math.max(...words.map(word => word.bbox.x1)),
            y0: Math.min(...words.map(word => word.bbox.y0)),
            y1: Math.max(...words.map(word => word.bbox.y1))
        };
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
        // Require repeated SKU/quantity positions before filtering words at the
        // sides. A partially recognized last price must not shrink the right edge.
        const anchors = rows.flatMap(row => {
            const start = row.words.findIndex((word, index) => /^\d{4,8}$/.test(normalize(word.text))
                && warehouseDetail(row.words.slice(index).map(part => normalize(part.text)).join(' '))?.marked);
            return start >= 0 ? [row.words[start].bbox.x0] : [];
        });
        const skuLeft = median(anchors);
        const aligned = anchors.filter(left => Math.abs(left - skuLeft) < height * 1.5).length >= 3;
        const left = aligned ? skuLeft - height * 1.7 : -Infinity;
        const originalBoxes = Array.isArray(data.lines) ? data.lines.map(line => line.bbox).filter(Boolean) : [];
        return rows.sort((a, b) => a.center - b.center).flatMap(row => {
            const parts = row.words.filter(word => (word.bbox.x0 + word.bbox.x1) / 2 >= left);
            if (!parts.length) return [];
            const raw = parts.map((word, index) => {
                const gap = index ? word.bbox.x0 - parts[index - 1].bbox.x1 : 0;
                return (index ? (gap > height * 1.5 ? '   ' : ' ') : '') + word.text.trim();
            }).join('').replace(/([\u3400-\u9fff]) (?=[\u3400-\u9fff])/g, '$1');
            const box = bounds(parts);
            const originalBox = originalBoxes.find(candidate =>
                candidate.x0 <= box.x0 + height && candidate.x1 >= box.x1 - height
                && Math.abs(candidate.y0 + candidate.y1 - box.y0 - box.y1) <= height
                && candidate.y1 - candidate.y0 <= (box.y1 - box.y0) * 1.25);
            return [{
                raw, text: normalize(raw), x0: box.x0, y0: box.y0, height: box.y1 - box.y0,
                box: originalBox || box, parts, confidence: median(parts.map(word => word.confidence).filter(Number.isFinite))
            }];
        }).map((row, index) => ({ ...row, index }));
    }

    function nameRegion(name, record) {
        const key = normalize(name).replace(/\s+/g, '');
        const parts = record.parts;
        for (let start = 0; start < parts.length; start++) {
            let seen = '';
            for (let end = start; end < parts.length; end++) {
                seen += normalize(parts[end].text).replace(/\s+/g, '');
                if (!key.startsWith(seen)) break;
                if (seen === key) {
                    const words = parts.slice(start, end + 1);
                    const scores = words.map(word => word.confidence).filter(Number.isFinite);
                    const box = { ...bounds(words), clipLeft: parts[start - 1]?.bbox.x1, clipRight: parts[end + 1]?.bbox.x0 };
                    return { box, confidence: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null };
                }
            }
        }
        return null;
    }

    function markNamesForRereading(result, lines) {
        const hasChinese = lines.some(row => han.test(row.text));
        result.items = result.items.filter(item => {
            if (!isMerchandise(item) || han.test(item.name)) return true;
            for (const index of item.sourceLines) {
                const region = nameRegion(item.name, lines[index]);
                if (!region) continue;
                if (!hasChinese && !(region.confidence !== null && region.confidence < 40)) return true;
                if (hasChinese && region.confidence !== null && region.confidence < 40) {
                    result.drafts.push({ ...item, name: '', nameBox: region.box }); return false;
                }
                item.nameBox = region.box; return true;
            }
            return true;
        });
    }

    function parseOcr(data, { rereadChinese = false } = {}) {
        if (!data || typeof data !== 'object') return parse(data);
        const lines = ocrLines(data);
        if (!lines) return parse(data.text);
        const parsed = parseRecords(lines);
        if (!parsed.items.some(isMerchandise) && !parsed.drafts.length) {
            const byText = parse(data.text);
            if (byText.items.some(isMerchandise) || byText.drafts.length) return byText;
        }
        if (rereadChinese) markNamesForRereading(parsed, lines);
        return parsed;
    }

    const isMerchandise = item => item.kind === 'item' && item.amount > 0;
    const itemLine = item => (item.name ? item.name + ' ' : '') + '×' + (item.quantity ?? '') + (item.amount == null ? '' : ' ' + item.amount);
    const formatItems = items => items.filter(isMerchandise).map(itemLine).join('\n');

    function formatOcrPreview(result) {
        return [...result.items.filter(isMerchandise), ...result.drafts]
            .sort((a, b) => a.sourceLines[0] - b.sourceLines[0]).map(itemLine).join('\n');
    }

    function parsePreview(text) {
        const items = [], unresolved = [], formatted = [];
        String(text || '').split(/\r?\n/).forEach((raw, index) => {
            const line = normalize(raw);
            if (!line) return;
            let item;
            const match = line.match(canonicalItem);
            if (match && hasName(match[1])) {
                const name = clean(match[1]), amount = amountOf(match[3]);
                item = { name, quantity: Number(match[2]), amount, kind: itemKind(name, amount) };
            } else if (!/^×|\s×(?:\s|$)/.test(line)) {
                // Keep the manual formats accepted by the existing editor. Do
                // not pair adjacent edited lines: they are independent items.
                item = parseRecords([{ raw, text: line, index }]).items.find(isMerchandise);
            }
            if (item && isMerchandise(item) && validQuantity(item.quantity) && Number.isFinite(item.amount) && !/^×/.test(item.name)) {
                items.push(item); formatted.push(itemLine(item));
            } else {
                unresolved.push(raw); formatted.push(raw);
            }
        });
        return { items, unresolved, formatted: formatted.join('\n') };
    }

    root.SplitEasyReceiptItems = { parse, parseOcr, parsePreview, formatItems, formatOcrPreview };
    if (typeof module === 'object' && module.exports) module.exports = root.SplitEasyReceiptItems;
})(typeof window !== 'undefined' ? window : globalThis);
