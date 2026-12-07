(function (root) {
    'use strict';

    const CURRENCIES = [
        { code: 'TWD', label: '新臺幣 TWD', patterns: [/\bTWD\b/i, /\bNTD\b/i, /NT\$/i, /新臺幣/, /台幣/] },
        { code: 'JPY', label: '日圓 JPY', patterns: [/\bJPY\b/i, /日圓/, /円/, /￥/] },
        { code: 'KRW', label: '韓元 KRW', patterns: [/\bKRW\b/i, /韓元/, /원/, /₩/] },
        { code: 'USD', label: '美元 USD', patterns: [/\bUSD\b/i, /US\$/i, /美元/] },
        { code: 'EUR', label: '歐元 EUR', patterns: [/\bEUR\b/i, /歐元/, /€/] },
        { code: 'GBP', label: '英鎊 GBP', patterns: [/\bGBP\b/i, /英鎊/, /£/] },
        { code: 'HKD', label: '港幣 HKD', patterns: [/\bHKD\b/i, /HK\$/i, /港幣/] },
        { code: 'CNY', label: '人民幣 CNY', patterns: [/\bCNY\b/i, /\bRMB\b/i, /人民幣/, /人民币/] },
        { code: 'AUD', label: '澳幣 AUD', patterns: [/\bAUD\b/i, /A\$/i, /澳幣/] },
        { code: 'CAD', label: '加幣 CAD', patterns: [/\bCAD\b/i, /C\$/i, /加幣/] },
        { code: 'SGD', label: '新加坡幣 SGD', patterns: [/\bSGD\b/i, /S\$/i, /新加坡幣/] },
        { code: 'THB', label: '泰銖 THB', patterns: [/\bTHB\b/i, /泰銖/, /฿/] },
        { code: 'MYR', label: '馬幣 MYR', patterns: [/\bMYR\b/i, /\bRM\s?/i, /馬幣/] },
        { code: 'PHP', label: '菲律賓披索 PHP', patterns: [/\bPHP\b/i, /₱/, /披索/] },
        { code: 'VND', label: '越南盾 VND', patterns: [/\bVND\b/i, /₫/, /越南盾/] },
        { code: 'IDR', label: '印尼盾 IDR', patterns: [/\bIDR\b/i, /\bRp\s?/i, /印尼盾/] }
    ];

    const normalizeFullWidth = (value) => String(value || '')
        .replace(/[０-９]/g, character => String(character.charCodeAt(0) - 0xFEE0))
        .replace(/，/g, ',')
        .replace(/．/g, '.')
        .replace(/：/g, ':')
        .replace(/￥/g, '¥');

    const parseAmountToken = (token) => {
        let value = String(token || '').replace(/[^\d,.'-]/g, '').replace(/'/g, '');
        if (!value || !/\d/.test(value)) return null;
        const commaCount = (value.match(/,/g) || []).length;
        const dotCount = (value.match(/\./g) || []).length;
        if (commaCount && dotCount) {
            const decimalMark = value.lastIndexOf(',') > value.lastIndexOf('.') ? ',' : '.';
            const thousandsMark = decimalMark === ',' ? /\./g : /,/g;
            value = value.replace(thousandsMark, '').replace(decimalMark, '.');
        } else if (commaCount) {
            const tailLength = value.length - value.lastIndexOf(',') - 1;
            value = commaCount === 1 && tailLength === 2 ? value.replace(',', '.') : value.replace(/,/g, '');
        } else if (dotCount > 1) {
            value = value.replace(/\./g, '');
        }
        const amount = Number.parseFloat(value);
        return Number.isFinite(amount) ? Math.abs(amount) : null;
    };

    const extractCurrency = (text, preferredCurrency) => {
        const normalized = normalizeFullWidth(text);
        for (const currency of CURRENCIES) {
            if (currency.patterns.some(pattern => pattern.test(normalized))) {
                return { currency: currency.code, ambiguous: false };
            }
        }
        if (/¥/.test(normalized)) {
            if (/[円ぁ-んァ-ヶ一-龠]/.test(normalized)) return { currency: 'JPY', ambiguous: false };
            if (/人民|人民币|RMB|CNY/i.test(normalized)) return { currency: 'CNY', ambiguous: false };
        }
        if (/\$/.test(normalized)) return { currency: preferredCurrency || 'USD', ambiguous: !/\b(?:USD|AUD|CAD|SGD|HKD)\b/i.test(normalized) };
        return { currency: preferredCurrency || 'USD', ambiguous: true };
    };

    const formatDate = (year, month, day) => {
        let numericYear = Number.parseInt(year, 10);
        const numericMonth = Number.parseInt(month, 10);
        const numericDay = Number.parseInt(day, 10);
        if (numericYear < 100) numericYear += numericYear >= 70 ? 1900 : 2000;
        if (numericYear < 2000 || numericYear > 2100 || numericMonth < 1 || numericMonth > 12 || numericDay < 1 || numericDay > 31) return '';
        return `${numericYear}-${String(numericMonth).padStart(2, '0')}-${String(numericDay).padStart(2, '0')}`;
    };

    const extractDate = (text) => {
        const normalized = normalizeFullWidth(text);
        let match = normalized.match(/\b(20\d{2})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})\s*日?/);
        if (match) return { date: formatDate(match[1], match[2], match[3]), rawDate: match[0], ambiguous: false };
        match = normalized.match(/\b(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(20\d{2})\b/);
        if (match) return { date: '', rawDate: match[0], ambiguous: true };
        match = normalized.match(/\b(20\d{2})(\d{2})(\d{2})\b/);
        if (match) return { date: formatDate(match[1], match[2], match[3]), rawDate: match[0], ambiguous: false };
        return { date: '', rawDate: '', ambiguous: false };
    };

    const amountPattern = /(?:[$€£¥₩₱฿]\s*)?(?:\d{1,3}(?:[,'\s.]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/g;
    const positiveTotalPattern = /grand\s*total|amount\s*due|balance\s*due|total\s*amount|\btotal\b|總計|合計|應付|實付|總額|お会計|お買上|総合計|合計金額|총\s*금액|결제\s*금액|합계|총액/i;
    const strongestTotalPattern = /grand\s*total|amount\s*due|balance\s*due|總計|應付總額|総合計|合計金額|결제\s*금액|총액/i;
    const negativeTotalPattern = /sub\s*total|subtotal|小計|税|tax|vat|change|cash|tender|discount|折扣|折引|お預|釣銭|거스름|현금|card\s*(?:no|number)/i;

    const extractTotal = (lines) => {
        const candidates = [];
        lines.forEach((line, lineIndex) => {
            const tokens = line.match(amountPattern) || [];
            tokens.forEach((token, tokenIndex) => {
                const amount = parseAmountToken(token);
                if (!amount || amount > 100000000) return;
                let score = Math.min(20, Math.log10(amount + 1) * 4);
                if (positiveTotalPattern.test(line)) score += 70;
                if (strongestTotalPattern.test(line)) score += 35;
                if (negativeTotalPattern.test(line)) score -= 85;
                if (/[$€£¥₩₱฿]|\b(?:TWD|NTD|JPY|KRW|USD|EUR|GBP|HKD|CNY|RMB|AUD|CAD|SGD|THB|MYR|PHP|VND|IDR)\b/i.test(line)) score += 12;
                if (/\d{1,2}[/:.-]\d{1,2}[/:.-]\d{2,4}/.test(line)) score -= 35;
                if (/\d{1,2}:\d{2}/.test(line)) score -= 25;
                if (tokenIndex === tokens.length - 1) score += 5;
                score += Math.min(6, lineIndex / Math.max(1, lines.length) * 6);
                candidates.push({ amount, line, score });
            });
        });
        candidates.sort((left, right) => right.score - left.score || right.amount - left.amount);
        const best = candidates[0];
        return best ? { amount: best.amount, sourceLine: best.line, confident: best.score >= 55 } : { amount: null, sourceLine: '', confident: false };
    };

    const guessMerchant = (lines) => {
        const ignored = /receipt|invoice|tax\s*invoice|welcome|thank\s*you|電話|tel\b|fax\b|address|地址|發票|領収書|レシート|영수증|사업자|日時|date\b/i;
        const candidate = lines.slice(0, 10).find(line => {
            const letters = line.replace(/[^A-Za-z\u3400-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/g, '');
            return letters.length >= 2 && !ignored.test(line) && !positiveTotalPattern.test(line) && !/^[-_=*\s]+$/.test(line);
        });
        return candidate ? candidate.replace(/\s{2,}/g, ' ').trim().slice(0, 60) : '';
    };

    const parseText = (rawText, options = {}) => {
        const text = normalizeFullWidth(rawText).replace(/\u0000/g, '');
        const lines = text.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
        const currencyResult = extractCurrency(text, options.preferredCurrency);
        const dateResult = extractDate(text);
        const totalResult = extractTotal(lines);
        return {
            merchant: guessMerchant(lines),
            date: dateResult.date,
            rawDate: dateResult.rawDate,
            dateAmbiguous: dateResult.ambiguous,
            currency: currencyResult.currency,
            currencyAmbiguous: currencyResult.ambiguous,
            amount: totalResult.amount,
            amountSourceLine: totalResult.sourceLine,
            amountConfident: totalResult.confident,
            lineCount: lines.length
        };
    };

    // Find a narrow strip of light paper that stays in the same place across
    // the photo. When the edges are uncertain, use the whole photo.
    const receiptBounds = image => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 200 / Math.max(image.naturalWidth, image.naturalHeight));
        const width = canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        if (width < 45 || height < 70) return null;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.drawImage(image, 0, 0, width, height);
        const pixels = context.getImageData(0, 0, width, height).data;
        const paperAt = (x, y) => {
            const offset = (y * width + x) * 4;
            const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
            return (r + g + b) / 3 >= 150 && Math.max(r, g, b) - Math.min(r, g, b) <= 48;
        };
        const samples = [];
        for (let band = 0; band < 10; band++) {
            const y = Math.round(height * (0.17 + band * 0.075));
            let best = null, start = 0, gap = 0;
            for (let x = 0; x <= width; x++) {
                const paper = x < width && [-2, -1, 0, 1, 2].filter(offset => paperAt(x, y + offset)).length >= 3;
                gap = paper ? 0 : gap + 1;
                if (gap <= 3 && x < width) continue;
                const end = x - gap + 1;
                if (end > start && (!best || end - start > best.right - best.left)) best = { left: start, right: end };
                start = x + 1;
            }
            const span = best && best.right - best.left;
            if (span >= width * 0.22 && span <= width * 0.86 && height >= span * 1.65) samples.push(best);
        }
        if (samples.length < 7) return null;
        const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
        const midLeft = median(samples.map(sample => sample.left)), midRight = median(samples.map(sample => sample.right));
        const edges = samples.filter(sample => Math.abs(sample.left - midLeft) <= width * 0.06 && Math.abs(sample.right - midRight) <= width * 0.06);
        if (edges.length < 7) return null;
        const margin = Math.ceil((midRight - midLeft) * 0.08);
        const left = Math.max(0, Math.min(...edges.map(edge => edge.left)) - margin);
        const right = Math.min(width, Math.max(...edges.map(edge => edge.right)) + margin);
        if (right - left > width * 0.92) return null;

        const lightRow = y => {
            let light = 0;
            for (let x = midLeft; x < midRight; x++) light += Number(paperAt(x, y));
            return light >= (midRight - midLeft) * 0.55;
        };
        let top = 0, bottom = height;
        while (top < height * 0.15 && !lightRow(top)) top++;
        while (bottom > height * 0.85 && !lightRow(bottom - 1)) bottom--;
        top = top < height * 0.15 ? Math.max(0, top - Math.ceil(height * 0.035)) : 0;
        bottom = bottom > height * 0.85 ? Math.min(height, bottom + Math.ceil(height * 0.035)) : height;
        const x = image.naturalWidth / width, y = image.naturalHeight / height;
        return { x: left * x, y: top * y, width: (right - left) * x, height: (bottom - top) * y };
    };

    const preprocessImage = (file, { isolateReceipt = false, enlargeSmall = false } = {}) => new Promise((resolve, reject) => {
        if (!file || !String(file.type || '').startsWith('image/')) {
            reject(new Error('請選擇 JPG、PNG 或 HEIC 相片。'));
            return;
        }
        const objectUrl = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            try {
                const crop = isolateReceipt && receiptBounds(image);
                const source = crop || { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight };
                const maxDimension = isolateReceipt ? 2400 : 1900;
                const longEdge = Math.max(source.width, source.height);
                const maxScale = isolateReceipt ? (enlargeSmall && longEdge < 850 ? 3 : 1.7) : 1;
                const scale = Math.min(maxScale, maxDimension / longEdge);
                const width = Math.max(1, Math.round(source.width * scale));
                const height = Math.max(1, Math.round(source.height * scale));
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const context = canvas.getContext('2d', { willReadFrequently: true });
                context.drawImage(image, source.x, source.y, source.width, source.height, 0, 0, width, height);
                const imageData = context.getImageData(0, 0, width, height);
                const pixels = imageData.data;
                for (let index = 0; index < pixels.length; index += 4) {
                    const gray = 0.299 * pixels[index] + 0.587 * pixels[index + 1] + 0.114 * pixels[index + 2];
                    const contrasted = Math.max(0, Math.min(255, (gray - 128) * 1.35 + 138));
                    pixels[index] = contrasted;
                    pixels[index + 1] = contrasted;
                    pixels[index + 2] = contrasted;
                }
                context.putImageData(imageData, 0, 0);
                resolve({
                    dataUrl: canvas.toDataURL('image/jpeg', 0.9),
                    width,
                    height,
                    originalName: file.name || 'receipt.jpg'
                });
            } catch (error) {
                reject(error);
            } finally {
                URL.revokeObjectURL(objectUrl);
            }
        };
        image.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('無法讀取這張相片，請改用 JPG 或 PNG 再試。'));
        };
        image.src = objectUrl;
    });

    function cropNameImage(photo, rectangle, radians) {
        const canvas = document.createElement('canvas');
        const scale = Math.min(2, 58 / rectangle.height);
        const margin = 16;
        canvas.width = Math.ceil(rectangle.width * scale) + 2 * margin;
        canvas.height = Math.ceil(rectangle.height * scale) + 2 * margin;
        const context = canvas.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.beginPath();
        context.rect(margin, margin, rectangle.width * scale, rectangle.height * scale);
        context.clip();
        context.translate(margin, margin);
        context.scale(scale, scale);
        context.translate(photo.width / 2 - rectangle.left, photo.height / 2 - rectangle.top);
        context.rotate(radians);
        context.drawImage(photo, -photo.width / 2, -photo.height / 2);
        return canvas.toDataURL();
    }

    const nameOutput = { text: true, blocks: false, hocr: false, tsv: false };
    function readableChineseLabel(data) {
        const text = data.text.trim().replace(/\s+/g, ' ').replace(/([\u3400-\u9fff]) (?=[\u3400-\u9fff])/g, '$1');
        return data.confidence >= 50 && (text.match(/[\u3400-\u9fff]/g) || []).length >= 2 ? text : '';
    }

    // Keep the numbers from the full scan and read uncertain labels on their own.
    const recoverItemNames = async (worker, image, data, items, active) => {
        const candidates = items.filter(item => item.nameBox).slice(0, 8);
        if (!candidates.length) return;
        await worker.setParameters({ tessedit_pageseg_mode: '7' });
        const radians = data.rotateRadians || 0;
        let photo;
        for (const item of candidates) {
            if (!active()) return;
            const { x0, y0, x1, y1, clipLeft, clipRight } = item.nameBox;
            const horizontalPad = Math.max(4, Math.ceil((y1 - y0) / 4));
            const verticalPad = Math.max(4, Math.min(8, Math.round((y1 - y0) / 5)));
            const left = Math.max(0, clipLeft || 0, x0 - horizontalPad), top = Math.max(0, y0 - verticalPad);
            const width = Math.min(image.width, clipRight ?? image.width, x1 + horizontalPad * 4) - left;
            const height = Math.min(image.height, y1 + verticalPad) - top;
            if (width <= 0 || height <= 0) continue;
            const { data: direct } = await worker.recognize(image.dataUrl, {
                rectangle: { left, top, width, height }, rotateRadians: radians
            }, nameOutput);
            let label = readableChineseLabel(direct);
            if (!label && active()) {
                // Some mixed-language lines need a tight crop so the English
                // translation below does not enter the rescan.
                if (!photo) {
                    photo = new Image();
                    photo.src = image.dataUrl;
                    await photo.decode();
                }
                const trim = Math.round((y1 - y0) * 0.11);
                const tightTop = Math.max(0, y0 - Math.floor(verticalPad / 2));
                const tightHeight = Math.min(image.height, y1 - trim) - tightTop;
                if (tightHeight > 0 && active()) {
                    const crop = cropNameImage(photo, { left, top: tightTop, width, height: tightHeight }, radians);
                    label = readableChineseLabel((await worker.recognize(crop, {}, nameOutput)).data);
                }
            }
            if (label) item.name = label;
        }
    };

    function itemScanSummary(result) {
        const items = result.items.filter(item => item.kind === 'item' && item.amount > 0);
        const rows = [...items, ...result.drafts];
        return {
            lines: rows.length,
            withNumbers: rows.filter(row => row.quantity > 0 && row.amount > 0).length,
            subtotal: rows.reduce((sum, row) => sum + (row.amount || 0), 0)
        };
    }

    const agreesWithPrintedSubtotal = (summary, printed) => printed > 0 && Math.abs(printed - summary.subtotal) < 0.01;

    async function scanReceiptItems(worker, file, image, parse, { rereadChinese, active, reportProgress }) {
        const recognize = async (prepared, mode) => {
            await worker.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: mode });
            const { data } = await worker.recognize(prepared.dataUrl, { rotateAuto: true }, { text: true, blocks: true, hocr: false, tsv: false });
            return { prepared, data, result: parse(data, { rereadChinese }) };
        };
        let chosen = await recognize(image, '6');
        const first = itemScanSummary(chosen.result);
        const printed = chosen.result.printedSubtotal;
        if (active() && (!first.withNumbers || first.withNumbers < first.lines || (printed > 0 && !agreesWithPrintedSubtotal(first, printed)))) {
            reportProgress('重新辨識帳單欄位');
            try {
                const prepared = await preprocessImage(file, { isolateReceipt: true, enlargeSmall: true });
                if (!active()) return chosen;
                const alternate = await recognize(prepared, '4');
                const second = itemScanSummary(alternate.result);
                const reference = printed ?? alternate.result.printedSubtotal;
                const firstMatches = agreesWithPrintedSubtotal(first, reference);
                const secondMatches = agreesWithPrintedSubtotal(second, reference);
                const moreComplete = second.withNumbers > first.withNumbers && second.lines >= first.lines;
                if (secondMatches !== firstMatches ? secondMatches : moreComplete) chosen = alternate;
                if (active() && rereadChinese && !first.withNumbers && !second.withNumbers) {
                    // If mixed-language recognition could not produce a single
                    // amount, try the already loaded Traditional Chinese model.
                    await worker.reinitialize(['chi_tra'], 1);
                    if (!active()) return chosen;
                    const chinese = await recognize(prepared, '4');
                    if (itemScanSummary(chinese.result).withNumbers) chosen = chinese;
                }
            } catch (_) { /* The complete first OCR response is still available. */ }
        }
        const rows = [...chosen.result.drafts, ...chosen.result.items];
        if (active() && rereadChinese && rows.some(row => row.nameBox)) {
            reportProgress('重新辨識較模糊的品名');
            await recoverItemNames(worker, chosen.prepared, chosen.data, rows, active).catch(() => {});
        }
        return chosen;
    }

    root.SplitEasyReceiptOcr = {
        currencies: CURRENCIES.map(({ code, label }) => ({ code, label })),
        parseText,
        parseAmountToken,
        preprocessImage,
        recoverItemNames,
        scanReceiptItems
    };
})(typeof window !== 'undefined' ? window : globalThis);

