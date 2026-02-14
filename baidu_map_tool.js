const https = require('https');

async function searchBaiduMap(keyword) {
    if (!keyword || keyword.trim() === '') return [];

    console.log(`[MAP_SEARCH] 正在查询百度地图 API: ${keyword}...`);
    
    // Construct request URL
    const url = `https://map.baidu.com/?newmap=1&reqflag=pcmap&biz=1&from=webmap&da_par=direct&pcevaname=pc4.1&qt=s&da_src=searchBox.button&wd=${encodeURIComponent(keyword)}&src=0&wd2=&sug=0&l=12&from=webmap&biz_forward={"scaler":2,"styles":"pl"}&sug_forward=&auth=W%40G6aD6w3c45731b%3D5H2A6%3Dd2X35GuxHRETVRTYxGxBviZZjuhOOzE%40%40B1GgvPUDZYOYIZuVt1cv3uVtGccZcuVtPWv3GuxtVwi04960vyT8F9yuVt7GPDGTvy%3D%3D8x75%3D%3D&seckey=W%40G6aD6w3c45731b%3D5H2A6%3Dd2X35GuxHRETVRTYxGxBviZZjuhOOzE%40%40B1GgvPUDZYOYIZuVt1cv3uVtGccZcuVtPWv3GuxtVwi04960vyT8F9yuVt7GPDGTvy%3D%3D8x75%3D%3D&device_ratio=2&tn=B_NORMAL_MAP&nn=0&u_loc=12959247,4835848&ie=utf-8&t=${Date.now()}`;

    return new Promise((resolve) => {
        const req = https.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
                'Referer': 'https://map.baidu.com/',
                'Cookie': 'BAIDUID=F8892425E3BF3A5D44648CA6D799B1E3:FG=1;' 
            }
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    const results = [];
                    
                    if (json.content && json.content.length > 0) {
                        // Take top 3 relevant results
                        json.content.slice(0, 3).forEach(item => {
                            if (item.name && item.addr) {
                                results.push({
                                    name: item.name,
                                    address: item.addr,
                                    area: item.area_name || ''
                                });
                            }
                        });
                    }
                    resolve(results);
                } catch (e) {
                    console.error("[MAP_SEARCH] JSON Parse Error:", e.message);
                    resolve([]);
                }
            });
        });

        req.on('error', (e) => {
            console.error("[MAP_SEARCH] Request Error:", e.message);
            resolve([]);
        });
        
        req.end();
    });
}

// Export for use in other scripts
module.exports = { searchBaiduMap };

// Self-test if run directly
if (require.main === module) {
    const term = process.argv[2] || "深圳清风大厦";
    searchBaiduMap(term).then(res => {
        console.log("--- Results ---");
        console.log(JSON.stringify(res, null, 2));
    });
}
