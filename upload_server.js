const http = require('http');
const fs = require('fs');
const path = require('path');
const formidable = require('formidable');

const PORT = 9999;
const UPLOAD_DIR = '/root/.openclaw/workspace/uploads';

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_DIR)){
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const server = http.createServer((req, res) => {
  // --- HANDLE UPLOAD (POST) ---
  if (req.url === '/upload' && req.method.toLowerCase() === 'post') {
    const form = new formidable.IncomingForm();
    form.uploadDir = UPLOAD_DIR;
    form.keepExtensions = true;
    
    // Parse the upload
    form.parse(req, (err, fields, files) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, message: 'Upload failed: ' + err.message }));
        return;
      }

      // Handle file renaming logic (Formidable v3 vs v2 compatibility)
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
            // If rename fails, try copy+unlink (cross-device issue)
            fs.copyFile(oldPath, newPath, (copyErr) => {
                if (copyErr) {
                    res.writeHead(500, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: false, message: 'File save failed.' }));
                } else {
                    fs.unlink(oldPath, () => {}); // cleanup temp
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

  // --- SERVE UI (GET) ---
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  
  // Start HTML
  res.write(`
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>OpenClaw 文件传输隧道</title>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 2rem auto; padding: 0 1rem; background: #f4f4f9; color: #333; }
        .container { background: white; padding: 2rem; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
        h2 { margin-top: 0; color: #0052cc; }
        .upload-area { border: 2px dashed #ccc; padding: 2rem; text-align: center; border-radius: 4px; margin-bottom: 1rem; transition: border-color 0.3s; }
        .upload-area:hover { border-color: #0052cc; }
        input[type="file"] { display: none; }
        .btn { display: inline-block; padding: 10px 20px; background: #0052cc; color: white; border-radius: 4px; cursor: pointer; font-weight: 500; transition: background 0.3s; }
        .btn:hover { background: #003d99; }
        .btn-select { background: #e0e0e0; color: #333; margin-right: 10px; }
        .btn-select:hover { background: #d0d0d0; }
        #file-name { margin: 1rem 0; font-style: italic; color: #666; }
        
        /* Progress Bar */
        #progress-container { display: none; margin-top: 1rem; background: #e0e0e0; border-radius: 4px; overflow: hidden; height: 20px; }
        #progress-bar { width: 0%; height: 100%; background: #28a745; transition: width 0.2s; }
        #status { margin-top: 1rem; font-weight: bold; }
        .success { color: #28a745; }
        .error { color: #dc3545; }

        .file-list { margin-top: 2rem; border-top: 1px solid #eee; padding-top: 1rem; }
        .file-list h3 { font-size: 1.1rem; }
        .file-list ul { list-style: none; padding: 0; }
        .file-list li { background: #f9f9f9; padding: 8px; border-bottom: 1px solid #eee; display: flex; justify-content: space-between; font-size: 0.9rem; }
    </style>
</head>
<body>
    <div class="container">
        <h2>📂 OpenClaw 文件传输隧道</h2>
        <p>直接上传文件到服务器 workspace/uploads 目录</p>
        
        <div class="upload-area" id="drop-zone">
            <label for="file-input" class="btn btn-select">选择文件</label>
            <span id="file-name">未选择文件</span>
            <input type="file" id="file-input" name="filetoupload">
        </div>

        <button class="btn" onclick="uploadFile()" id="upload-btn" disabled>开始上传</button>

        <div id="progress-container">
            <div id="progress-bar"></div>
        </div>
        <div id="status"></div>

        <div class="file-list">
            <h3>🗄️ 已接收文件 (刷新可见新文件)</h3>
            <ul>
`);

  // Inject file list
  try {
      const files = fs.readdirSync(UPLOAD_DIR);
      if (files.length === 0) {
          res.write('<li>(暂无文件)</li>');
      } else {
          files.forEach(f => {
             res.write(`<li>${f}</li>`); 
          });
      }
  } catch (e) {
      res.write('<li>无法读取文件列表</li>');
  }

  // End HTML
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
            
            // Show progress bar
            progressContainer.style.display = 'block';
            progressBar.style.width = '0%';
            statusDisplay.textContent = '正在上传...';
            statusDisplay.className = '';
            uploadBtn.disabled = true;

            // Upload progress
            xhr.upload.addEventListener('progress', function(e) {
                if (e.lengthComputable) {
                    const percentComplete = (e.loaded / e.total) * 100;
                    progressBar.style.width = percentComplete + '%';
                    if (percentComplete >= 100) {
                        statusDisplay.textContent = '上传完成，正在保存...';
                    }
                }
            });

            // Upload complete
            xhr.onload = function() {
                if (xhr.status === 200) {
                    try {
                        const resp = JSON.parse(xhr.responseText);
                        if (resp.success) {
                            statusDisplay.textContent = '✅ 上传成功！文件已保存: ' + resp.filename;
                            statusDisplay.className = 'success';
                            setTimeout(() => location.reload(), 2000); // Reload to show in list
                        } else {
                            statusDisplay.textContent = '❌ 上传失败: ' + resp.message;
                            statusDisplay.className = 'error';
                        }
                    } catch (e) {
                        statusDisplay.textContent = '❌ 服务器返回错误';
                        statusDisplay.className = 'error';
                    }
                } else {
                    statusDisplay.textContent = '❌ 上传出错，状态码: ' + xhr.status;
                    statusDisplay.className = 'error';
                }
                uploadBtn.disabled = false;
            };

            // Network error
            xhr.onerror = function() {
                statusDisplay.textContent = '❌ 网络错误，请检查服务器连接';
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
