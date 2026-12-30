const serverUrlEl = document.getElementById("serverUrl");
const copyBtn = document.getElementById("copyBtn");
const qrContainer = document.getElementById("qrContainer");
const qrUrlText = document.getElementById("qrUrlText");
const refreshBtn = document.getElementById("refreshBtn");
const fileListEl = document.getElementById("fileList");
const fileStatsEl = document.getElementById("fileStats");
const searchInput = document.getElementById("searchInput");
const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("fileInput");
const uploadStatus = document.getElementById("uploadStatus");
const progressWrap = document.getElementById("progressWrap");
const progressBar = document.getElementById("progressBar");

let currentUrl = window.location.origin;
let allFiles = Array.of();

function formatBytes(bytes) {
  if (bytes === 0) return "0 B";
  const sizes = Array.of("B", "KB", "MB", "GB", "TB");
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

function formatDate(timestamp) {
  const date = new Date(timestamp * 1000);
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function renderQrCode() {
  qrUrlText.textContent = currentUrl;
  try {
    qrContainer.innerHTML = QR.toSvg(currentUrl);
  } catch (err) {
    qrContainer.innerHTML = `<p style="color:#0f172a;font-size:0.85rem;padding:8px;">Acesse:<br><strong>${currentUrl}</strong></p>`;
  }
}

async function loadIp() {
  try {
    const res = await fetch("/api/ip");
    const data = await res.json();
    currentUrl = data.url;
  } catch {
    currentUrl = window.location.origin;
  }
  serverUrlEl.textContent = currentUrl;
  renderQrCode();
}

function renderFiles() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = query
    ? allFiles.filter((f) => f.name.toLowerCase().includes(query))
    : allFiles;

  const totalBytes = allFiles.reduce((acc, f) => acc + f.size, 0);
  fileStatsEl.textContent = `${allFiles.length} ${
    allFiles.length === 1 ? "arquivo" : "arquivos"
  } (${formatBytes(totalBytes)})`;

  if (filtered.length === 0) {
    fileListEl.innerHTML = `<li class="empty">${
      query
        ? "Nenhum arquivo corresponde ao filtro."
        : "Nenhum arquivo em Send/Files/ ainda."
    }</li>`;
    return;
  }

  fileListEl.innerHTML = "";

  for (const file of filtered) {
    const li = document.createElement("li");
    li.className = "file-item";

    const info = document.createElement("div");
    info.className = "file-info";

    const name = document.createElement("div");
    name.className = "file-name";
    name.textContent = file.name;
    name.title = file.name;

    const meta = document.createElement("div");
    meta.className = "file-meta";
    meta.textContent = `${formatBytes(file.size)} • ${formatDate(file.mtime)}`;

    info.appendChild(name);
    info.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "file-actions";

    const downloadLink = document.createElement("a");
    downloadLink.className = "btn";
    downloadLink.href = file.url;
    downloadLink.download = file.name;
    downloadLink.textContent = "Baixar";

    const deleteBtn = document.createElement("button");
    deleteBtn.className = "btn-danger";
    deleteBtn.type = "button";
    deleteBtn.textContent = "Excluir";
    deleteBtn.addEventListener("click", () => deleteFile(file.name));

    actions.appendChild(downloadLink);
    actions.appendChild(deleteBtn);

    li.appendChild(info);
    li.appendChild(actions);
    fileListEl.appendChild(li);
  }
}

async function loadFiles() {
  try {
    const res = await fetch("/api/files");
    const data = await res.json();
    allFiles = data.files || Array.of();
    renderFiles();
  } catch {
    fileListEl.innerHTML = `<li class="empty">Erro ao carregar arquivos.</li>`;
  }
}

async function deleteFile(filename) {
  if (!confirm(`Excluir "${filename}" de Send/Files/?`)) return;

  try {
    const res = await fetch(`/api/files/${encodeURIComponent(filename)}`, {
      method: "DELETE"
    });
    if (!res.ok) throw new Error();
    await loadFiles();
  } catch {
    alert(`Não foi possível excluir "${filename}".`);
  }
}

function sendSingleFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload");
    xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name));
    xhr.setRequestHeader("Content-Type", "application/octet-stream");

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error("Falha no envio"));
      }
    };

    xhr.onerror = () => reject(new Error("Erro de rede"));
    xhr.send(file);
  });
}

async function uploadFiles(fileList) {
  const files = Array.from(fileList);
  if (!files.length) return;

  uploadStatus.classList.remove("error");
  progressWrap.hidden = false;

  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      progressBar.style.width = "0%";

      await sendSingleFile(file, (pct) => {
        progressBar.style.width = `${pct}%`;
        uploadStatus.textContent = `Enviando (${i + 1}/${files.length}): ${file.name} (${pct}%)`;
      });
    }

    uploadStatus.textContent = `${files.length} ${
      files.length === 1 ? "arquivo enviado" : "arquivos enviados"
    } com sucesso!`;
    fileInput.value = "";
    await loadFiles();
  } catch {
    uploadStatus.classList.add("error");
    uploadStatus.textContent = "Erro ao enviar um ou mais arquivos.";
  } finally {
    setTimeout(() => {
      progressWrap.hidden = true;
      progressBar.style.width = "0%";
    }, 1200);
  }
}

copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(currentUrl);
    copyBtn.textContent = "Copiado!";
    setTimeout(() => (copyBtn.textContent = "Copiar link"), 1500);
  } catch {
    prompt("Copie o endereço:", currentUrl);
  }
});

refreshBtn.addEventListener("click", loadFiles);
searchInput.addEventListener("input", renderFiles);
dropZone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", (e) => uploadFiles(e.target.files));

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  uploadFiles(e.dataTransfer.files);
});

loadIp();
loadFiles();

