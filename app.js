import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, collection, addDoc, setDoc, onSnapshot, updateDoc, deleteDoc, doc,
  query, orderBy, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const RESET_EMAIL = "chananepharaim05@gmail.com";
const WA_NUMBER = "6285723060572";
const CHAPTER_QUOTA = 4;
const MAX_PDF_MB = 10;
const CLOUDINARY_CLOUD = "";
const CLOUDINARY_PRESET = "";

const firebaseConfig = {
  apiKey: "AIzaSyCX8ttFki3XgyuXDzmZpNde0mIjJQD7Le0",
  authDomain: "arsip-tulisan-aing.firebaseapp.com",
  projectId: "arsip-tulisan-aing",
  storageBucket: "arsip-tulisan-aing.firebasestorage.app",
  messagingSenderId: "586693402740",
  appId: "1:586693402740:web:95bc4199e1f2047cd8b121",
  measurementId: "G-2REBJ7R09T"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let user = null, authReady = false, posts = [], flatList = [], comments = [];
let catFilter = "Semua", searchTerm = "", editingId = null, uploadedMedia = { url: "", type: "" };
let currentPost = null, replyTarget = null, unsubComments = null;
let initialPosts = false, initialComments = false, openMenuId = null;
let collapsedChapters = JSON.parse(localStorage.getItem("aa-collapsed") || "{}");
let guidePdfMeta = { name: "", sizeKb: 0 };

const toast = (msg) => {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 2500);
};

const normIg = (val) => (val || "").trim().replace(/^@+/, "").replace(/[^a-zA-Z0-9._]/g, "");

const getTimeGreeting = (hour = new Date().getHours()) => {
  if (hour >= 4 && hour < 11) return "Selamat pagi";
  if (hour >= 11 && hour < 15) return "Selamat siang";
  if (hour >= 15 && hour < 19) return "Selamat sore";
  return "Selamat malam";
};

const buildWaMessage = ({ name = "", ig = "", cat = "Puisi", title = "", note = "", pdfName = "" } = {}) => {
  const cleanNote = (note || "").trim();
  const excerpt = cleanNote.length > 750 ? cleanNote.slice(0, 750) + "..." : cleanNote;
  return [
    "*PENGAJUAN KARYA — AKSARA-AING*",
    `• Nama/Pena: ${name || "-"}`,
    `• Instagram: ${ig ? `@${normIg(ig)}` : "-"}`,
    `• Kategori: ${cat}`,
    `• Judul: ${title || "-"}`,
    `• Berkas PDF: ${pdfName || "Belum dipilih (lampirkan di chat WA)"}`,
    "",
    "*Catatan / Naskah Singkat:*",
    excerpt || "-"
  ].join("\n");
};

const moods = ["auto", "morning", "noon", "dusk", "night"];
const moodNames = { morning: "Pagi", noon: "Siang", dusk: "Senja", night: "Malam" };
let moodMode = localStorage.getItem("aa-mood") || "auto";
const applyMood = () => {
  const h = new Date().getHours();
  const autoMood = h >= 5 && h < 10 ? "morning" : h < 15 ? "noon" : h < 18 ? "dusk" : "night";
  const active = moodMode === "auto" ? autoMood : moodMode;
  document.documentElement.setAttribute("data-mood", active);
  document.getElementById("greeting-label").textContent = `${getTimeGreeting(h)} • Aksara-Aing`;
  document.getElementById("mood-label").textContent = `Imprint Karya Tunggal • ${moodNames[active]}`;
};
applyMood();
setInterval(applyMood, 60000);

document.getElementById("btn-mood").onclick = () => {
  moodMode = moods[(moods.indexOf(moodMode) + 1) % moods.length];
  localStorage.setItem("aa-mood", moodMode);
  applyMood();
};

const setStandaloneView = (pageKey) => {
  closeCommentDrawer();
  currentPost = null;
  history.pushState({ page: pageKey }, "", `?page=${pageKey}`);
  document.getElementById("toc-list").classList.add("hidden");
  document.getElementById("toc-bar").classList.add("hidden");
  document.getElementById("book-pane").classList.remove("hidden");
  document.getElementById("reader-actions").classList.add("hidden");
  document.getElementById("reader-menu-wrap").classList.add("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
};

const showPreface = () => {
  setStandaloneView("prakata");
  document.getElementById("book-spread").innerHTML = `
    <div class="editorial-box">
      <div class="eyebrow">Prakata</div>
      <h2 class="book-title" style="text-align:center;">Aksara-Aing</h2>
      <blockquote>“Satu karya per terbitan, tersusun dalam bab berkuota.”</blockquote>
      <p class="book-body">
        Setiap bab memuat maksimal ${CHAPTER_QUOTA} sub-bab. Naskah yang masuk ditinjau oleh redaksi sebelum dipublikasikan ke daftar isi.
      </p>
    </div>
  `;
};
document.getElementById("btn-preface").onclick = showPreface;

const showGuidePage = () => {
  guidePdfMeta = { name: "", sizeKb: 0 };
  setStandaloneView("panduan");
  document.getElementById("book-spread").innerHTML = `
    <div class="editorial-box">
      <div class="eyebrow">Redaksi</div>
      <h2 class="book-title">Panduan Penerbitan</h2>
      <p class="sub" style="margin-top:0;">Unggah berkas PDF (maks. ${MAX_PDF_MB} MB) atau tulis catatan naskah di bawah. Word tidak didukung.</p>

      <div class="guide-steps">
        <div class="guide-card">
          <strong>Identitas Penulis</strong>
          <p>Cantumkan nama pena dan akun Instagram untuk kredit terbitan.</p>
        </div>
        <div class="guide-card">
          <strong>Kuota Bab</strong>
          <p>Batas ${CHAPTER_QUOTA} sub-bab per bab.</p>
        </div>
        <div class="guide-card">
          <strong>Format Berkas</strong>
          <p>Hanya PDF. Setelah WA terbuka, lampirkan file PDF-nya di chat.</p>
        </div>
      </div>

      <div class="form-grid">
        <input id="g-name" type="text" placeholder="Nama Penulis / Pena">
        <input id="g-ig" type="text" placeholder="Instagram (mis. @nama_pena)">
      </div>
      <div class="form-grid">
        <select id="g-cat">
          <option value="Puisi">Puisi</option>
          <option value="Cerpen">Cerpen</option>
          <option value="Catatan">Catatan</option>
          <option value="Diskusi">Diskusi</option>
        </select>
        <input id="g-title" type="text" placeholder="Judul karya">
      </div>

      <div class="doc-drop">
        <input id="g-pdf-file" type="file" accept=".pdf,application/pdf" style="margin-bottom:0;">
        <div id="g-pdf-status" class="doc-hint">Pilih berkas PDF (Word .doc/.docx ditolak).</div>
      </div>

      <textarea id="g-note" style="min-height:140px;" placeholder="Catatan singkat, sinopsis, atau naskah untuk redaksi..."></textarea>

      <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:center;">
        <button id="g-wa-btn" type="button" class="accent">Kirim ke WA Redaksi</button>
        <button id="g-copy-btn" type="button">Salin Format</button>
        <button id="g-dl-btn" type="button">Unduh Ringkasan (.txt)</button>
      </div>
    </div>
  `;

  const fields = ["g-name", "g-ig", "g-cat", "g-title", "g-note"].map(id => document.getElementById(id));
  const pdfInput = document.getElementById("g-pdf-file");
  const pdfStatus = document.getElementById("g-pdf-status");

  pdfInput.onchange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith(".pdf") || file.type === "application/pdf";
    if (!isPdf) {
      pdfInput.value = "";
      guidePdfMeta = { name: "", sizeKb: 0 };
      pdfStatus.className = "doc-err";
      pdfStatus.textContent = "Hanya PDF yang didukung. File Word (.doc/.docx) atau format lain ditolak.";
      return;
    }
    const sizeKb = Math.round(file.size / 1024);
    if (file.size > MAX_PDF_MB * 1024 * 1024) {
      pdfInput.value = "";
      guidePdfMeta = { name: "", sizeKb: 0 };
      pdfStatus.className = "doc-err";
      pdfStatus.textContent = `Ukuran PDF melebihi batas ${MAX_PDF_MB} MB.`;
      return;
    }
    guidePdfMeta = { name: file.name, sizeKb };
    pdfStatus.className = "doc-ok";
    pdfStatus.textContent = `PDF siap: ${file.name} (${sizeKb} KB) — lampirkan file ini setelah chat WA terbuka.`;
  };

  const getMsg = () => buildWaMessage({
    name: fields[0].value.trim(),
    ig: fields[1].value.trim(),
    cat: fields[2].value,
    title: fields[3].value.trim(),
    note: fields[4].value.trim(),
    pdfName: guidePdfMeta.name ? `${guidePdfMeta.name} (${guidePdfMeta.sizeKb} KB)` : ""
  });

  document.getElementById("g-wa-btn").onclick = () => {
    const url = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(getMsg())}`;
    const win = window.open(url, "_blank", "noopener,noreferrer");
    if (!win) location.href = url;
    if (guidePdfMeta.name) toast(`Lampirkan "${guidePdfMeta.name}" di chat WA.`);
  };
  document.getElementById("g-copy-btn").onclick = () => {
    navigator.clipboard?.writeText(getMsg());
    toast("Format disalin.");
  };
  document.getElementById("g-dl-btn").onclick = () => {
    const blob = new Blob([getMsg()], { type: "text/plain;charset=utf-8" });
    dlBlob(blob, "ringkasan-aksara-aing.txt");
    toast("Ringkasan diunduh.");
  };
};
document.getElementById("btn-guide").onclick = showGuidePage;

const chapterModeEl = document.getElementById("post-chapter-mode");
const chapterInputEl = document.getElementById("post-chapter");
chapterModeEl.onchange = () => { chapterInputEl.classList.toggle("hidden", chapterModeEl.value !== "custom"); };

const getAutoChapter = (publishedPosts) => {
  const counts = new Map();
  for (const p of publishedPosts) {
    const ch = (p.chapter || "Jilid I").trim();
    counts.set(ch, (counts.get(ch) || 0) + 1);
  }
  let idx = 1;
  while (true) {
    const label = `Jilid ${toRoman(idx)}`;
    if ((counts.get(label) || 0) < CHAPTER_QUOTA) return label;
    idx++;
  }
};

const getNotifs = () => JSON.parse(localStorage.getItem("aa-notifs") || "[]");
const pushNotif = (item) => {
  localStorage.setItem("aa-notifs", JSON.stringify([item, ...getNotifs()].slice(0, 30)));
  renderNotifs();
};
const renderNotifs = () => {
  const list = getNotifs();
  document.getElementById("notif-dot").classList.toggle("hidden", !list.some(n => !n.read));
  const box = document.getElementById("notif-list");
  box.innerHTML = list.length ? list.map(n => `
    <div class="notif-item ${n.read ? "" : "unread"}" data-id="${esc(n.postId)}">
      <strong>${esc(n.title)}</strong>: ${esc(n.preview)}
      <div style="color:var(--muted); font-size:0.7rem;">${timeAgo(n.ts)}</div>
    </div>
  `).join("") : `<div style="color:var(--muted); font-size:0.8rem;">Belum ada pemberitahuan.</div>`;
  box.querySelectorAll(".notif-item").forEach(el => {
    el.onclick = () => {
      const p = posts.find(x => x.id === el.dataset.id);
      document.getElementById("notif-panel").classList.add("hidden");
      if (p) openBook(p);
    };
  });
};
document.getElementById("btn-notif").onclick = (e) => { e.stopPropagation(); renderNotifs(); document.getElementById("notif-panel").classList.toggle("hidden"); };
document.getElementById("btn-clear-notif").onclick = () => { localStorage.setItem("aa-notifs", JSON.stringify(getNotifs().map(n => ({ ...n, read: true })))); renderNotifs(); };
document.addEventListener("click", (e) => {
  if (!e.target.closest(".notif-panel") && e.target.id !== "btn-notif") document.getElementById("notif-panel").classList.add("hidden");
  if (!e.target.closest(".menu-wrap")) { openMenuId = null; renderTOC(); syncReaderMenu(); }
});
renderNotifs();

let lastAuthVer = localStorage.getItem("aa-auth-ver");
onSnapshot(doc(db, "meta", "auth"), (snap) => {
  const ver = snap.exists() ? String(snap.data().version || "") : "";
  if (!ver) return;
  if (lastAuthVer && lastAuthVer !== ver && auth.currentUser) signOut(auth);
  lastAuthVer = ver;
  localStorage.setItem("aa-auth-ver", ver);
});

const loginPanel = document.getElementById("login-panel");
const editorPanel = document.getElementById("editor-panel");
const openLogin = () => { loginPanel.classList.remove("hidden"); loginPanel.scrollIntoView({ behavior: "smooth" }); };

let taps = 0, tapTimer = null;
document.getElementById("brand-title").onclick = () => {
  taps++;
  const pulse = document.getElementById("tap-pulse");
  pulse.classList.add("active");
  setTimeout(() => pulse.classList.remove("active"), 180);
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => { taps = 0; }, 1100);
  if (taps >= 3 && !user) { taps = 0; openLogin(); }
};

document.getElementById("btn-login-cancel").onclick = () => loginPanel.classList.add("hidden");
document.getElementById("btn-logout").onclick = () => signOut(auth);
document.getElementById("btn-login").onclick = async () => {
  try {
    await signInWithEmailAndPassword(auth, email.value.trim(), password.value);
    loginPanel.classList.add("hidden");
    document.getElementById("auth-msg").textContent = "";
  } catch (e) { document.getElementById("auth-msg").textContent = e.message; }
};
const triggerReset = async (outEl) => {
  try {
    await sendPasswordResetEmail(auth, RESET_EMAIL);
    await setDoc(doc(db, "meta", "auth"), { version: Date.now() }, { merge: true });
    outEl.textContent = `Verifikasi ganti sandi dikirim ke ${RESET_EMAIL}.`;
  } catch (e) { outEl.textContent = e.message; }
};
document.getElementById("btn-reset-pw").onclick = () => triggerReset(document.getElementById("auth-msg"));
document.getElementById("btn-reset-pw-admin").onclick = () => triggerReset(document.getElementById("admin-msg"));

onAuthStateChanged(auth, (u) => {
  user = u;
  authReady = true;
  editorPanel.classList.toggle("hidden", !u);
  document.getElementById("btn-logout").classList.toggle("hidden", !u);
  document.getElementById("tab-review").classList.toggle("hidden", !u);
  if (!u && catFilter === "Tinjauan") catFilter = "Semua";
  renderTOC();
  syncReaderMenu();
  if (initialPosts) syncFromUrl();
});

document.getElementById("file-picker").onchange = async (e) => {
  const file = e.target.files?.[0]; if (!file) return;
  const status = document.getElementById("upload-status");
  const preview = document.getElementById("upload-preview");
  status.textContent = "Memproses...";
  try {
    if (CLOUDINARY_CLOUD && CLOUDINARY_PRESET) {
      const fd = new FormData(); fd.append("file", file); fd.append("upload_preset", CLOUDINARY_PRESET);
      const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/auto/upload`, { method: "POST", body: fd });
      const data = await res.json();
      if (!data.secure_url) throw new Error(data.error?.message || "Gagal");
      uploadedMedia = { url: data.secure_url, type: file.type.startsWith("video/") ? "video" : "image" };
    } else {
      if (file.type.startsWith("video/")) throw new Error("Upload video butuh Cloudinary.");
      uploadedMedia = { url: await compressImage(file, 960, 0.72), type: "image" };
    }
    status.textContent = "Siap.";
    preview.innerHTML = uploadedMedia.type === "video"
      ? `<video src="${uploadedMedia.url}" controls style="max-width:100%; max-height:200px; border-radius:8px;"></video>`
      : `<img src="${uploadedMedia.url}" style="max-width:100%; max-height:200px; border-radius:8px;">`;
  } catch (err) { status.textContent = err.message; preview.innerHTML = ""; }
};

function compressImage(file, maxW, q) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, maxW / img.width);
        const c = document.createElement("canvas");
        c.width = img.width * s; c.height = img.height * s;
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL("image/jpeg", q));
      };
      img.onerror = rej; img.src = r.result;
    };
    r.onerror = rej; r.readAsDataURL(file);
  });
}

document.getElementById("btn-publish").onclick = async () => {
  const author = (document.getElementById("post-author").value || "Anonim").trim();
  const instagram = normIg(document.getElementById("post-ig").value);
  const status = document.getElementById("post-status").value;
  const publishedOnly = posts.filter(p => (p.status || "published") === "published" && p.id !== editingId);
  const chapter = chapterModeEl.value === "custom"
    ? (chapterInputEl.value || getAutoChapter(publishedOnly)).trim()
    : getAutoChapter(publishedOnly);
  const category = document.getElementById("post-cat").value;
  const title = document.getElementById("post-title").value.trim();
  const content = document.getElementById("post-body").value.trim();
  const pinned = document.getElementById("post-pinned").checked;
  if (!content) return toast("Isi karya belum diisi.");

  const payload = { author, instagram, status, chapter, category, title, content, pinned, mediaUrl: uploadedMedia.url || "", mediaType: uploadedMedia.type || "" };
  try {
    if (editingId) await updateDoc(doc(db, "posts", editingId), payload);
    else await addDoc(collection(db, "posts"), { ...payload, views: 0, shares: 0, createdAt: serverTimestamp() });
  } catch (e) {
    return toast(`Gagal simpan: ${e.message}`);
  }

  editingId = null; uploadedMedia = { url: "", type: "" };
  ["post-author", "post-ig", "post-chapter", "post-title", "post-body", "file-picker"].forEach(id => document.getElementById(id).value = "");
  chapterModeEl.value = "auto"; chapterInputEl.classList.add("hidden");
  document.getElementById("post-status").value = "published";
  document.getElementById("post-pinned").checked = false;
  document.getElementById("upload-preview").innerHTML = "";
  document.getElementById("editor-heading").textContent = "Kurasi & Terbitkan Karya";
  toast(status === "review" ? "Disimpan ke Tinjauan." : `Terbit di ${chapter}.`);
};

document.querySelectorAll(".tab").forEach(t => t.onclick = () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
  t.classList.add("active"); catFilter = t.dataset.cat; renderTOC();
});
document.getElementById("search-input").oninput = (e) => { searchTerm = e.target.value.toLowerCase().trim(); renderTOC(); };

const getBM = () => JSON.parse(localStorage.getItem("aa-bm") || "[]");
const lastId = localStorage.getItem("aa-last-post");

onSnapshot(query(collection(db, "posts"), orderBy("createdAt", "desc")), (snap) => {
  if (initialPosts) {
    snap.docChanges().forEach(ch => {
      if (ch.type === "added") {
        const p = { id: ch.doc.id, ...ch.doc.data() };
        if ((p.status || "published") === "published") {
          pushNotif({ postId: p.id, title: `Terbit: ${p.title || p.category}`, preview: `${p.author || "Anonim"} • ${(p.content || "").slice(0, 50)}`, ts: Date.now(), read: false });
        }
      }
    });
  }
  posts = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  const dl = document.getElementById("chapter-suggestions");
  const uniqueCh = [...new Set(posts.map(p => p.chapter).filter(Boolean))];
  dl.innerHTML = uniqueCh.map(c => `<option value="${esc(c)}">`).join("");
  renderTOC();
  if (!initialPosts) {
    initialPosts = true;
    if (authReady) syncFromUrl();
  }
});

function syncFromUrl() {
  const params = new URLSearchParams(location.search);
  const page = params.get("page");
  if (page === "panduan") { showGuidePage(); return; }
  if (page === "prakata") { showPreface(); return; }
  const qId = params.get("id");
  if (!qId) return;
  const found = posts.find(p => p.id === qId && (user || (p.status || "published") === "published"));
  if (found) openBook(found);
  else {
    toast("Karya tidak tersedia atau butuh akses redaksi.");
    backToTOC(true);
  }
}
window.addEventListener("popstate", () => {
  if (!posts.length) return;
  const qId = new URLSearchParams(location.search).get("id");
  const page = new URLSearchParams(location.search).get("page");
  if (!qId && !page) { backToTOC(false); return; }
  syncFromUrl();
});

function buildChapters(items) {
  const map = new Map();
  const sorted = [...items].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  for (const p of sorted) {
    const ch = (p.chapter || "Jilid I").trim();
    if (!map.has(ch)) map.set(ch, []);
    map.get(ch).push(p);
  }
  return [...map.entries()].map(([name, subs], idx) => ({
    name, roman: toRoman(idx + 1),
    subs: subs.map((s, sIdx) => ({ ...s, code: `${idx + 1}.${sIdx + 1}` }))
  }));
}

function renderTOC() {
  const bm = getBM();
  const visible = posts.filter(p => {
    const st = p.status || "published";
    if (catFilter === "Tinjauan") return !!user && st === "review";
    if (!user && st !== "published") return false;
    const okCat = catFilter === "Semua" ? true : catFilter === "Penanda" ? bm.includes(p.id) : p.category === catFilter;
    const okSearch = !searchTerm
      || (p.title || "").toLowerCase().includes(searchTerm)
      || (p.author || "").toLowerCase().includes(searchTerm)
      || (p.instagram || "").toLowerCase().includes(searchTerm)
      || (p.chapter || "").toLowerCase().includes(searchTerm)
      || (p.content || "").toLowerCase().includes(searchTerm);
    return okCat && okSearch;
  });

  const chapters = buildChapters(visible);
  flatList = chapters.flatMap(c => c.subs);

  const contBtn = document.getElementById("btn-continue");
  const lastPost = posts.find(p => p.id === lastId && (user || (p.status || "published") === "published"));
  contBtn.classList.toggle("hidden", !lastPost);
  contBtn.onclick = () => lastPost && openBook(lastPost);

  const list = document.getElementById("toc-list");
  if (!chapters.length) {
    list.innerHTML = `<div class="editorial-box"><blockquote>Belum ada karya pada bagian ini.</blockquote></div>`;
    return;
  }

  list.innerHTML = chapters.map(ch => {
    const isCollapsed = !!collapsedChapters[ch.name];
    const overQuota = ch.subs.length > CHAPTER_QUOTA;
    return `
      <div class="chapter-box">
        <div class="chapter-head" data-ch="${esc(ch.name)}">
          <div>
            <div class="eyebrow">Bab ${ch.roman}</div>
            <div class="chapter-title">${esc(ch.name)}</div>
          </div>
          <div class="chapter-count">${ch.subs.length}/${CHAPTER_QUOTA} sub-bab ${overQuota ? "• Penuh+" : ""} ${isCollapsed ? "▸" : "▾"}</div>
        </div>
        <div class="${isCollapsed ? "hidden" : ""}">
          ${ch.subs.map(s => {
            const ig = normIg(s.instagram);
            const isReview = (s.status || "published") === "review";
            return `
              <div class="sub-row" data-id="${s.id}">
                <div class="sub-no">${s.code}</div>
                <div>
                  <div class="sub-title">${esc(s.title || "Tanpa Judul")} ${s.pinned ? `<span class="pill">Pin</span>` : ""} ${isReview ? `<span class="pill review">Tinjauan</span>` : ""}</div>
                  <div class="sub-meta">
                    <span>${esc(s.author || "Anonim")}</span>
                    ${ig ? `<a class="ig-link" href="https://instagram.com/${esc(ig)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">@${esc(ig)}</a>` : ""}
                    <span>• ${esc(s.category || "Tulisan")}</span>
                    <span>👁 ${s.views || 0}</span>
                    <span>↗ ${s.shares || 0}</span>
                  </div>
                </div>
                <div style="display:flex; align-items:center; gap:6px;">
                  ${s.mediaUrl && s.mediaType === "image" ? `<img class="toc-thumb" src="${esc(s.mediaUrl)}" alt="">` : ""}
                  ${user ? `
                    <div class="menu-wrap">
                      <button class="ghost btn-dots" data-id="${s.id}">•••</button>
                      <div class="menu-pop ${openMenuId === s.id ? "" : "hidden"}">
                        <button class="act-status" data-id="${s.id}">${isReview ? "Terbitkan" : "Tarik ke Tinjauan"}</button>
                        <button class="act-edit" data-id="${s.id}">Edit</button>
                        <button class="act-pin" data-id="${s.id}">${s.pinned ? "Lepas Pin" : "Sematkan"}</button>
                        <button class="act-del" data-id="${s.id}" style="color:#b91c1c;">Hapus</button>
                      </div>
                    </div>
                  ` : ""}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }).join("");

  list.querySelectorAll(".chapter-head").forEach(h => {
    h.onclick = () => {
      const k = h.dataset.ch;
      collapsedChapters[k] = !collapsedChapters[k];
      localStorage.setItem("aa-collapsed", JSON.stringify(collapsedChapters));
      renderTOC();
    };
  });
  list.querySelectorAll(".sub-row").forEach(row => {
    row.onclick = (e) => {
      if (e.target.closest(".menu-wrap")) return;
      const p = posts.find(x => x.id === row.dataset.id);
      if (p) openBook(p);
    };
  });
  list.querySelectorAll(".btn-dots").forEach(b => b.onclick = (e) => {
    e.stopPropagation(); openMenuId = openMenuId === b.dataset.id ? null : b.dataset.id; renderTOC();
  });
  list.querySelectorAll(".act-status").forEach(b => b.onclick = async () => {
    const p = posts.find(x => x.id === b.dataset.id);
    const next = (p.status || "published") === "review" ? "published" : "review";
    try { await updateDoc(doc(db, "posts", p.id), { status: next }); toast(next === "published" ? "Diterbitkan." : "Dipindah ke tinjauan."); }
    catch (e) { toast(e.message); }
  });
  list.querySelectorAll(".act-edit").forEach(b => b.onclick = () => startEdit(posts.find(x => x.id === b.dataset.id)));
  list.querySelectorAll(".act-pin").forEach(b => b.onclick = async () => {
    const p = posts.find(x => x.id === b.dataset.id);
    try { await updateDoc(doc(db, "posts", p.id), { pinned: !p.pinned }); } catch (e) { toast(e.message); }
  });
  list.querySelectorAll(".act-del").forEach(b => b.onclick = async () => {
    if (!confirm("Hapus karya ini?")) return;
    try { await deleteDoc(doc(db, "posts", b.dataset.id)); toast("Dihapus."); } catch (e) { toast(e.message); }
  });
}

function startEdit(p) {
  if (!p) return;
  editingId = p.id; uploadedMedia = { url: p.mediaUrl || "", type: p.mediaType || "" };
  document.getElementById("editor-heading").textContent = "Edit Karya";
  document.getElementById("btn-cancel-edit").classList.remove("hidden");
  document.getElementById("post-author").value = p.author || "";
  document.getElementById("post-ig").value = p.instagram || "";
  chapterModeEl.value = "custom"; chapterInputEl.classList.remove("hidden");
  chapterInputEl.value = p.chapter || "";
  document.getElementById("post-cat").value = p.category || "Puisi";
  document.getElementById("post-status").value = p.status || "published";
  document.getElementById("post-title").value = p.title || "";
  document.getElementById("post-body").value = p.content || "";
  document.getElementById("post-pinned").checked = !!p.pinned;
  editorPanel.classList.remove("hidden");
  editorPanel.scrollIntoView({ behavior: "smooth" });
}
document.getElementById("btn-cancel-edit").onclick = () => {
  editingId = null; document.getElementById("btn-cancel-edit").classList.add("hidden");
  document.getElementById("editor-heading").textContent = "Kurasi & Terbitkan Karya";
};

function syncReaderMenu() {
  const wrap = document.getElementById("reader-menu-wrap");
  if (!user || !currentPost) { wrap.classList.add("hidden"); return; }
  const isReview = (currentPost.status || "published") === "review";
  wrap.classList.remove("hidden");
  wrap.innerHTML = `
    <button class="ghost" id="r-dots">•••</button>
    <div class="menu-pop ${openMenuId === "reader" ? "" : "hidden"}">
      <button id="r-status">${isReview ? "Terbitkan" : "Tarik ke Tinjauan"}</button>
      <button id="r-edit">Edit</button>
      <button id="r-pin">${currentPost.pinned ? "Lepas Pin" : "Sematkan"}</button>
      <button id="r-del" style="color:#b91c1c;">Hapus</button>
    </div>
  `;
  document.getElementById("r-dots").onclick = (e) => { e.stopPropagation(); openMenuId = openMenuId === "reader" ? null : "reader"; syncReaderMenu(); };
  document.getElementById("r-status").onclick = async () => {
    try { await updateDoc(doc(db, "posts", currentPost.id), { status: isReview ? "published" : "review" }); } catch (e) { toast(e.message); }
  };
  document.getElementById("r-edit").onclick = () => startEdit(currentPost);
  document.getElementById("r-pin").onclick = async () => {
    try { await updateDoc(doc(db, "posts", currentPost.id), { pinned: !currentPost.pinned }); } catch (e) { toast(e.message); }
  };
  document.getElementById("r-del").onclick = async () => {
    if (!confirm("Hapus karya ini?")) return;
    try { await deleteDoc(doc(db, "posts", currentPost.id)); backToTOC(); } catch (e) { toast(e.message); }
  };
}

const drawerEl = document.getElementById("comment-drawer");
const openCommentDrawer = () => {
  if (!currentPost) return;
  document.getElementById("drawer-post-title").textContent = currentPost.title || "Tanpa Judul";
  drawerEl.classList.remove("hidden");
  drawerEl.setAttribute("aria-hidden", "false");
  document.body.classList.add("drawer-open");
};
const closeCommentDrawer = () => {
  drawerEl.classList.add("hidden");
  drawerEl.setAttribute("aria-hidden", "true");
  document.body.classList.remove("drawer-open");
  replyTarget = null;
  document.getElementById("reply-bar").classList.add("hidden");
};
document.getElementById("btn-open-comments").onclick = openCommentDrawer;
document.getElementById("btn-close-drawer").onclick = closeCommentDrawer;
drawerEl.onclick = (e) => { if (e.target === drawerEl) closeCommentDrawer(); };
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !drawerEl.classList.contains("hidden")) closeCommentDrawer();
});
document.getElementById("cancel-reply").onclick = () => { replyTarget = null; document.getElementById("reply-bar").classList.add("hidden"); };

document.getElementById("c-send").onclick = async () => {
  if (!currentPost) return;
  const name = document.getElementById("c-name").value.trim();
  const text = document.getElementById("c-text").value.trim();
  if (!name || !text) return toast("Isi nama dan komentar.");
  try {
    await addDoc(collection(db, "posts", currentPost.id, "comments"), {
      name, text, parentId: replyTarget?.id || null, replyTo: replyTarget?.name || "",
      isAuthor: !!user, createdAt: serverTimestamp()
    });
    document.getElementById("c-text").value = "";
    replyTarget = null; document.getElementById("reply-bar").classList.add("hidden");
  } catch (e) { toast(e.message); }
};

async function openBook(post) {
  closeCommentDrawer();
  currentPost = post; replyTarget = null; initialComments = false;
  localStorage.setItem("aa-last-post", post.id);
  history.pushState({ id: post.id }, "", `?id=${post.id}`);

  document.getElementById("toc-list").classList.add("hidden");
  document.getElementById("toc-bar").classList.add("hidden");
  document.getElementById("book-pane").classList.remove("hidden");
  document.getElementById("reader-actions").classList.remove("hidden");
  syncReaderMenu();
  window.scrollTo({ top: 0, behavior: "smooth" });

  const seenKey = "aa-seen-" + post.id;
  if (!sessionStorage.getItem(seenKey)) {
    sessionStorage.setItem(seenKey, "1");
    try { await updateDoc(doc(db, "posts", post.id), { views: increment(1) }); } catch {}
  }

  const bmBtn = document.getElementById("btn-bookmark");
  const syncBM = () => {
    const saved = getBM().includes(post.id);
    bmBtn.textContent = saved ? "★ Ditandai" : "Tandai";
    bmBtn.classList.toggle("primary", saved);
  };
  syncBM();
  bmBtn.onclick = () => {
    const list = getBM();
    const next = list.includes(post.id) ? list.filter(x => x !== post.id) : [...list, post.id];
    localStorage.setItem("aa-bm", JSON.stringify(next)); syncBM();
  };

  const idx = flatList.findIndex(x => x.id === post.id);
  const prev = idx > 0 ? flatList[idx - 1] : null;
  const next = idx >= 0 && idx < flatList.length - 1 ? flatList[idx + 1] : null;

  const ig = normIg(post.instagram);
  const mediaHtml = post.mediaUrl
    ? `<div class="media-frame">${post.mediaType === "video"
      ? `<video src="${esc(post.mediaUrl)}" controls></video>`
      : `<img src="${esc(post.mediaUrl)}" crossorigin="anonymous" alt="">`}</div>`
    : "";

  const noteKey = "aa-note-" + post.id;
  const savedNote = localStorage.getItem(noteKey) || "";

  document.getElementById("book-spread").innerHTML = `
    <div class="eyebrow">${esc(post.chapter || "Bab")} • ${esc(post.category || "Tulisan")}</div>
    <h1 class="book-title">${esc(post.title || "Tanpa Judul")}</h1>
    <div class="byline">
      <span>Oleh <strong>${esc(post.author || "Anonim")}</strong></span>
      ${ig ? `<a class="ig-link" href="https://instagram.com/${esc(ig)}" target="_blank" rel="noopener">@${esc(ig)}</a>` : ""}
      <span>• ${timeAgo(post.createdAt)} • 👁 ${post.views || 0} • ↗ <span id="s-count">${post.shares || 0}</span></span>
    </div>
    ${mediaHtml}
    <div class="book-body">${esc(post.content)}</div>
    <div class="margin-note">
      <div class="eyebrow" style="margin-bottom:6px;">Catatan Pinggir</div>
      <textarea id="margin-input" style="min-height:66px; margin-bottom:0;" placeholder="Tulis catatan...">${esc(savedNote)}</textarea>
    </div>
    <div class="pager">
      <button id="prev-chap" ${prev ? "" : "disabled"}>← Sebelumnya</button>
      <button id="next-chap" ${next ? "" : "disabled"}>Berikutnya →</button>
    </div>
  `;

  document.getElementById("margin-input").oninput = (e) => localStorage.setItem(noteKey, e.target.value);
  if (prev) document.getElementById("prev-chap").onclick = () => openBook(prev);
  if (next) document.getElementById("next-chap").onclick = () => openBook(next);
  document.getElementById("btn-share").onclick = () => openShare(post);

  document.getElementById("toolbar-c-count").textContent = "0";
  if (unsubComments) unsubComments();
  unsubComments = onSnapshot(query(collection(db, "posts", post.id, "comments"), orderBy("createdAt", "asc")), (snap) => {
    if (initialComments) {
      snap.docChanges().forEach(ch => {
        if (ch.type === "added") {
          const c = ch.doc.data();
          pushNotif({ postId: post.id, title: c.replyTo ? `${c.name} balas @${c.replyTo}` : `Komentar ${c.name}`, preview: (c.text || "").slice(0, 60), ts: Date.now(), read: false });
        }
      });
    }
    initialComments = true;
    comments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    document.getElementById("toolbar-c-count").textContent = String(comments.length);
    renderComments();
  });
}

function renderComments() {
  const tree = document.getElementById("c-tree"); if (!tree || !currentPost) return;
  const map = {}; comments.forEach(c => (map[c.parentId || "root"] ||= []).push(c));
  const draw = (c) => `
    <div class="comment">
      <div style="font-size:0.8rem;"><strong>${esc(c.name)}</strong>${c.isAuthor ? `<span class="pill">Redaksi</span>` : ""} <span style="color:var(--muted);">${timeAgo(c.createdAt)}</span></div>
      <p style="margin:6px 0; white-space:pre-wrap; font-size:0.88rem;">${c.replyTo ? `<span class="mention">@${esc(c.replyTo)}</span> ` : ""}${esc(c.text)}</p>
      <button class="ghost r-btn" data-id="${c.id}" data-name="${esc(c.name)}">Balas</button>
      ${user ? `<button class="ghost d-btn" data-id="${c.id}" style="color:#b91c1c;">Hapus</button>` : ""}
      ${(map[c.id] || []).length ? `<div class="replies">${map[c.id].map(draw).join("")}</div>` : ""}
    </div>`;
  tree.innerHTML = (map.root || []).length ? map.root.map(draw).join("") : `<p style="color:var(--muted); font-size:0.86rem;">Belum ada komentar.</p>`;
  tree.querySelectorAll(".r-btn").forEach(b => b.onclick = () => {
    replyTarget = { id: b.dataset.id, name: b.dataset.name };
    document.getElementById("reply-txt").textContent = `Membalas @${replyTarget.name}`;
    document.getElementById("reply-bar").classList.remove("hidden");
  });
  tree.querySelectorAll(".d-btn").forEach(b => b.onclick = async () => {
    try { await deleteDoc(doc(db, "posts", currentPost.id, "comments", b.dataset.id)); } catch (e) { toast(e.message); }
  });
}

const shareModal = document.getElementById("share-modal");
document.getElementById("btn-close-share").onclick = () => shareModal.classList.add("hidden");
const promoText = (post) => `Baca karya ${post.author || "penulis"} di Aksara-Aing:\n${location.origin}${location.pathname}?id=${post.id}`;

async function openShare(post) {
  shareModal.classList.remove("hidden");
  const recordShare = async () => { try { await updateDoc(doc(db, "posts", post.id), { shares: increment(1) }); } catch {} };
  document.getElementById("share-card").onclick = async () => {
    await recordShare();
    try {
      const blob = await buildShareCard(post);
      const file = new File([blob], "aksara-aing.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: promoText(post) });
      else { dlBlob(blob, "aksara-aing.png"); toast("Kartu tersimpan."); }
    } catch {
      navigator.clipboard?.writeText(promoText(post));
      toast("Gambar diblokir CORS; tautan disalin.");
    }
  };
  document.getElementById("share-dl").onclick = async () => {
    await recordShare();
    try { dlBlob(await buildShareCard(post), "aksara-aing.png"); toast("Kartu diunduh."); }
    catch { toast("Gagal membuat gambar kartu (CORS)."); }
  };
  document.getElementById("share-link").onclick = async () => { navigator.clipboard?.writeText(promoText(post)); await recordShare(); toast("Tautan disalin."); shareModal.classList.add("hidden"); };
}

function dlBlob(blob, name) {
  const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
}

async function buildShareCard(post) {
  const W = 1080, pad = 96, maxW = W - pad * 2;
  const tmp = document.createElement("canvas").getContext("2d");
  tmp.font = "italic 44px Georgia, serif";
  const bodyLines = measureLines(tmp, post.content || "", maxW);
  let img = null;
  if (post.mediaUrl && post.mediaType === "image") {
    img = await new Promise((res) => {
      const im = new Image(); im.crossOrigin = "anonymous";
      im.onload = () => res(im); im.onerror = () => res(null); im.src = post.mediaUrl;
    });
  }
  const imgH = img ? Math.min(540, (img.height / img.width) * maxW) : 0;
  const H = Math.max(1240, 360 + (img ? imgH + 56 : 0) + bodyLines.length * 66 + 250);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  const dark = document.documentElement.getAttribute("data-mood") === "night";
  ctx.fillStyle = dark ? "#181412" : "#f6f0e5"; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = dark ? "#4a3d33" : "#d6c8b4"; ctx.lineWidth = 4; ctx.strokeRect(48, 48, W - 96, H - 96);

  ctx.fillStyle = dark ? "#e08a67" : "#a64b2a"; ctx.font = "bold 30px 'Plus Jakarta Sans', sans-serif";
  ctx.fillText(`${(post.chapter || "Bab")} • ${(post.category || "")}`.toUpperCase(), pad, 150);

  ctx.fillStyle = dark ? "#f1e9dc" : "#231d18"; ctx.font = "bold 66px Georgia, serif";
  let y = drawLines(ctx, measureLines(ctx, post.title || "Tanpa Judul", maxW), pad, 232, 82);

  if (img) {
    try { y += 22; ctx.drawImage(img, pad, y, maxW, imgH); y += imgH + 46; }
    catch { y += 26; }
  } else { y += 26; }

  ctx.fillStyle = dark ? "#e4dcd0" : "#352d26"; ctx.font = "italic 44px Georgia, serif";
  drawLines(ctx, bodyLines, pad, y + 20, 66);

  const authorName = (post.author || "Anonim").trim();
  const ig = normIg(post.instagram);
  const authorLine = ig ? `${authorName}  •  @${ig}` : authorName;
  const footY = H - 140;

  ctx.strokeStyle = dark ? "#3b322b" : "#ded2c0";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(pad, footY - 38); ctx.lineTo(W - pad, footY - 38); ctx.stroke();

  ctx.fillStyle = dark ? "#f1e9dc" : "#231d18";
  ctx.font = "bold 38px Georgia, serif";
  ctx.fillText(authorLine, pad, footY);

  ctx.fillStyle = dark ? "#a6998b" : "#6f6257";
  ctx.font = "27px 'Plus Jakarta Sans', sans-serif";
  ctx.fillText("Baca lainnya di Aksara-Aing", pad, footY + 46);

  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error("Canvas tainted")), "image/png"));
}

function measureLines(ctx, text, maxW) {
  const out = [];
  for (const para of (text || "").split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(""); continue; }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = line + " " + words[i];
      if (ctx.measureText(test).width <= maxW) line = test;
      else { out.push(line); line = words[i]; }
    }
    out.push(line);
  }
  return out;
}
function drawLines(ctx, lines, x, y, lh) { for (const l of lines) { ctx.fillText(l, x, y); y += lh; } return y; }

function toRoman(n) {
  const map = [[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]];
  let out = "";
  for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
  return out || "I";
}

function backToTOC(updateUrl = true) {
  closeCommentDrawer();
  if (unsubComments) { unsubComments(); unsubComments = null; }
  currentPost = null;
  if (updateUrl) history.pushState({}, "", location.pathname);
  document.getElementById("book-pane").classList.add("hidden");
  document.getElementById("toc-list").classList.remove("hidden");
  document.getElementById("toc-bar").classList.remove("hidden");
  syncReaderMenu();
  renderTOC();
}
document.getElementById("btn-back").onclick = () => backToTOC(true);

function timeAgo(ts) {
  const ms = ts?.toMillis ? ts.toMillis() : (typeof ts === "number" ? ts : Date.now());
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 45) return "baru saja";
  const m = Math.floor(s / 60); if (m < 60) return `${m} mnt lalu`;
  const j = Math.floor(m / 60); if (j < 24) return `${j} jam lalu`;
  const h = Math.floor(j / 24); if (h < 7) return `${h} hr lalu`;
  return new Date(ms).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}
function esc(s) { return (s || "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m])); }
