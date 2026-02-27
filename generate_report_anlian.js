const fs = require('fs');
const iconv = require('iconv-lite');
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
            const lines = str.split('\n');
            const header = lines[0].split(',');
            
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
                    raw: cols 
                });
            }
        } catch (e) {
            console.error(`Error loading ${file}: ${e.message}`);
        }
    });
    return allRecords;
};

// ------------------------------------------------------------------
// Main Logic
// ------------------------------------------------------------------
const run = async () => {
    const allRecords = loadData();
    console.log(`Total records loaded: ${allRecords.length}`);

    // Target Info
    const targetName = "安联大厦";
    const targetFloor = "5楼"; // or 5层
    const targetAddress = `${targetName}${targetFloor}`;
    const reportDate = new Date().toISOString().split('T')[0];
    
    // Search Steps Configuration
    const steps = [
        {
            id: "step1",
            name: "第一步：精确匹配",
            term: "安联大厦5楼", // check "5楼"
            altTerm: "安联大厦5层", // check "5层"
            matches: []
        },
        {
            id: "step2",
            name: "第二步：楼栋匹配",
            term: "安联大厦",
            matches: []
        },
        {
            id: "step3",
            name: "第三步：模糊匹配 (安联)",
            term: "安联",
            matches: []
        }
    ];

    // Execution
    steps.forEach(step => {
        step.matches = allRecords.filter(r => {
            const start = r.start;
            const end = r.end;
            
            // Check primary term
            let hit = start.includes(step.term) || end.includes(step.term);
            
            // Check alt term if exists (for 5楼 vs 5层)
            if (!hit && step.altTerm) {
                hit = start.includes(step.altTerm) || end.includes(step.altTerm);
            }
            
            return hit;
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
            if (step.name.includes("精确")) {
                conclusion = "目标楼层有资源覆盖";
            } else if (step.name.includes("楼栋")) {
                conclusion = "目标楼栋有资源覆盖 (需确认楼层)";
            } else {
                conclusion = "周边/同名区域有资源覆盖";
            }
        } else {
             conclusion = "系统中无此命名资源";
        }

        let termDisplay = step.term;
        if (step.altTerm) termDisplay += ` / ${step.altTerm}`;

        summaryRows.push([
            step.name,
            termDisplay,
            "中继段 始端/终端机房",
            count > 0 ? `找到 ${count} 条记录` : "未找到",
            onlineCount > 0 ? `${onlineCount} 条` : "-",
            conclusion
        ]);
    });

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    wsSummary['!cols'] = [{wch: 35}, {wch: 35}, {wch: 25}, {wch: 20}, {wch: 10}, {wch: 35}];
    XLSX.utils.book_append_sheet(wb, wsSummary, "勘查报告");

    // --- SHEET 2: Details ---
    const detailHeaders = ["对应步骤", "中继段名称", "业务状态", "始端机房", "终端机房"];
    const detailRows = [detailHeaders];

    steps.forEach(step => {
        if (step.matches.length > 0) {
            step.matches.forEach(m => {
                detailRows.push([
                    step.name,
                    m.name,
                    m.status,
                    m.start,
                    m.end
                ]);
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
    const filename = `勘查报告_安联大厦5楼_${Date.now()}.xlsx`;
    const outPath = `/root/.openclaw/workspace/uploads/${filename}`;
    XLSX.writeFile(wb, outPath);

    console.log(`Generated: ${outPath}`);
    console.log(`Filename: ${filename}`);
};

run();
