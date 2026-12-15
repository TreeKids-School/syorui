export interface ParsedRecord {
  date: string;            // "8月12日"
  formattedDate: string;   // "2026-08-12"
  supportContent: string[];
  resultInfo: string;
  futurePlan: string;
}

// 単一シートから日報レコードをパース
export function parseSheetRecords(grid: unknown[][], targetYearMonth: string): { records: ParsedRecord[]; goals: string } {
  const [targetY, targetM] = targetYearMonth.split('-');
  const defaultMonthNum = parseInt(targetM, 10);

  // 1. 支援目標の検出
  let excelGoals = '';
  const goalLines: string[] = [];
  for (let r = 0; r < Math.min(grid.length, 15); r++) {
    const row = grid[r] || [];
    for (let c = 0; c < row.length; c++) {
      const val = String(row[c] || '').replace(/[\s　]+/g, '');
      if (val === '支援目標' || (val.includes('支援目標') && !val.includes('具体的支援目標'))) {
        // 右隣のセルまたは下行
        for (let ro = 0; ro <= 5; ro++) {
          const tr = grid[r + ro];
          if (!tr) continue;
          const gVal = String(tr[c] || tr[0] || '').trim();
          if (gVal && !gVal.includes('日付') && !gVal.includes('令和') && !gVal.includes('療育内容')) {
            if (!goalLines.includes(gVal)) goalLines.push(gVal);
          }
        }
        break;
      }
    }
    if (goalLines.length > 0) break;
  }
  excelGoals = goalLines.join('\n').trim();

  // 2. テーブルヘッダーとレコードの検出
  let headerRowIdx = -1;
  let dateIdx = -1;
  let supportIdx = -1;
  let resultIdx = -1;
  let futureIdx = -1;

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    if (!row || !Array.isArray(row)) continue;

    const cleanCells = Array.from(row).map(val => String(val || '').replace(/[\s　\n\r]+/g, ''));
    const dIdx = cleanCells.findIndex(val => val === '日付');
    if (dIdx !== -1) {
      const hasSupport = cleanCells.some(val => val.includes('療育内容'));
      const hasResult = cleanCells.some(val => val.includes('結果') || val.includes('行った結果'));
      const hasFuture = cleanCells.some(val => val.includes('予定') || val.includes('今後の予定'));

      if ((hasSupport ? 1 : 0) + (hasResult ? 1 : 0) + (hasFuture ? 1 : 0) >= 2) {
        headerRowIdx = r;
        dateIdx = dIdx;
        supportIdx = cleanCells.findIndex(val => val.includes('療育内容'));
        resultIdx = cleanCells.findIndex(val => val.includes('結果') || val.includes('行った結果'));
        futureIdx = cleanCells.findIndex(val => val.includes('予定') || val.includes('今後の予定'));
        break;
      }
    }
  }

  if (headerRowIdx === -1 || dateIdx === -1) {
    return { records: [], goals: excelGoals };
  }

  const SUPPORT_CONTENT_OPTIONS = [
    '①認知・行動',
    '②運動・感覚',
    '③言語・コミュニケーション',
    '④健康・生活',
    '⑤人間関係・社会性'
  ];

  const records: ParsedRecord[] = [];
  let currentDateStr = '';
  let currentFormattedDate = '';
  let currentSupport: string[] = [];
  let resultLines: string[] = [];
  let futureLines: string[] = [];

  const commitCurrent = () => {
    if (currentFormattedDate && (currentSupport.length > 0 || resultLines.length > 0 || futureLines.length > 0)) {
      records.push({
        date: currentDateStr,
        formattedDate: currentFormattedDate,
        supportContent: [...currentSupport],
        resultInfo: resultLines.join('\n').trim(),
        futurePlan: futureLines.join('\n').trim()
      });
    }
  };

  for (let r = headerRowIdx + 1; r < grid.length; r++) {
    const row = grid[r];
    if (!row) continue;

    const rawDateVal = row[dateIdx];
    let firstColVal = '';
    if (typeof rawDateVal === 'number' && Number.isInteger(rawDateVal) && rawDateVal >= 1 && rawDateVal <= 31) {
      firstColVal = String(rawDateVal);
    } else if (typeof rawDateVal === 'number') {
      // Excelシリアル値 (1900年基準)
      const dateObj = new Date(Math.round((rawDateVal - 25569) * 86400 * 1000));
      const m = dateObj.getUTCMonth() + 1;
      const d = dateObj.getUTCDate();
      firstColVal = `${m}月${d}日`;
    } else {
      firstColVal = String(rawDateVal || '').trim();
    }

    // フッター判定
    if (firstColVal.includes('作成者') || firstColVal.includes('署名') || firstColVal.includes('令和')) {
      break;
    }

    // 日付判定
    let isNewDate = false;
    let parsedDateText = '';
    let formattedYmd = '';

    if (firstColVal !== '') {
      // "8月12日" or "2026-08-12"
      const ymdMatch = firstColVal.match(/(?:\d{4}|\d{2})[年/\-.]\s*(\d{1,2})[月/\-.]\s*(\d{1,2})日?/);
      const mdMatch = firstColVal.match(/(\d{1,2})[月/\-.]\s*(\d{1,2})日?/);
      const dayOnlyMatch = firstColVal.match(/^(\d{1,2})日?$/);

      if (ymdMatch) {
        const m = parseInt(ymdMatch[1], 10);
        const d = parseInt(ymdMatch[2], 10);
        parsedDateText = `${m}月${d}日`;
        formattedYmd = `${targetY}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        isNewDate = true;
      } else if (mdMatch) {
        const m = parseInt(mdMatch[1], 10);
        const d = parseInt(mdMatch[2], 10);
        parsedDateText = `${m}月${d}日`;
        formattedYmd = `${targetY}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        isNewDate = true;
      } else if (dayOnlyMatch) {
        const d = parseInt(dayOnlyMatch[1], 10);
        parsedDateText = `${defaultMonthNum}月${d}日`;
        formattedYmd = `${targetY}-${targetM.padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        isNewDate = true;
      }
    }

    if (isNewDate) {
      commitCurrent();
      currentDateStr = parsedDateText;
      currentFormattedDate = formattedYmd;
      currentSupport = [];
      resultLines = [];
      futureLines = [];
    }

    if (currentFormattedDate) {
      // 療育内容
      if (supportIdx !== -1 && row[supportIdx]) {
        const rawSup = String(row[supportIdx]).trim();
        SUPPORT_CONTENT_OPTIONS.forEach(opt => {
          const kw = opt.replace(/^[①-⑤]/, '').split('・')[0];
          if (rawSup.includes(kw) && !currentSupport.includes(opt)) {
            currentSupport.push(opt);
          }
        });
      }

      // 療育結果・今後の予定
      if (resultIdx !== -1 && row[resultIdx]) {
        const rText = String(row[resultIdx]).trim();
        if (rText && !resultLines.includes(rText)) {
          resultLines.push(rText);
        }
      }
      if (futureIdx !== -1 && row[futureIdx]) {
        const fText = String(row[futureIdx]).trim();
        if (fText && !futureLines.includes(fText)) {
          futureLines.push(fText);
        }
      }
    }
  }
  commitCurrent();

  return { records, goals: excelGoals };
}
