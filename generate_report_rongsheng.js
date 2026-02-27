const fs = require('fs');
const iconv = require('iconv-lite');
const { parse } = require('csv-parse/sync');
const XLSX = require('xlsx');

// ------------------------------------------------------------------
// Helper: Load Data (Stream-based due to large files)
// ------------------------------------------------------------------
const loadData = () => {
    const allRecords = [];
    const files = [
        '/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV',
        '/root/.openclaw/workspace/uploads/extracted/中继段-2.CSV'
    ];

    console.log("Loading data...");
    files.forEach(file => {
        try {
            const buf = fs.readFileSync(file);
            const str = iconv.decode(buf, 'gbk');
            // Basic line splitting for memory efficiency
            const lines = str.split('\n');
            const header = lines[0].split(',');
            
            // Map headers to indices
            const idxStart = header.indexOf('始端机房');
            const idxEnd = header.indexOf('终端机房');
            const idxStatus = header.indexOf('业务状态');
            const idxName = header.indexOf('名称');
            
            if (idxStart === -1) return;

            for(let i=1; i<lines.length; i++) {
                const line = lines[i];
                if (!line) continue;
                const cols = line.split(',');
                
                allRecords.push({
                    name: cols[idxName] || '',
                    start: cols[idxStart] || '',
                    end: cols[idxEnd] || '',
                    status: cols[idxStatus] || '',
                    raw: cols // Keep raw for full details if needed
                });
            }
        } catch (e) {
            console.error(`Error loading ${file}: ${e.message}`);
        }
    });
    return allRecords;
};

// ------------------------------------------------------------------
// Main Logic: Generate Report with Detail Sheets
// ------------------------------------------------------------------
const run = async () => {
    const allRecords = loadData();
    console.log(`Total records loaded: ${allRecords.length}`);

    // Target Info
    const targetAddress = "荣盛投大厦";
    const reportDate = new Date().toISOString().split('T')[0];
    
    // Search Steps Configuration
    const steps = [
        {
            id: "step1",
            name: "第一步：精确匹配 (荣盛投大厦)",
            term: "荣盛投大厦",
            regionFilter: null,
            matches: []
        },
        {
            id: "step2",
            name: "第二步：修正匹配 (去'大厦', 搜'荣盛投')",
            term: "荣盛投",
            regionFilter: null,
            matches: []
        },
        {
            id: "step3",
            name: "第三步：修正匹配 (去'投', 搜'荣盛')",
            term: "荣盛",
            regionFilter: null,
            matches: []
        },
        {
            id: "step4",
            name: "第四步：模糊匹配 (荣盛 + 大厦)",
            term: "荣盛",
            regionFilter: "大厦", // Using regionFilter as secondary keyword here
            matches: []
        },
        {
            id: "step5",
            name: "第五步：模糊匹配 (荣盛 + 投资)",
            term: "荣盛",
            regionFilter: "投资", // Assuming '投' might be short for '投资'
            matches: []
        }
    ];

    // Execution
    steps.forEach(step => {
        step.matches = allRecords.filter(r => {
            const hitTerm = r.start.includes(step.term) || r.end.includes(step.term);
            let hitRegion = true;
            if (step.regionFilter) {
                hitRegion = r.start.includes(step.regionFilter) || r.end.includes(step.regionFilter);
            }
            return hitTerm && hitRegion;
        });
    });

    // Create Workbook
    const wb = XLSX.utils.book_new();

    // --- SHEET 1: 勘查报告 (Summary) ---
    const summaryRows = [
        ["资源勘查报告"],
        [`目标地址：${targetAddress}`],
        [`勘查日期：${reportDate}`],
        [],
        ["勘查步骤与结果"],
        [],
        ["步骤", "匹配关键词", "搜索范围", "匹配结果", "在网数", "结论"]
    ];

    steps.forEach(step => {
        const count = step.matches.length;
        const onlineCount = step.matches.filter(m => m.status.includes('在网')).length;
        
        let conclusion = "未找到";
        if (count > 0) {
            if (step.name.includes("精确") || step.name.includes("修正")) {
                conclusion = "目标地址/楼栋有资源覆盖";
            } else {
                conclusion = "周边区域有资源覆盖";
            }
        } else {
            if (step.name.includes("精确")) conclusion = "未找到 (系统中命名与原始地址可能不一致)";
            else conclusion = "系统中无此命名资源";
        }

        summaryRows.push([
            step.name,
            step.term + (step.regionFilter ? ` (+${step.regionFilter})` : ""),
            "中继段 始端/终端机房",
            count > 0 ? `找到 ${count} 条记录` : "未找到",
            onlineCount > 0 ? `${onlineCount} 条` : "-",
            conclusion
        ]);
    });

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    // Auto-width
    wsSummary['!cols'] = [{wch: 35}, {wch: 35}, {wch: 25}, {wch: 20}, {wch: 10}, {wch: 35}];
    XLSX.utils.book_append_sheet(wb, wsSummary, "勘查报告");

    // --- SHEET 2+: Details (One sheet per successful step, or one big detail sheet?) ---
    // User asked for "put detail in sub-sheet". A clean way is one "明细表" containing all findings,
    // marked by which step found them.

    const detailHeaders = ["对应步骤", "中继段名称", "业务状态", "始端机房", "终端机房"];
    const detailRows = [detailHeaders];
    
    // To avoid duplicates if steps overlap (e.g. precise matches are also found in broader steps)
    const seenRecords = new Set();

    steps.forEach(step => {
        if (step.matches.length > 0) {
            step.matches.forEach(m => {
                const uniqueKey = m.name + m.start + m.end;
                if (!seenRecords.has(uniqueKey)) {
                    seenRecords.add(uniqueKey);
                    detailRows.push([
                        step.name, // Which step found this
                        m.name,
                        m.status,
                        m.start,
                        m.end
                    ]);
                }
            });
            // Add an empty separator row if needed, but for data processing continuous is better.
        }
    });

    if (detailRows.length > 1) {
        const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
        wsDetail['!cols'] = [{wch: 30}, {wch: 50}, {wch: 10}, {wch: 40}, {wch: 40}];
        XLSX.utils.book_append_sheet(wb, wsDetail, "中继段明细");
    } else {
        // If no matches at all, still create empty sheet
        const wsDetail = XLSX.utils.aoa_to_sheet([["无匹配记录"]]);
        XLSX.utils.book_append_sheet(wb, wsDetail, "中继段明细");
    }

    // Write File
    const filename = `勘查报告_荣盛投大厦_${Date.now()}.xlsx`;
    const outPath = `/root/.openclaw/workspace/uploads/${filename}`;
    XLSX.writeFile(wb, outPath);

    console.log(`Generated: ${outPath}`);
    console.log(`Filename: ${filename}`);
};

run();
