const https = require('https');
const http = require('http');

async function searchBaiduMap(keyword) {
    const url = `https://map.baidu.com/?newmap=1&reqflag=pcmap&biz=1&from=webmap&da_par=direct&pcevaname=pc4.1&qt=s&da_src=searchBox.button&wd=${encodeURIComponent(keyword)}&src=0&wd2=&sug=0&l=12&from=webmap&biz_forward={"scaler":2,"styles":"pl"}&sug_forward=&auth=W%40G6aD6w3c45731b%3D5H2A6%3Dd2X35GuxHRETVRTYxGxBviZZjuhOOzE%40%40B1GgvPUDZYOYIZuVt1cv3uVtGccZcuVtPWv3GuxtVwi04960vyT8F9yuVt7GPDGTvy%3D%3D8x75%3D%3D&seckey=W%40G6aD6w3c45731b%3D5H2A6%3Dd2X35GuxHRETVRTYxGxBviZZjuhOOzE%40%40B1GgvPUDZYOYIZuVt1cv3uVtGccZcuVtPWv3GuxtVwi04960vyT8F9yuVt7GPDGTvy%3D%3D8x75%3D%3D&device_ratio=2&tn=B_NORMAL_MAP&nn=0&u_loc=12959247,4835848&ie=utf-8&t=${Date.now()}`;
    
    console.log(`Trying Baidu Map API for: ${keyword}...`);

    return new Promise((resolve) => {
        https.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
                'Referer': 'https://map.baidu.com/',
                'Cookie': 'BAIDUID=F8892425E3BF3A5D44648CA6D799B1E3:FG=1;' // Fake/Sample Cookie
            }
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    if (json.content && json.content.length > 0) {
                        console.log("--- Baidu Map Results ---");
                        const item = json.content[0]; // Take top result
                        console.log(`Name: ${item.name}`);
                        console.log(`Addr: ${item.addr}`);
                        if (item.area_name) console.log(`Area: ${item.area_name}`);
                        if (item.tag) console.log(`Tag: ${item.tag}`);
                        resolve(true);
                    } else if (json.result && json.result.type === 11 && json.content && json.content.length === 0) {
                        // Sometimes city suggestion returned
                         console.log("City found but no specific POI.");
                         resolve(false);
                    } else {
                        console.log("No specific POI found (raw response parsed).");
                        resolve(false);
                    }
                } catch (e) {
                    console.error("JSON Parse Error:", e.message);
                    resolve(false);
                }
            });
        }).on('error', (e) => {
            console.error("Request Error:", e.message);
            resolve(false);
        });
    });
}

searchBaiduMap("深圳清风大厦");
