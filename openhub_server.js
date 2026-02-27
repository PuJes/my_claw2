const http = require('http');
const https = require('https');
const url = require('url');
const querystring = require('querystring');

const PORT = 3131;
const API_KEY = process.env.GEMINI_API_KEY || 'AIzaSyDs1-xXRim6prplw30fCqaxP0zCK-sXdWQ';

// --- Helper: Call Gemini ---
async function callGemini(systemPrompt, userQuery) {
    return new Promise((resolve) => {
        const data = JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: systemPrompt + "\n\nQuestion: " + userQuery }] }]
        });
        const req = https.request({
            hostname: 'generativelanguage.googleapis.com',
            path: `/v1beta/models/gemini-2.0-flash:generateContent?key=${API_KEY}`,
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, (res) => {
            let body = '';
            res.on('data', c => body += c);
            res.on('end', () => {
                try {
                    const json = JSON.parse(body);
                    resolve(json.candidates?.[0]?.content?.parts?.[0]?.text || json.error?.message || "No response");
                } catch (e) { resolve("Error parsing response"); }
            });
        });
        req.on('error', e => resolve("Request Error: " + e.message));
        req.write(data);
        req.end();
    });
}

// --- Server ---
const server = http.createServer(async (req, res) => {
    const parsedUrl = url.parse(req.url, true);

    // API Endpoint
    if (parsedUrl.pathname === '/api/ask' && req.method === 'POST') {
        let body = '';
        req.on('data', c => body += c);
        req.on('end', async () => {
            const { question } = JSON.parse(body);
            
            // Define Personas
            const personas = [
                { name: '🎓 学术派', prompt: '你是一位严谨的学者。用学术、客观的语言回答，引用理论，逻辑严密。' },
                { name: '⚡ 极简派', prompt: '你是一位极简主义者。用最简短的话（50字以内）直击要害。' },
                { name: '😈 杠精派', prompt: '你是一位批判性思维者（俗称杠精）。不要顺着用户说，要指出问题背后的矛盾、风险或反直觉的一面。' }
            ];

            // 1. Parallel Calls
            const answers = await Promise.all(personas.map(p => 
                callGemini(p.prompt, question).then(ans => ({ name: p.name, text: ans }))
            ));

            // 2. Synthesis
            const synthesisPrompt = `请作为“共识引擎”，分析以下三个回答的异同：\n\n${answers.map(a => `[${a.name}]: ${a.text}`).join('\n')}\n\n输出格式：\n### ✅ 共识点\n...\n### ⚡ 分歧点\n...\n### 💡 综合结论\n...`;
            const summary = await callGemini('你是一个中立的裁判。', synthesisPrompt);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ answers, summary }));
        });
        return;
    }

    // Frontend UI
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>OpenHub - AI 共识引擎</title>
<style>
    :root { --primary: #0052cc; --bg: #f4f7fa; }
    body { font-family: -apple-system, sans-serif; background: var(--bg); color: #333; max-width: 1000px; margin: 0 auto; padding: 20px; }
    h1 { text-align: center; color: var(--primary); margin-bottom: 30px; }
    .search-box { display: flex; gap: 10px; margin-bottom: 30px; }
    input { flex: 1; padding: 15px; border: 1px solid #ddd; border-radius: 8px; font-size: 16px; outline: none; }
    button { padding: 15px 30px; background: var(--primary); color: white; border: none; border-radius: 8px; font-size: 16px; cursor: pointer; transition: 0.2s; }
    button:hover { background: #003d99; }
    button:disabled { background: #ccc; }
    
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px; margin-bottom: 30px; }
    .card { background: white; padding: 20px; border-radius: 12px; box-shadow: 0 2px 10px rgba(0,0,0,0.05); }
    .card h3 { margin-top: 0; color: #555; border-bottom: 2px solid #eee; padding-bottom: 10px; }
    .card-content { line-height: 1.6; font-size: 14px; white-space: pre-wrap; }
    
    .summary-box { background: #eef3ff; padding: 25px; border-radius: 12px; border: 1px solid #dce6f9; }
    .summary-box h2 { margin-top: 0; color: var(--primary); }
    
    .loader { display: none; text-align: center; margin: 20px 0; color: #666; }
</style>
</head>
<body>
    <h1>🧠 OpenHub 共识引擎 <span style="font-size:0.5em; color:#999;">v0.1</span></h1>
    
    <div class="search-box">
        <input type="text" id="q" placeholder="输入一个问题（例如：人工智能会取代程序员吗？）" onkeydown="if(event.key==='Enter') ask()">
        <button onclick="ask()" id="btn">🔍 聚合搜索</button>
    </div>

    <div class="loader" id="loader">🚀 正在召唤 3 位 AI 专家进行辩论...</div>

    <div id="results" style="display:none;">
        <div class="summary-box">
            <h2>📊 最终共识报告</h2>
            <div id="summary-content" style="white-space: pre-wrap;"></div>
        </div>
        <br>
        <div class="grid" id="answers-grid"></div>
    </div>

    <script>
        async function ask() {
            const q = document.getElementById('q').value.trim();
            if (!q) return;
            
            document.getElementById('btn').disabled = true;
            document.getElementById('loader').style.display = 'block';
            document.getElementById('results').style.display = 'none';
            document.getElementById('answers-grid').innerHTML = '';

            try {
                const res = await fetch('/api/ask', {
                    method: 'POST',
                    body: JSON.stringify({ question: q })
                });
                const data = await res.json();

                // Render Answers
                data.answers.forEach(a => {
                    const div = document.createElement('div');
                    div.className = 'card';
                    div.innerHTML = \`<h3>\${a.name}</h3><div class="card-content">\${a.text}</div>\`;
                    document.getElementById('answers-grid').appendChild(div);
                });

                // Render Summary
                document.getElementById('summary-content').textContent = data.summary;
                document.getElementById('results').style.display = 'block';
                
            } catch (e) {
                alert('出错了: ' + e.message);
            } finally {
                document.getElementById('btn').disabled = false;
                document.getElementById('loader').style.display = 'none';
            }
        }
    </script>
</body>
</html>
    `);
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`OpenHub running on port ${PORT}`);
});
