const fs = require('fs');
const iconv = require('iconv-lite');
const { parse } = require('csv-parse/sync');
const XLSX = require('xlsx');

// Data structures
let allRecords = [];

// Load data function (Stream-based due to stack overflow)
function loadData() {
    return new Promise((resolve) => {
        const files = [
            '/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV',
            '/root/.openclaw/workspace/uploads/extracted/中继段-2.CSV'
        ];
        let loaded = 0;

        files.forEach(file => {
            try {
                const buf = fs.readFileSync(file);
                const str = iconv.decode(buf, 'gbk');
                // Use relaxed options
                const records = parse(str, {
                    columns: true,
                    skip_empty_lines: true,
                    relax_quotes: true,
                    relax_column_count: true,
                    bom: true
                });
                allRecords.push(...records);
                loaded += records.length;
            } catch (e) {
                console.error(`Error loading ${file}: ${e.message}`);
            }
        });
        resolve(loaded);
    });
}

// ------------------------------------------------------------------
// Main Logic
// ------------------------------------------------------------------
(async () => {
    console.log("Loading data...");
    await loadData();
    console.log(`Total records: ${allRecords.length}`);

    // Target
    const targetAddress = "广东省深圳市罗湖区鹏基莲塘工业区707号楼3层";
    const reportDate = new Date().toISOString().split('T')[0];

    // Search Terms (Based on user request + smart variations)
    const searches = [
        {
            name: "第一步：精确匹配",
            term: "鹏基莲塘工业区707",
            regionFilter: false
        },
        {
            name: "第二步：修正匹配 (去'莲塘')",
            term: "鹏基工业区707",
            regionFilter: false
        },
        {
            name: "第三步：修正匹配 (去'鹏基')",
            term: "莲塘工业区707",
            regionFilter: false
        },
        {
            name: "第四步：模糊匹配 (鹏基工业区)",
            term: "鹏基工业区",
            regionFilter: "罗湖区" // Filter broad searches by region
        },
        {
            name: "第五步：模糊匹配 (莲塘工业区)",
            term: "莲塘工业区",
            regionFilter: "罗湖区"
        }
    ];

    const reportRows = [
        ["资源勘查报告"],
        [`目标地址：${targetAddress}`],
        [`勘查日期：${reportDate}`],
        [],
        ["勘查步骤与结果"],
        [],
        ["步骤", "匹配关键词", "搜索范围", "匹配结果", "在网数", "结论"]
    ];

    searches.forEach(search => {
        const results = allRecords.filter(r => {
            const start = r['始端机房'] || r[12] || '';
            const end = r['终端机房'] || r[13] || '';
            const status = r['业务状态'] || r[7] || '';
            
            // Check keyword match
            const keywordMatch = start.includes(search.term) || end.includes(search.term);
            
            // Check region match (if required)
            let regionMatch = true;
            if (search.regionFilter) {
                regionMatch = start.includes(search.regionFilter) || end.includes(search.regionFilter);
            }

            return keywordMatch && regionMatch;
        });

        const count = results.length;
        const onlineCount = results.filter(r => (r['业务状态']||'').includes('在网')).length;
        
        let conclusion = "";
        if (count > 0) {
            conclusion = search.name.includes("精确") ? "目标地址完全匹配" : "周边有相关资源";
        } else {
            conclusion = "系统中无此命名资源";
        }

        reportRows.push([
            search.name,
            search.term + (search.regionFilter ? ` (+${search.regionFilter})` : ""),
            "中继段 始端/终端机房",
            count > 0 ? `找到 ${count} 条记录` : "未找到",
            onlineCount > 0 ? `${onlineCount} 条` : "-",
            conclusion
        ]);
    });

    // Create Excel
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(reportRows);

    // Style (Simple widths)
    ws['!cols'] = [
        {wch: 30}, // Step
        {wch: 35}, // Keyword
        {wch: 25}, // Scope
        {wch: 20}, // Result
        {wch: 10}, // Online
        {wch: 30}  // Conclusion
    ];

    XLSX.utils.book_append_sheet(wb, ws, "勘查报告");
    const filename = `勘查报告_鹏基莲塘707_${Date.now()}.xlsx`;
    const outPath = `/root/.openclaw/workspace/uploads/${filename}`;
    
    XLSX.writeFile(wb, outPath);
    console.log(`Generated: ${outPath}`);
    console.log(`Filename: ${filename}`);

})();
