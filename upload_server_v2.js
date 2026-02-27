const http = require('http');
const fs = require('fs');
const path = require('path');
const formidable = require('formidable');

const PORT = 9999;
const UPLOAD_DIR = '/root/.openclaw/workspace/uploads';

if (!fs.existsSync(UPLOAD_DIR)){
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const server = http.createServer((req, res) => {
    // --- 1. HANDLE UPLOAD (POST) ---
    if (req.url === '/upload' && req.method.toLowerCase() === 'post') {
        const form = new formidable.IncomingForm();
        form.uploadDir = UPLOAD_DIR;
        form.keepExtensions = true;
        
        form.parse(req, (err, fields, files) => {
            if (err) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: 'Upload failed: ' + err.message }));
                return;
            }

            const uploadedFile = files.filetoupload;
            if (!uploadedFile) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, message: 'No file found.' }));
                return;
            }

            const fileObj = Array.isArray(uploadedFile) ? uploadedFile[0] : uploadedFile;
            const oldPath = fileObj.filepath || fileObj.path;
            const originalFilename = fileObj.originalFilename || fileObj.name || 'uploaded_file';
            const newPath = path.join(UPLOAD_DIR, originalFilename);

            fs.rename(oldPath, newPath, (err) => {
                if (err) {
                    fs.copyFile(oldPath, newPath, (copyErr) => {
                        if (copyErr) {
                            res.writeHead(500, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ success: false, message: 'File save failed.' }));
                        } else {
                            fs.unlink(oldPath, () => {});
                            res.writeHead(200, { 'Content-Type': 'application/json' });
                            res.end(JSON.stringify({ success: true, filename: originalFilename }));
                        }
                    });
                } else {
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: true, filename: originalFilename }));
                }
            });
        });
        return;
    }

    // --- 2. HANDLE DOWNLOAD (GET /download/filename) ---
    if (req.url.startsWith('/download/')) {
        const fileName = decodeURIComponent(req.url.substring('/download/'.length));
        const filePath = path.join(UPLOAD_DIR, fileName);

        // Security check: Prevent directory traversal
        if (fileName.includes('..') || !filePath.startsWith(UPLOAD_DIR)) {
            res.writeHead(403);
            res.end('Access Denied');
            return;
        }

        fs.stat(filePath, (err, stat) => {
            if (err || !stat.isFile()) {
                res.writeHead(404);
                res.end('File not found');
                return;
            }

            res.writeHead(200, {
                'Content-Type': 'application/octet-stream',
                'Content-Length': stat.size,
                'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`
            });

            const readStream = fs.createReadStream(filePath);
            readStream.pipe(res);
        });
        return;
    }

    // --- 3. SERVE UI (GET /) ---
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    
    res.write(`
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>OpenClaw 文件传输隧道</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; max-width: 800px; margin: 2rem auto; padding: 0 1rem; background: #f4f4f9; color: #333; }
        .container { background: white; padding: 2rem; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
        h2 { margin-top: 0; color: #0052cc; }
        .upload-area { border: 2px dashed #ccc; padding: 2rem; text-align: center; border-radius: 4px; margin-bottom: 1rem; transition: border-color 0.3s; }
        .upload-area:hover { border-color: #0052cc; }
        input[type="file"] { display: none; }
        .btn { display: inline-block; padding: 10px 20px; background: #0052cc; color: white; border-radius: 4px; cursor: pointer; font-weight: 500; transition: background 0.3s; text-decoration: none; border: none; font-size: 1rem; }
        .btn:hover { background: #003d99; }
        .btn-select { background: #e0e0e0; color: #333; margin-right: 10px; }
        .btn-select:hover { background: #d0d0d0; }
        .btn-download { background: #28a745; padding: 5px 10px; font-size: 0.9rem; }
        .btn-download:hover { background: #218838; }
        
        #file-name { margin: 1rem 0; font-style: italic; color: #666; }
        #progress-container { display: none; margin-top: 1rem; background: #e0e0e0; border-radius: 4px; overflow: hidden; height: 20px; }
        #progress-bar { width: 0%; height: 100%; background: #28a745; transition: width 0.2s; }
        #status { margin-top: 1rem; font-weight: bold; }
        .success { color: #28a745; }
        .error { color: #dc3545; }

        .file-list { margin-top: 2rem; border-top: 1px solid #eee; padding-top: 1rem; }
        .file-list ul { list-style: none; padding: 0; }
        .file-list li { background: #f9f9f9; padding: 10px; border-bottom: 1px solid #eee; display: flex; justify-content: space-between; align-items: center; }
        .file-name { font-weight: 500; word-break: break-all; margin-right: 10px; }
    </style>
</head>
<body>
    <div class="container">
        <h2>📂 OpenClaw 文件传输隧道</h2>
        
        <div class="upload-area">
            <h3>⬆️ 上传文件给波波</h3>
            <label for="file-input" class="btn btn-select">选择文件</label>
            <span id="file-name">未选择文件</span>
            <input type="file" id="file-input" name="filetoupload">
            <button class="btn" onclick="uploadFile()" id="upload-btn" disabled>开始上传</button>
            <div id="progress-container"><div id="progress-bar"></div></div>
            <div id="status"></div>
        </div>

        <div class="file-list">
            <h3>⬇️ 下载生成的报告 (刷新可见新文件)</h3>
            <ul>
`);

    try {
        const files = fs.readdirSync(UPLOAD_DIR);
        // Filter for Excel or CSV files usually generated
        const reportFiles = files.filter(f => f.includes('勘查报告') || f.endsWith('.xlsx') || f.endsWith('.csv'));
        
        if (reportFiles.length === 0) {
            res.write('<li>(暂无报告文件)</li>');
        } else {
            // Sort by modified time descending (newest first)
            reportFiles.sort((a, b) => {
               return fs.statSync(path.join(UPLOAD_DIR, b)).mtime.getTime() - 
                      fs.statSync(path.join(UPLOAD_DIR, a)).mtime.getTime();
            });

            reportFiles.forEach(f => {
                res.write(`
                <li>
                    <span class="file-name">📄 ${f}</span>
                    <a href="/download/${encodeURIComponent(f)}" class="btn btn-download" download>下载</a>
                </li>`); 
            });
        }
    } catch (e) {
        res.write('<li>无法读取文件列表</li>');
    }

    res.write(`
            </ul>
        </div>
    </div>

    <script>
        const fileInput = document.getElementById('file-input');
        const fileNameDisplay = document.getElementById('file-name');
        const uploadBtn = document.getElementById('upload-btn');
        const progressBar = document.getElementById('progress-bar');
        const progressContainer = document.getElementById('progress-container');
        const statusDisplay = document.getElementById('status');

        fileInput.addEventListener('change', function() {
            if (this.files && this.files.length > 0) {
                fileNameDisplay.textContent = this.files[0].name;
                uploadBtn.disabled = false;
                statusDisplay.textContent = '';
                progressContainer.style.display = 'none';
            } else {
                fileNameDisplay.textContent = '未选择文件';
                uploadBtn.disabled = true;
            }
        });

        function uploadFile() {
            const file = fileInput.files[0];
            if (!file) return;

            const formData = new FormData();
            formData.append('filetoupload', file);
            
            const xhr = new XMLHttpRequest();
            progressContainer.style.display = 'block';
            progressBar.style.width = '0%';
            statusDisplay.textContent = '正在上传...';
            uploadBtn.disabled = true;

            xhr.upload.addEventListener('progress', function(e) {
                if (e.lengthComputable) {
                    const percent = (e.loaded / e.total) * 100;
                    progressBar.style.width = percent + '%';
                }
            });

            xhr.onload = function() {
                if (xhr.status === 200) {
                    statusDisplay.textContent = '✅ 上传成功！';
                    statusDisplay.className = 'success';
                    setTimeout(() => location.reload(), 1500);
                } else {
                    statusDisplay.textContent = '❌ 上传失败';
                    statusDisplay.className = 'error';
                }
                uploadBtn.disabled = false;
            };

            xhr.onerror = function() {
                statusDisplay.textContent = '❌ 网络错误';
                statusDisplay.className = 'error';
                uploadBtn.disabled = false;
            };

            xhr.open('POST', '/upload', true);
            xhr.send(formData);
        }
    </script>
</body>
</html>
`);
    res.end();
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on 0.0.0.0:${PORT}`);
});
