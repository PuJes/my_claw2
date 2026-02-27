const http = require('http');
const https = require('https');
const url = require('url');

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
                    resolve(json.candidates?.[0]?.content?.parts?.[0]?.text || "No response");
                } catch (e) { resolve("Error"); }
            });
        });
        req.on('error', e => resolve("Error"));
        req.write(data);
        req.end();
    });
}

// --- Helper: Call Ollama ---
async function callOllama(model, userQuery) {
    return new Promise((resolve) => {
        const data = JSON.stringify({
            model: model,
            prompt: userQuery,
            stream: false
        });
        const req = http.request({
            hostname: '127.0.0.1',
            port: 11434,
            path: '/api/generate',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, (res) => {
            let body = '';
            res.on('data', c => body += c);
            res.on('end', () => {
                try {
                    const json = JSON.parse(body);
                    resolve(json.response || "No response");
                } catch (e) { resolve("Ollama Error: " + e.message); }
            });
        });
        req.on('error', e => resolve("Ollama Offline"));
        req.write(data);
        req.end();
    });
}

// --- Server ---
const server = http.createServer(async (req, res) => {
    const parsedUrl = url.parse(req.url, true);

    if (parsedUrl.pathname === '/api/ask' && req.method === 'POST') {
        let body = '';
        req.on('data', c => body += c);
        req.on('end', async () => {
            const { question } = JSON.parse(body);
            
            // Define Models
            const tasks = [
                callGemini('你是 Google Gemini。请回答问题。', question).then(ans => ({ id: 'gemini', text: ans })),
                callOllama('deepseek-r1:1.5b', question).then(ans => ({ id: 'deepseek', text: ans })),
                callOllama('qwen2.5:0.5b', question).then(ans => ({ id: 'qwen', text: ans }))
            ];

            const answers = await Promise.all(tasks);
            
            // Summary by Gemini
            const summary = await callGemini('你是裁判。', `对比以下回答:\n${answers.map(a=>`[${a.id}]: ${a.text}`).join('\n')}\n总结共识与分歧。`);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ answers, summary }));
        });
        return;
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>OpenHub - Multi-Model Arena</title>
<style>
    :root {
        --bg-color: #202123;
        --sidebar-bg: #171717;
        --card-bg: #343541;
        --text-color: #ececf1;
        --border-color: #4d4d4f;
        --accent-color: #10a37f;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: var(--bg-color); color: var(--text-color); display: flex; height: 100vh; overflow: hidden; }
    
    /* Sidebar */
    .sidebar { width: 260px; background: var(--sidebar-bg); padding: 10px; display: flex; flex-direction: column; border-right: 1px solid var(--border-color); }
    .brand { font-size: 18px; font-weight: bold; padding: 15px; display: flex; align-items: center; gap: 10px; }
    .new-chat { background: var(--card-bg); border: 1px solid var(--border-color); color: white; padding: 10px; border-radius: 5px; cursor: pointer; text-align: left; margin-bottom: 20px; transition: 0.2s; }
    .new-chat:hover { background: #40414f; }
    
    /* Main Content */
    .main { flex: 1; display: flex; flex-direction: column; position: relative; }
    
    /* Chat Area (Split View) */
    .chat-container { flex: 1; padding: 20px; overflow-y: auto; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 15px; align-content: start; }
    
    .model-column { background: var(--card-bg); border-radius: 8px; border: 1px solid var(--border-color); display: flex; flex-direction: column; height: 100%; min-height: 400px; }
    .model-header { padding: 12px; border-bottom: 1px solid var(--border-color); font-weight: bold; display: flex; align-items: center; gap: 8px; background: #444654; border-radius: 8px 8px 0 0; }
    .model-body { padding: 15px; flex: 1; overflow-y: auto; font-size: 14px; line-height: 1.6; white-space: pre-wrap; }
    
    /* Summary Box */
    .summary-panel { margin: 20px; background: #2a2b32; border: 1px solid #565869; border-radius: 8px; padding: 15px; display: none; }
    .summary-title { color: var(--accent-color); font-weight: bold; margin-bottom: 10px; font-size: 14px; text-transform: uppercase; letter-spacing: 1px; }
    
    /* Input Area */
    .input-area { padding: 20px; background: var(--bg-color); border-top: 1px solid var(--border-color); display: flex; justify-content: center; }
    .input-box-wrapper { position: relative; width: 100%; max-width: 800px; }
    .input-box { width: 100%; background: #40414f; border: 1px solid rgba(0,0,0,0.1); color: white; padding: 12px 45px 12px 15px; border-radius: 6px; font-size: 16px; outline: none; box-shadow: 0 0 10px rgba(0,0,0,0.1); resize: none; overflow: hidden; height: 50px; }
    .input-box:focus { background: #40414f; border-color: rgba(0,0,0,0.3); }
    .send-btn { position: absolute; right: 10px; bottom: 8px; background: transparent; border: none; cursor: pointer; color: #ccc; }
    .send-btn:hover { color: white; }

    /* Loading Animation */
    .typing { display: flex; gap: 5px; padding: 10px; }
    .dot { width: 8px; height: 8px; background: #888; border-radius: 50%; animation: bounce 1.4s infinite ease-in-out; }
    .dot:nth-child(1) { animation-delay: -0.32s; }
    .dot:nth-child(2) { animation-delay: -0.16s; }
    @keyframes bounce { 0%, 80%, 100% { transform: scale(0); } 40% { transform: scale(1); } }

    @media (max-width: 900px) {
        .chat-container { grid-template-columns: 1fr; }
        .sidebar { display: none; }
    }
</style>
</head>
<body>
    <!-- Sidebar -->
    <div class="sidebar">
        <div class="brand">🤖 OpenHub</div>
        <button class="new-chat" onclick="location.reload()">+ New Chat</button>
        <div style="flex:1"></div>
        <div style="color:#666; font-size:12px; padding:10px;">Powered by OpenClaw</div>
    </div>

    <!-- Main -->
    <div class="main">
        <!-- Summary (Hidden initially) -->
        <div class="summary-panel" id="summary">
            <div class="summary-title">✨ Model Consensus Summary</div>
            <div id="summary-text"></div>
        </div>

        <!-- Split View -->
        <div class="chat-container">
            <div class="model-column">
                <div class="model-header">🌌 Gemini 2.0 Flash</div>
                <div class="model-body" id="res-gemini">Waiting for input...</div>
            </div>
            <div class="model-column">
                <div class="model-header">🐋 DeepSeek R1 (1.5B)</div>
                <div class="model-body" id="res-deepseek">Waiting for input...</div>
            </div>
            <div class="model-column">
                <div class="model-header">🦉 Qwen 2.5 (0.5B)</div>
                <div class="model-body" id="res-qwen">Waiting for input...</div>
            </div>
        </div>

        <!-- Input -->
        <div class="input-area">
            <div class="input-box-wrapper">
                <textarea id="q" class="input-box" placeholder="Send a message to all models..." onkeydown="if(event.key==='Enter' && !event.shiftKey) { event.preventDefault(); ask(); }"></textarea>
                <button class="send-btn" onclick="ask()">
                    <svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" height="20" width="20" xmlns="http://www.w3.org/2000/svg"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                </button>
            </div>
        </div>
    </div>

    <script>
        async function ask() {
            const q = document.getElementById('q').value.trim();
            if (!q) return;
            
            // Clear Input
            document.getElementById('q').value = '';
            
            // Set Loading State
            ['gemini', 'deepseek', 'qwen'].forEach(id => {
                document.getElementById('res-' + id).innerHTML = '<div class="typing"><div class="dot"></div><div class="dot"></div><div class="dot"></div></div>';
            });
            document.getElementById('summary').style.display = 'none';

            try {
                const res = await fetch('/api/ask', {
                    method: 'POST',
                    body: JSON.stringify({ question: q })
                });
                const data = await res.json();

                // Update Columns
                data.answers.forEach(a => {
                    document.getElementById('res-' + a.id).textContent = a.text;
                });

                // Update Summary
                document.getElementById('summary-text').textContent = data.summary;
                document.getElementById('summary').style.display = 'block';
                
            } catch (e) {
                alert('Error');
            }
        }
    </script>
</body>
</html>
    `);
});

server.listen(PORT, '0.0.0.0', () => console.log(`OpenHub Multi-Model running on ${PORT}`));
