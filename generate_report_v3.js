const fs = require('fs');
const iconv = require('iconv-lite');
const { parse } = require('csv-parse/sync');
const XLSX = require('xlsx');

// ------------------------------------------------------------------
// Stream-based loader to avoid stack overflow
// ------------------------------------------------------------------

// Main Logic
// ------------------------------------------------------------------
const run = async () => {
    // Target
    const targetAddress = "广东省深圳市罗湖区鹏基莲塘工业区707号楼3层";
    const reportDate = new Date().toISOString().split('T')[0];
    
    // Search Config
    const searches = [
        {
            stepName: "第一步：精确匹配",
            term: "鹏基莲塘工业区707",
            matches: [],
            online: 0,
            conclusion: "未找到 (系统中命名与原始地址可能不一致)"
        },
        {
            stepName: "第二步：修正匹配 (去'莲塘')",
            term: "鹏基工业区707",
            matches: [],
            online: 0,
            conclusion: "未找到 (系统中无鹏基...707)"
        },
        {
            stepName: "第三步：修正匹配 (去'鹏基')",
            term: "莲塘工业区707",
            matches: [],
            online: 0,
            conclusion: "未找到 (系统中无莲塘...707)"
        },
        {
            stepName: "第四步：模糊匹配 (鹏基工业区)",
            term: "鹏基工业区",
            regionFilter: "罗湖区",
            matches: [],
            online: 0,
            conclusion: "未找到 (周边无鹏基相关资源)"
        },
        {
            stepName: "第五步：模糊匹配 (莲塘工业区)",
            term: "莲塘工业区",
            regionFilter: "罗湖区",
            matches: [],
            online: 0,
            conclusion: "未找到 (周边无莲塘相关资源)"
        }
    ];

    // Read Files & Process (Line by Line or Stream)
    // Using a simpler approach: Read full file -> Split Lines -> Process
    // (Avoiding csv-parse full object array allocation if memory is issue, 
    // but here stack overflow was likely recursion in parse lib on huge file)
    
    const files = [
        '/root/.openclaw/workspace/uploads/extracted/中继段-1.CSV',
        '/root/.openclaw/workspace/uploads/extracted/中继段-2.CSV'
    ];

    console.log("Processing files...");

    files.forEach(file => {
        try {
            const buf = fs.readFileSync(file);
            const str = iconv.decode(buf, 'gbk');
            
            // Manual Line Processing (Robust & Memory Efficient)
            const lines = str.split('\n');
            // Header Check
            const header = lines[0].split(',');
            const idxStart = header.indexOf('始端机房');
            const idxEnd = header.indexOf('终端机房');
            const idxStatus = header.indexOf('业务状态');

            if (idxStart === -1) return;

            // Loop Lines
            for(let i=1; i<lines.length; i++) {
                const line = lines[i];
                if (!line) continue;
                
                // Simple split (assuming no commas in cell value for speed, or basic regex)
                // For exact matches, simple includes on line works too, but let's be structured
                const cols = line.split(','); 
                const start = cols[idxStart] || '';
                const end = cols[idxEnd] || '';
                const status = cols[idxStatus] || '';

                // Check against all search criteria
                searches.forEach(s => {
                    const matchTerm = (start.includes(s.term) || end.includes(s.term));
                    let matchRegion = true;
                    if (s.regionFilter) {
                        matchRegion = (start.includes(s.regionFilter) || end.includes(s.regionFilter));
                    }

                    if (matchTerm && matchRegion) {
                        s.matches.push(line);
                        if (status.includes('在网')) s.online++;
                    }
                });
            }
        } catch (e) {
            console.error(`Error processing ${file}: ${e.message}`);
        }
    });

    // Update Conclusions
    searches.forEach(s => {
        if (s.matches.length > 0) {
            if (s.stepName.includes("精确") || s.stepName.includes("修正")) {
                s.conclusion = "目标地址/楼栋有资源覆盖";
            } else {
                s.conclusion = "周边区域有资源覆盖";
            }
        }
    });

    // Generate Excel Report
    const reportRows = [
        ["资源勘查报告"],
        [`目标地址：${targetAddress}`],
        [`勘查日期：${reportDate}`],
        [],
        ["勘查步骤与结果"],
        [],
        ["步骤", "匹配关键词", "搜索范围", "匹配结果", "在网数", "结论"]
    ];

    searches.forEach(s => {
        reportRows.push([
            s.stepName,
            s.term + (s.regionFilter ? ` (+${s.regionFilter})` : ""),
            "中继段 始端/终端机房",
            s.matches.length > 0 ? `找到 ${s.matches.length} 条记录` : "未找到",
            s.online > 0 ? `${s.online} 条` : "-",
            s.conclusion
        ]);
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(reportRows);

    // Column Widths
    ws['!cols'] = [
        {wch: 35}, // Step
        {wch: 35}, // Keyword
        {wch: 25}, // Scope
        {wch: 20}, // Result
        {wch: 10}, // Online
        {wch: 35}  // Conclusion
    ];

    XLSX.utils.book_append_sheet(wb, ws, "勘查报告");
    const filename = `勘查报告_鹏基莲塘707_${Date.now()}.xlsx`;
    const outPath = `/root/.openclaw/workspace/uploads/${filename}`;
    
    XLSX.writeFile(wb, outPath);
    console.log(`Generated: ${outPath}`);
    console.log(`Filename: ${filename}`);
};

run();
