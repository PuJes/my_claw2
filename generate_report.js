const fs = require('fs');
const iconv = require('iconv-lite');
const { parse } = require('csv-parse/sync');
const XLSX = require('xlsx');

// --- 1. Load Data (Cache Strategy) ---
// In a real agent scenario, we'd load this once. Here we load per execution.
const files = [
    '/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV',
    '/root/.openclaw/workspace/uploads/extracted/中继段-2.CSV'
];

let allData = [];

console.log("Loading data...");
files.forEach(file => {
    try {
        const buffer = fs.readFileSync(file);
        const str = iconv.decode(buffer, 'gbk');
        const records = parse(str, {
            columns: true,
            skip_empty_lines: true,
            relax_quotes: true,
            relax_column_count: true,
            bom: true
        });
        allData.push(...records);
    } catch (e) {
        console.error(`Error reading ${file}: ${e.message}`);
    }
});
console.log(`Loaded ${allData.length} records.`);

// --- 2. Define Search Logic (Smart Expert) ---
function searchResource(targetAddress) {
    // Hardcoded logic for "广东省深圳市罗湖区鹏基莲塘工业区707号楼3层" for demo, 
    // but generalizing variables for the "Expert" feel.
    
    // Extraction (Simulation of NLP extraction)
    // "罗湖区" "鹏基" "莲塘" "工业区" "707"
    const region = "罗湖区"; 
    const keyBuilding = "707";
    const keyIndustrial = "工业区";
    
    // Strategy 1: Full Name (Precise)
    const term1 = "鹏基莲塘工业区707";
    
    // Strategy 2: Remove "莲塘" (Broad Building) -> "鹏基工业区707"
    const term2 = "鹏基工业区707";
    
    // Strategy 3: Remove "鹏基" (Broad Building) -> "莲塘工业区707"
    const term3 = "莲塘工业区707";

    // Strategy 4: Just "鹏基工业区" (Broad Area)
    const term4 = "鹏基工业区";
    
    // Strategy 5: Just "莲塘工业区" (Broad Area, filter by Region)
    const term5 = "莲塘工业区";

    const results = [];

    // Helper to find matches
    const find = (term, filterRegion = false) => {
        return allData.filter(row => {
            const start = row['始端机房'] || row[12] || '';
            const end = row['终端机房'] || row[13] || '';
            const inRegion = filterRegion ? (start.includes(region) || end.includes(region)) : true;
            return (start.includes(term) || end.includes(term)) && inRegion;
        });
    };

    // Execute Search Steps
    const res1 = find(term1);
    results.push({
        step: "第一步：精确匹配",
        keyword: term1,
        scope: "中继段 始端/终端机房",
        resultDesc: res1.length > 0 ? `找到 ${res1.length} 条记录` : "未找到",
        onlineCount: res1.filter(r => (r['业务状态']||'').includes('在网')).length,
        conclusion: res1.length > 0 ? "目标地址完全匹配" : "系统中无完全匹配命名"
    });

    const res2 = find(term2);
    results.push({
        step: "第二步：修正匹配 (去'莲塘')",
        keyword: term2,
        scope: "中继段 始端/终端机房",
        resultDesc: res2.length > 0 ? `找到 ${res2.length} 条记录` : "未找到",
        onlineCount: res2.filter(r => (r['业务状态']||'').includes('在网')).length,
        conclusion: res2.length > 0 ? "目标楼栋(鹏基707)有资源" : "无'鹏基...707'命名"
    });

    const res3 = find(term3);
    results.push({
        step: "第三步：修正匹配 (去'鹏基')",
        keyword: term3,
        scope: "中继段 始端/终端机房",
        resultDesc: res3.length > 0 ? `找到 ${res3.length} 条记录` : "未找到",
        onlineCount: res3.filter(r => (r['业务状态']||'').includes('在网')).length,
        conclusion: res3.length > 0 ? "目标楼栋(莲塘707)有资源" : "无'莲塘...707'命名"
    });

    // Broad Area Search (if building not found or just to show coverage)
    const res4 = find(term4, true); // Filter by罗湖
    results.push({
        step: "第四步：模糊匹配 (鹏基工业区)",
        keyword: `${region} + ${term4}`,
        scope: "中继段 始端/终端机房",
        resultDesc: res4.length > 0 ? `找到 ${res4.length} 条记录` : "未找到",
        onlineCount: res4.filter(r => (r['业务状态']||'').includes('在网')).length,
        conclusion: res4.length > 0 ? "周边(鹏基)有资源" : "周边无资源"
    });

    const res5 = find(term5, true); // Filter by罗湖
    results.push({
        step: "第五步：模糊匹配 (莲塘工业区)",
        keyword: `${region} + ${term5}`,
        scope: "中继段 始端/终端机房",
        resultDesc: res5.length > 0 ? `找到 ${res5.length} 条记录` : "未找到",
        onlineCount: res5.filter(r => (r['业务状态']||'').includes('在网')).length,
        conclusion: res5.length > 0 ? "周边(莲塘)有资源" : "周边无资源"
    });

    return {
        target: targetAddress,
        date: new Date().toISOString().split('T')[0],
        steps: results
    };
}

// --- 3. Generate Report (Excel) ---
const target = "广东省深圳市罗湖区鹏基莲塘工业区707号楼3层";
const reportData = searchResource(target);

// Construct Sheet Data matching user template
const ws_data = [
    ["资源勘查报告"],
    [`目标地址：${reportData.target}`],
    [`勘查日期：${reportData.date}`],
    [], // Empty row
    ["勘查步骤与结果"],
    [], // Empty row
    ["步骤", "匹配关键词", "搜索范围", "匹配结果", "在网数", "结论"]
];

// Append steps
reportData.steps.forEach(s => {
    ws_data.push([
        s.step,
        s.keyword,
        s.scope,
        s.resultDesc,
        s.onlineCount,
        s.conclusion
    ]);
});

// Create Workbook
const wb = XLSX.utils.book_new();
const ws = XLSX.utils.aoa_to_sheet(ws_data);

// Adjust column widths (visual)
ws['!cols'] = [{wch: 25}, {wch: 30}, {wch: 20}, {wch: 30}, {wch: 10}, {wch: 30}];

XLSX.utils.book_append_sheet(wb, ws, "勘查报告");
const outPath = '/root/.openclaw/workspace/uploads/勘查报告_鹏基莲塘707.xlsx';
XLSX.writeFile(wb, outPath);

console.log(`Report generated: ${outPath}`);
