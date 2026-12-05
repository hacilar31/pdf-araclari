// PDF Araçları — tüm işlemler tarayıcıda, pdf-lib ile yapılır.
const { PDFDocument, degrees } = PDFLib;

const $ = (id) => document.getElementById(id);
const statusEl = $("status");

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.className = isError ? "error" : "";
}

function download(bytes, filename, type = "application/pdf") {
  const blob = new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function loadPdf(file) {
  const bytes = await file.arrayBuffer();
  return PDFDocument.load(bytes, { ignoreEncryption: true });
}

// "1-3, 5, 8-" gibi ifadeyi 0 tabanlı sayfa dizinlerine çevirir.
function parseRange(text, pageCount) {
  const result = [];
  const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) throw new Error("Sayfa aralığı girin.");
  for (const part of parts) {
    const m = part.match(/^(\d+)?\s*(-)?\s*(\d+)?$/);
    if (!m || (!m[1] && !m[3])) throw new Error(`Geçersiz ifade: "${part}"`);
    let start = m[1] ? parseInt(m[1], 10) : 1;
    let end = m[2] ? (m[3] ? parseInt(m[3], 10) : pageCount) : start;
    if (start < 1 || end > pageCount || start > end) {
      throw new Error(`"${part}" geçersiz. Belge ${pageCount} sayfa.`);
    }
    for (let i = start; i <= end; i++) result.push(i - 1);
  }
  return result;
}

function baseName(file) {
  return file.name.replace(/\.[^.]+$/, "");
}

async function run(button, task) {
  button.disabled = true;
  setStatus("İşleniyor…");
  try {
    await task();
    setStatus("Hazır! Dosya indirildi. ✅");
  } catch (err) {
    console.error(err);
    setStatus(err.message || "Bir hata oluştu.", true);
  } finally {
    button.disabled = false;
  }
}

// ---------- Sekmeler ----------
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    tab.classList.add("active");
    $(tab.dataset.tab).classList.add("active");
    setStatus("");
  });
});

// ---------- Sıralanabilir dosya listesi ----------
function makeFileList(inputEl, listEl) {
  let files = [];
  const render = () => {
    listEl.innerHTML = "";
    files.forEach((f, i) => {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = `${i + 1}. ${f.name}`;
      li.appendChild(name);
      const btn = (label, title, fn) => {
        const b = document.createElement("button");
        b.textContent = label;
        b.title = title;
        b.addEventListener("click", () => { fn(); render(); });
        li.appendChild(b);
      };
      btn("↑", "Yukarı", () => { if (i > 0) [files[i - 1], files[i]] = [files[i], files[i - 1]]; });
      btn("↓", "Aşağı", () => { if (i < files.length - 1) [files[i + 1], files[i]] = [files[i], files[i + 1]]; });
      btn("✕", "Kaldır", () => { files.splice(i, 1); });
      listEl.appendChild(li);
    });
  };
  inputEl.addEventListener("change", () => {
    files = files.concat(Array.from(inputEl.files));
    inputEl.value = "";
    render();
  });
  return () => files;
}

// ---------- Birleştir ----------
const getMergeFiles = makeFileList($("mergeInput"), $("mergeList"));
$("mergeBtn").addEventListener("click", (e) => run(e.target, async () => {
  const files = getMergeFiles();
  if (files.length < 2) throw new Error("En az 2 PDF seçin.");
  const out = await PDFDocument.create();
  for (const f of files) {
    const src = await loadPdf(f);
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  download(await out.save(), "birlestirilmis.pdf");
}));

// ---------- Tek dosya bilgisi ----------
function showPageCount(inputEl, infoEl) {
  inputEl.addEventListener("change", async () => {
    infoEl.textContent = "";
    const f = inputEl.files[0];
    if (!f) return;
    try {
      const doc = await loadPdf(f);
      infoEl.textContent = `${f.name} — ${doc.getPageCount()} sayfa`;
    } catch {
      infoEl.textContent = "Bu dosya okunamadı.";
    }
  });
}
showPageCount($("extractInput"), $("extractInfo"));
showPageCount($("rotateInput"), $("rotateInfo"));

// ---------- Sayfa Ayır ----------
$("extractBtn").addEventListener("click", (e) => run(e.target, async () => {
  const f = $("extractInput").files[0];
  if (!f) throw new Error("Bir PDF seçin.");
  const src = await loadPdf(f);
  const indices = parseRange($("extractRange").value, src.getPageCount());
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, indices);
  pages.forEach((p) => out.addPage(p));
  download(await out.save(), `${baseName(f)}-sayfalar.pdf`);
}));

// ---------- Döndür ----------
$("rotateBtn").addEventListener("click", (e) => run(e.target, async () => {
  const f = $("rotateInput").files[0];
  if (!f) throw new Error("Bir PDF seçin.");
  const doc = await loadPdf(f);
  const angle = parseInt($("rotateAngle").value, 10);
  const rangeText = $("rotateRange").value.trim();
  const indices = rangeText ? parseRange(rangeText, doc.getPageCount()) : doc.getPageIndices();
  indices.forEach((i) => {
    const page = doc.getPage(i);
    page.setRotation(degrees((page.getRotation().angle + angle) % 360));
  });
  download(await doc.save(), `${baseName(f)}-dondurulmus.pdf`);
}));

// ---------- Resim → PDF ----------
const getImageFiles = makeFileList($("imagesInput"), $("imagesList"));
$("imagesBtn").addEventListener("click", (e) => run(e.target, async () => {
  const files = getImageFiles();
  if (files.length === 0) throw new Error("En az 1 resim seçin.");
  const A4 = [595.28, 841.89];
  const margin = 20;
  const out = await PDFDocument.create();
  for (const f of files) {
    const bytes = await f.arrayBuffer();
    const img = f.type === "image/png" ? await out.embedPng(bytes) : await out.embedJpg(bytes);
    // Yatay resimler için yatay A4
    const [pw, ph] = img.width > img.height ? [A4[1], A4[0]] : A4;
    const scale = Math.min((pw - margin * 2) / img.width, (ph - margin * 2) / img.height, 1);
    const w = img.width * scale;
    const h = img.height * scale;
    const page = out.addPage([pw, ph]);
    page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  }
  download(await out.save(), "resimler.pdf");
}));
