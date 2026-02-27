const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');
const { parse } = require('csv-parse/sync');
const XLSX = require('xlsx');

// ------------------------------------------------------------------
// CONFIG & CONSTANTS
// ------------------------------------------------------------------
const UPLOAD_DIR = '/root/.openclaw/workspace/uploads';
const EXTRACTED_DIR = path.join(UPLOAD_DIR, 'extracted');
const DATA_FILES = [
    path.join(EXTRACTED_DIR, '中继段-1.CSV'),
    path.join(EXTRACTED_DIR, '中继段-2.CSV')
];

// ------------------------------------------------------------------
// Helper: Load Data (Once per call)
// ------------------------------------------------------------------
const loadData = () => {
    const allRecords = [];
    console.log("Loading data from:", EXTRACTED_DIR);
    
    DATA_FILES.forEach(file => {
        try {
            if (!fs.existsSync(file)) {
                console.warn(`Warning: Data file not found: ${file}`);
                return;
            }
            const buf = fs.readFileSync(file);
            const str = iconv.decode(buf, 'gbk'); // Assuming GBK encoding
            const lines = str.split('\n');
            if (lines.length < 1) return;

            const header = lines[0].split(',').map(h => h.trim());
            
            // Map headers to indices
            const idxStart = header.indexOf('始端机房');
            const idxEnd = header.indexOf('终端机房');
            const idxStatus = header.indexOf('业务状态');
            const idxName = header.indexOf('名称');
            
            if (idxStart === -1 || idxEnd === -1) {
                console.warn(`Warning: Missing critical headers in ${file}`);
                return;
            }

            for(let i=1; i<lines.length; i++) {
                const line = lines[i];
                if (!line) continue;
                const cols = line.split(','); // Simple split, might need CSV parse for quoted fields if complex
                
                allRecords.push({
                    name: cols[idxName] || '',
                    start: cols[idxStart] || '',
                    end: cols[idxEnd] || '',
                    status: cols[idxStatus] || '',
                    // raw: cols // Omit raw to save memory if not needed
                });
            }
        } catch (e) {
            console.error(`Error loading ${file}: ${e.message}`);
        }
    });
    return allRecords;
};

// ------------------------------------------------------------------
// Core Logic: Query & Generate Report
// ------------------------------------------------------------------
const runQuery = (targetAddress) => {
    const allRecords = loadData();
    console.log(`Total records loaded: ${allRecords.length}`);

    if (allRecords.length === 0) {
        console.error("Error: No data loaded. Please check data files in uploads/extracted/.");
        return;
    }

    const reportDate = new Date().toISOString().split('T')[0];
    const timestamp = Date.now();

    // ------------------------------------------------------------------
    // SMART SEARCH STRATEGY GENERATION
    // ------------------------------------------------------------------
    // Dynamically build search steps based on the input address
    const steps = [];

    // 1. Precise Match (Whole String)
    steps.push({
        id: "step_precise",
        name: `第一步：精确匹配 (${targetAddress})`,
        term: targetAddress,
        regionFilter: null,
        matches: []
    });

    // 2. Common Alias / Key Extraction (Simple Heuristics)
    // If address contains "大厦", try removing it or splitting
    // If address contains "路", try just road name
    // If address contains "IDC", "机房", "中心", try combinations
    
    let keyTerms = [];
    
    // Heuristic: Remove common suffixes to find core name
    const suffixes = ["大厦", "中心", "广场", "花园", "工业区", "机房", "IDC"];
    let coreName = targetAddress;
    suffixes.forEach(s => {
        if (coreName.includes(s)) coreName = coreName.replace(s, "");
    });
    
    if (coreName.length > 1 && coreName !== targetAddress) {
         steps.push({
            id: "step_core_fuzzy",
            name: `第二步：核心词模糊匹配 (${coreName})`,
            term: coreName,
            regionFilter: null,
            matches: []
        });
    }

    // Heuristic: If specific keywords known (e.g. IDC context)
    if (targetAddress.toUpperCase().includes("IDC") || targetAddress.includes("数据") || targetAddress.includes("机房")) {
        // Add specific IDC/Machine Room checks if not already covered
        if (!targetAddress.includes("互盟")) {
             steps.push({
                id: "step_assoc_humeng",
                name: "关联核查：互盟 (IDC常见)",
                term: "互盟",
                regionFilter: null,
                matches: []
            });
        }
         if (!targetAddress.includes("五联")) {
             steps.push({
                id: "step_assoc_wulian",
                name: "关联核查：五联 (IDC常见)",
                term: "五联",
                regionFilter: null,
                matches: []
            });
        }
    }

    // Heuristic: Broad Search (Road Name / Area)
    // Very simple extraction: if input has "路", take the part before "路" + "路"
    const roadMatch = targetAddress.match(/(.+?路)/);
    if (roadMatch && roadMatch[1] !== targetAddress) {
         steps.push({
            id: "step_road_fuzzy",
            name: `周边匹配：路段搜索 (${roadMatch[1]})`,
            term: roadMatch[1],
            regionFilter: null,
            matches: []
        });
    }

    // ------------------------------------------------------------------
    // EXECUTE SEARCH
    // ------------------------------------------------------------------
    steps.forEach(step => {
        step.matches = allRecords.filter(r => {
            if (!step.term) return false;
            const term = step.term;
            // Case insensitive search
            const startHit = r.start && r.start.includes(term);
            const endHit = r.end && r.end.includes(term);
            
            let hitRegion = true;
            if (step.regionFilter) {
                const region = step.regionFilter;
                hitRegion = (r.start && r.start.includes(region)) || (r.end && r.end.includes(region));
            }
            
            return (startHit || endHit) && hitRegion;
        });
    });

    // ------------------------------------------------------------------
    // REPORT GENERATION
    // ------------------------------------------------------------------
    const wb = XLSX.utils.book_new();

    // --- SHEET 1: Summary ---
    const summaryRows = [
        ["资源勘查报告"],
        [`目标地址：${targetAddress}`],
        [`勘查日期：${reportDate}`],
        [],
        ["勘查步骤与结果"],
        [],
        ["步骤", "匹配关键词", "搜索范围", "匹配结果", "在网数", "结论"]
    ];

    let overallFound = false;
    let bestMatchStep = null;

    steps.forEach(step => {
        const count = step.matches.length;
        const onlineCount = step.matches.filter(m => m.status && m.status.includes('在网')).length;
        
        let conclusion = "未找到";
        if (count > 0) {
            overallFound = true;
            if (!bestMatchStep) bestMatchStep = step.name; // First valid hit is usually most precise
            
            if (step.name.includes("精确")) conclusion = "✅ 目标地址直接覆盖";
            else if (step.name.includes("核心词")) conclusion = "⚠️ 疑似覆盖 (需核实楼宇名)";
            else if (step.name.includes("关联")) conclusion = "🔄 关联资源覆盖 (IDC/园区)";
            else conclusion = "⭕ 周边/路段有资源";
        }

        summaryRows.push([
            step.name,
            step.term + (step.regionFilter ? ` + ${step.regionFilter}` : ""),
            "中继段 (始端/终端)",
            count > 0 ? `找到 ${count} 条` : "未找到",
            onlineCount > 0 ? `${onlineCount} 条` : "-",
            conclusion
        ]);
    });

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    wsSummary['!cols'] = [{wch: 30}, {wch: 30}, {wch: 20}, {wch: 15}, {wch: 10}, {wch: 30}];
    XLSX.utils.book_append_sheet(wb, wsSummary, "勘查报告");

    // --- SHEET 2: Details ---
    const detailHeaders = ["对应步骤", "中继段名称", "业务状态", "始端机房", "终端机房"];
    const detailRows = [detailHeaders];
    const seenRecords = new Set();

    steps.forEach(step => {
        if (step.matches.length > 0) {
            step.matches.forEach(m => {
                const uniqueKey = (m.name||"") + (m.start||"") + (m.end||"");
                if (!seenRecords.has(uniqueKey)) {
                    seenRecords.add(uniqueKey);
                    detailRows.push([
                        step.name,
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
    // Sanitize filename
    const safeAddress = targetAddress.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "_");
    const filename = `勘查报告_${safeAddress}_${timestamp}.xlsx`;
    const outPath = path.join(UPLOAD_DIR, filename);
    
    XLSX.writeFile(wb, outPath);

    // ------------------------------------------------------------------
    // FINAL OUTPUT (JSON for Tool to parse)
    // ------------------------------------------------------------------
    const result = {
        status: overallFound ? "FOUND" : "NOT_FOUND",
        target: targetAddress,
        reportPath: outPath,
        filename: filename,
        summary: overallFound ? `Found resources via ${bestMatchStep}. See report.` : "No direct matches found.",
        details: detailRows.length - 1 // Count of rows
    };

    console.log(JSON.stringify(result));
};

// CLI Entry
const args = process.argv.slice(2);
if (args.length < 1) {
    console.error("Usage: node resource_query.js <Address>");
    process.exit(1);
}

const inputAddress = args.join(" "); // Allow spaces in address
runQuery(inputAddress);
