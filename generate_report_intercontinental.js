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
    const targetAddress = "深圳市宝安区福海街道展城社区福园二路93号会展湾东城广场二期7栋招商会展中心城洲际酒店";
    const reportDate = new Date().toISOString().split('T')[0];
    
    // Search Steps Configuration
    const steps = [
        {
            id: "step1",
            name: "第一步：核心地标匹配 (洲际酒店)",
            term: "洲际酒店",
            regionFilter: null, // "宝安" might be too strict if not explicitly in segment name
            matches: []
        },
        {
            id: "step2",
            name: "第二步：核心楼盘匹配 (会展湾)",
            term: "会展湾",
            regionFilter: null,
            matches: []
        },
        {
            id: "step3",
            name: "第三步：广场匹配 (东城广场)",
            term: "东城广场",
            regionFilter: null,
            matches: []
        },
        {
            id: "step4",
            name: "第四步：区域匹配 (招商会展)",
            term: "招商会展",
            regionFilter: null,
            matches: []
        },
        {
            id: "step5",
            name: "第五步：路名匹配 (福园二路)",
            term: "福园二路",
            regionFilter: null,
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
            if (step.id === 'step1' || step.id === 'step2') {
                conclusion = "✅ 核心地标/楼盘有资源覆盖";
            } else if (step.id === 'step3' || step.id === 'step4') {
                 conclusion = "✅ 周边楼宇有资源覆盖";
            } else {
                 conclusion = "⭕ 该路段有资源覆盖";
            }
        } else {
            conclusion = "未找到";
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
    const detailHeaders = ["对应步骤", "中继段名称", "业务状态", "始端机房", "终端机房"];
    const detailRows = [detailHeaders];
    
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
        }
    });

    if (detailRows.length > 1) {
        const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
        wsDetail['!cols'] = [{wch: 30}, {wch: 50}, {wch: 10}, {wch: 40}, {wch: 40}];
        XLSX.utils.book_append_sheet(wb, wsDetail, "中继段明细");
    } else {
        const wsDetail = XLSX.utils.aoa_to_sheet([["无匹配记录"]]);
        XLSX.utils.book_append_sheet(wb, wsDetail, "中继段明细");
    }

    // Write File
    const filename = `勘查报告_洲际酒店_会展湾_${Date.now()}.xlsx`;
    const outPath = `/root/.openclaw/workspace/uploads/${filename}`;
    XLSX.writeFile(wb, outPath);

    console.log(`Generated: ${outPath}`);
    console.log(`Filename: ${filename}`);
};

run();
