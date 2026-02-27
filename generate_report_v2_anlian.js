const fs = require('fs');
const iconv = require('iconv-lite');
const XLSX = require('xlsx');

// ------------------------------------------------------------------
// Helper: Load Data (Stream-based)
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
            // Try to find facility/location column if available, else use Start Room as proxy
            // Assuming '始端设施' might exist based on previous headers seen
            const idxFac = header.indexOf('始端设施');
            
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
                    location: (idxFac > -1 ? cols[idxFac] : cols[idxStart]) || '',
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
// Main Logic: v2.0 Standard
// ------------------------------------------------------------------
const run = async () => {
    const allRecords = loadData();
    console.log(`Total records loaded: ${allRecords.length}`);

    // Target Info
    const targetAddress = "广东省深圳市福田区安联大厦5楼";
    const reportDate = new Date().toISOString().split('T')[0];
    
    // Search Steps Configuration (Standard v2.0)
    const steps = [
        {
            id: "step1",
            name: "1. 精确匹配",
            term: "安联大厦5楼", 
            altTerm: "安联大厦5层",
            scope: "精确楼层",
            matches: []
        },
        {
            id: "step2",
            name: "2. 楼栋匹配",
            term: "安联大厦",
            scope: "整栋建筑",
            matches: []
        },
        // For Anlian, "Correction" steps might not apply as much as "Pengji Liantang",
        // but let's keep the standard structure or adapt slightly.
        // Let's use "Anlian" as broad match.
        {
            id: "step3",
            name: "3. 修正匹配 A",
            term: "福田区安联", // Region + Name
            scope: "行政区+关键词",
            matches: []
        },
        {
            id: "step4",
            name: "4. 修正匹配 B",
            term: "安联", 
            scope: "宽泛关键词",
            matches: []
        },
        {
            id: "step5",
            name: "5. 模糊区域匹配",
            term: "福田中心区", // Guessing area for Anlian Tower
            scope: "所属片区",
            matches: []
        }
    ];

    // Execution
    const uniqueMatches = new Set(); // To avoid duplicates across steps if needed, but report usually shows all hits per step

    steps.forEach(step => {
        step.matches = allRecords.filter(r => {
            const start = r.start;
            const end = r.end;
            
            let hit = false;
            // Primary Term
            if (start.includes(step.term) || end.includes(step.term)) hit = true;
            // Alt Term
            if (!hit && step.altTerm && (start.includes(step.altTerm) || end.includes(step.altTerm))) hit = true;
            
            return hit;
        });
    });

    // Create Workbook
    const wb = XLSX.utils.book_new();

    // --- SHEET 1: 资源勘查概览 (Summary) ---
    const summaryRows = [
        ["资源勘查概览"],
        [`目标地址：${targetAddress}`],
        [`勘查日期：${reportDate}`],
        [],
        ["步骤", "匹配关键词", "搜索范围", "匹配记录数", "资源状态 (在网/总数)", "覆盖等级", "结论与建议"]
    ];

    let finalRating = "❌";
    
    steps.forEach(step => {
        const count = step.matches.length;
        const onlineCount = step.matches.filter(m => m.status.includes('在网')).length;
        
        let rating = "❌";
        let conclusion = "未找到";
        
        if (count > 0) {
            if (step.id === "step1") {
                rating = "⭐⭐⭐";
                conclusion = "精确覆盖：目标楼层具备直接接入条件。";
                finalRating = "⭐⭐⭐";
            } else if (step.id === "step2") {
                rating = "⭐⭐";
                conclusion = "楼栋覆盖：光缆已进楼，需核实楼内垂直布线。";
                if (finalRating !== "⭐⭐⭐") finalRating = "⭐⭐";
            } else {
                rating = "⭐";
                conclusion = "周边覆盖：附近有相关资源，可能需要引接。";
                if (finalRating === "❌") finalRating = "⭐";
            }
        }

        let termDisplay = step.term;
        if (step.altTerm) termDisplay += ` / ${step.altTerm}`;

        summaryRows.push([
            step.name,
            termDisplay,
            step.scope,
            count,
            `${onlineCount} / ${count}`,
            rating,
            conclusion
        ]);
    });

    // Recommendation Row
    // Find best resource from highest rated step
    let bestResource = null;
    for (const step of steps) {
        const onlines = step.matches.filter(m => m.status.includes('在网'));
        if (onlines.length > 0) {
            bestResource = onlines[0];
            break; // Priority to higher steps
        }
    }
    
    if (bestResource) {
        summaryRows.push([]);
        summaryRows.push(["专家建议接入点", bestResource.name, "", "", `状态: ${bestResource.status}`, "", "推荐首选"]);
    } else {
        summaryRows.push([]);
        summaryRows.push(["专家建议接入点", "无在网资源，需工程建设", "", "", "", "", ""]);
    }

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    wsSummary['!cols'] = [{wch: 25}, {wch: 30}, {wch: 20}, {wch: 15}, {wch: 20}, {wch: 10}, {wch: 40}];
    XLSX.utils.book_append_sheet(wb, wsSummary, "资源勘查概览");

    // --- SHEET 2: 资源明细清单 (Detail) ---
    const detailHeaders = ["序号", "对应步骤", "资源名称", "设施/安装位置", "业务状态", "始端机房", "终端机房"];
    const detailRows = [detailHeaders];

    let idx = 1;
    steps.forEach(step => {
        if (step.matches.length > 0) {
            step.matches.forEach(m => {
                detailRows.push([
                    idx++,
                    step.name,
                    m.name,
                    m.location, // New field
                    m.status,
                    m.start,
                    m.end
                ]);
            });
        }
    });

    if (detailRows.length > 1) {
        const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
        wsDetail['!cols'] = [{wch: 5}, {wch: 20}, {wch: 50}, {wch: 30}, {wch: 10}, {wch: 40}, {wch: 40}];
        XLSX.utils.book_append_sheet(wb, wsDetail, "资源明细清单");
    } else {
        const wsDetail = XLSX.utils.aoa_to_sheet([["无匹配记录"]]);
        XLSX.utils.book_append_sheet(wb, wsDetail, "资源明细清单");
    }

    // Write File
    const filename = `勘查报告_安联大厦5楼_v2_${Date.now()}.xlsx`;
    const outPath = `/root/.openclaw/workspace/uploads/${filename}`;
    XLSX.writeFile(wb, outPath);

    console.log(`Generated: ${outPath}`);
};

run();
