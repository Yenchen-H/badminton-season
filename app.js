// =====================================================
// 羽球團賽季管理系統 app.js
// 步驟 4：畫面框架、分頁切換、管理員登入、成員管理
// 步驟 5：場次（標題、日期）、出席勾選、智慧分組、各場地分開排賽、輸入比分
//        頭像（上傳照片或文字頭像）、今日上場次數徽章、響應式版面
// 步驟 6：賽季管理、排行榜、歷史紀錄、管理員修改／刪除比分
// 步驟 7：個人分析（數字卡片、積分走勢、最近戰績、最佳搭檔、對手分析）
// 步驟 8：AI 戰報（Tool Use 查數據 → 撰寫 → Reflection 核對）、賽季回顧
// 使用者回饋：今天沒有場次時顯示「開始今天的場次」、出席搜尋、帶入上次、常來排前面、
//            任何人可臨時加人（臨時球友不列入賽季排名，管理員可轉為正式成員）
// =====================================================

// ---------- 1. 載入 Firebase ----------
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, writeBatch, getDoc, setDoc,
  onSnapshot, query, orderBy, where, serverTimestamp, deleteField
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCN_m4GOq1x_UGmUU60kjHDz1HlWOfaAYI",
  authDomain: "badminton-season.firebaseapp.com",
  projectId: "badminton-season",
  storageBucket: "badminton-season.firebasestorage.app",
  messagingSenderId: "122101458278",
  appId: "1:122101458278:web:7fe91a032e5fa9b9eb94a7"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

// ---------- 2. 小工具 ----------
// $ 是「用 id 找元素」的簡寫，少打很多字
const $ = (id) => document.getElementById(id);

const COURT_NAMES = ["A", "B"];
const weekday = ["日", "一", "二", "三", "四", "五", "六"];

// 今天的日期字串，例如 "2026-12-11"（用使用者裝置的當地時間）
function todayStr() {
  return new Date().toLocaleDateString("sv-SE");
}

// "2026-12-11" → "12/11 週四"
function dateLabel(dateString) {
  const [y, m, d] = dateString.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return `${m}/${d} 週${weekday[dt.getDay()]}`;
}

// ---------- 3. 全站共用的資料 ----------
const state = {
  members: [],          // 所有成員（包含已刪除的）
  user: null,           // 目前登入的管理員，沒登入就是 null
  sessions: [],         // 所有場次
  currentId: null,      // 目前正在看的場次 ID
  pinned: false,        // 使用者是否手動選了某個場次
  allMatches: [],       // 所有場次的所有比賽
  matches: [],          // 目前場次的所有比賽
  seasons: [],          // 所有賽季
  rankSeason: null,     // 排行榜正在看的賽季 ID（"all" 代表全部）
  historyId: null,      // 歷史頁正在看的場次 ID
  mode: "view",         // "view" 看比賽、"new" 新增場次、"edit" 編輯場次
  selected: new Set()   // 出席勾選畫面中，目前被選取的人
};

function currentSession() {
  return state.sessions.find((s) => s.id === state.currentId) || null;
}

// ---------- 4. 前台：分頁切換 ----------
const viewTitles = { today: "今日", rank: "排行榜", analysis: "個人分析", report: "AI 戰報", history: "歷史紀錄" };

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const name = btn.dataset.view;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("hidden", v.id !== "view-" + name));
    $("pageTitle").textContent = viewTitles[name];
    $("pageSub").textContent = name === "today" ? todaySub() : dateLabel(todayStr());
  });
});

// ---------- 5. 後台：分段切換（成員／賽季／AI 設定） ----------
document.querySelectorAll("[data-admin]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const name = btn.dataset.admin;
    document.querySelectorAll("[data-admin]").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".admin-view").forEach((v) => v.classList.toggle("hidden", v.id !== "admin-" + name));
  });
});

// ---------- 6. 齒輪按鈕：已登入就進後台，沒登入就跳出登入視窗 ----------
$("gearBtn").addEventListener("click", () => {
  if (state.user) {
    showAdmin(true);
  } else {
    $("loginModal").classList.remove("hidden");
    $("email").focus();
  }
});

$("cancelLoginBtn").addEventListener("click", () => {
  $("loginModal").classList.add("hidden");
  $("loginMsg").textContent = "";
});

$("backBtn").addEventListener("click", () => showAdmin(false));

function showAdmin(show) {
  $("adminApp").classList.toggle("hidden", !show);
  $("frontApp").classList.toggle("hidden", show);
}

// ---------- 7. 登入／登出 ----------
async function doLogin() {
  const email = $("email").value.trim();
  const password = $("password").value;
  if (!email || !password) {
    $("loginMsg").textContent = "請輸入 Email 和密碼";
    return;
  }
  try {
    await signInWithEmailAndPassword(auth, email, password);
    $("loginModal").classList.add("hidden");
    $("password").value = "";
    $("loginMsg").textContent = "";
    showAdmin(true);
  } catch (err) {
    $("loginMsg").textContent = "登入失敗，請確認帳號密碼";
    console.error(err.code);
  }
}

$("loginBtn").addEventListener("click", doLogin);
$("password").addEventListener("keydown", (e) => {
  if (e.key === "Enter") doLogin();
});

$("logoutBtn").addEventListener("click", async () => {
  await signOut(auth);
  showAdmin(false);
});

onAuthStateChanged(auth, (user) => {
  state.user = user;
  $("adminEmail").textContent = user ? user.email : "";
  if (!user) showAdmin(false);
  renderToday();
  renderHistory();
  loadAiConfig();
});

// =====================================================
// 頭像
// =====================================================

// 沒有照片的人，用 ID 算出一個固定的底色（同一個人每次都是同一個顏色）
const AVATAR_COLORS = ["#7F77DD", "#D4537E", "#1D9E75", "#378ADD", "#D85A30", "#BA7517", "#639922", "#534AB7", "#993C1D", "#0F6E56"];

function colorOf(id) {
  let sum = 0;
  for (const ch of id) sum += ch.charCodeAt(0);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

function memberOf(id) {
  return state.members.find((m) => m.id === id);
}

function nameOf(id) {
  const m = memberOf(id);
  return m ? m.name : "（已刪除）";
}

// 產生一個頭像元素；badge 是右下角的數字（不需要就傳 null）
function avatarEl(id, size = 32, badge = null) {
  const m = memberOf(id);
  const el = document.createElement("span");
  el.className = "avatar";
  el.style.width = el.style.height = size + "px";
  el.style.fontSize = Math.round(size * 0.42) + "px";

  if (m && m.photo) {
    const img = document.createElement("img");
    img.src = m.photo;
    img.alt = m.name;
    el.appendChild(img);
  } else {
    el.style.background = colorOf(id);
    el.textContent = m ? Array.from(m.name)[0].toUpperCase() : "?";
  }

  if (badge !== null) {
    const b = document.createElement("span");
    b.className = "badge mono";
    b.textContent = badge;
    el.appendChild(b);
  }
  return el;
}

// 把使用者選的照片：裁成正方形 → 縮成 128×128 → 壓縮成 JPEG 文字
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 128;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) / 2;
      canvas.getContext("2d").drawImage(img, sx, sy, side, side, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// =====================================================
// 後台：成員管理
// =====================================================

const membersQuery = query(collection(db, "members"), orderBy("createdAt"));

onSnapshot(membersQuery, (snapshot) => {
  state.members = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  renderAdminMembers();
  renderAll();
});

function activeMembers() {
  return state.members.filter((m) => m.active);
}

// 臨時球友：球友在場邊新增的人，不列入賽季排名
function isGuest(id) {
  const m = memberOf(id);
  return !!(m && m.guest);
}
const notGuest = (r) => !isGuest(r.id);

async function addMember() {
  const input = $("newName");
  const name = input.value.trim();
  if (name === "") return;
  if (activeMembers().some((m) => m.name === name)) {
    alert(`「${name}」已經在名單裡了`);
    return;
  }
  try {
    await addDoc(collection(db, "members"), {
      name: name,
      active: true,
      createdAt: serverTimestamp()
    });
    input.value = "";
    input.focus();
  } catch (err) {
    alert("新增失敗：" + err.code);
  }
}

$("addBtn").addEventListener("click", addMember);
$("newName").addEventListener("keydown", (e) => {
  if (e.key === "Enter") addMember();
});

async function renameMember(id, newName) {
  newName = newName.trim();
  if (newName === "") return;
  try {
    await updateDoc(doc(db, "members", id), { name: newName });
  } catch (err) {
    alert("修改失敗：" + err.code);
  }
}

async function removeMember(id, name) {
  if (!confirm(`確定要刪除「${name}」嗎？\n（過去的比賽紀錄會保留）`)) return;
  try {
    await updateDoc(doc(db, "members", id), { active: false });
  } catch (err) {
    alert("刪除失敗：" + err.code);
  }
}

// 上傳頭像：用一個隱藏的檔案選擇框
const photoInput = document.createElement("input");
photoInput.type = "file";
photoInput.accept = "image/*";
let photoTargetId = null;

photoInput.addEventListener("change", async () => {
  const file = photoInput.files[0];
  photoInput.value = "";
  if (!file || !photoTargetId) return;
  try {
    const dataUrl = await resizeImage(file);
    await updateDoc(doc(db, "members", photoTargetId), { photo: dataUrl });
  } catch (err) {
    alert("頭像上傳失敗：" + (err.code || err));
  }
});

// =====================================================
// 成員照片：一鍵移除（保護隱私）與從備份還原
// 照片以文字（dataURL）存在 members 文件裡，任何人都讀得到，
// 所以只把畫面上的照片藏起來不夠，要真的從資料庫刪掉。
// =====================================================

function membersWithPhoto() {
  return state.members.filter((m) => typeof m.photo === "string" && m.photo);
}

function renderPhotoInfo() {
  const n = membersWithPhoto().length;
  $("photoInfo").textContent = n ? `目前有 ${n} 位成員有照片` : "目前沒有成員上傳照片";
  $("photoRemoveBtn").disabled = n === 0;
}

// 把資料存成檔案，下載到使用者的電腦
function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("photoRemoveBtn").addEventListener("click", async () => {
  const list = membersWithPhoto();
  if (list.length === 0) return;
  if (!confirm(`要移除 ${list.length} 位成員的照片嗎？\n\n會先下載一份照片備份到你的電腦，移除後所有人都會改顯示文字頭像。`)) return;

  // 1. 先下載備份
  const photos = {};
  list.forEach((m) => { photos[m.id] = { name: m.name, photo: m.photo }; });
  const stamp = todayStr().replaceAll("-", "");
  downloadJson({ type: "badminton-season-photos", version: 1, exportedAt: new Date().toISOString(), photos },
    `羽球團_成員照片備份_${stamp}.json`);

  // 2. 再從資料庫刪掉 photo 欄位
  try {
    const batch = writeBatch(db);
    list.forEach((m) => batch.update(doc(db, "members", m.id), { photo: deleteField() }));
    await batch.commit();
    alert(`已移除 ${list.length} 位成員的照片。\n備份檔已下載，請妥善保存（裡面有照片）。`);
  } catch (err) {
    alert("移除失敗：" + (err.code || err));
  }
});

const photoRestoreInput = document.createElement("input");
photoRestoreInput.type = "file";
photoRestoreInput.accept = ".json,application/json";

$("photoRestoreBtn").addEventListener("click", () => photoRestoreInput.click());

photoRestoreInput.addEventListener("change", async () => {
  const file = photoRestoreInput.files[0];
  photoRestoreInput.value = "";
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    alert("這不是正確的備份檔");
    return;
  }
  if (!data || data.type !== "badminton-season-photos" || typeof data.photos !== "object") {
    alert("這不是成員照片的備份檔");
    return;
  }
  // 只還原：成員還存在、而且內容確實是圖片的資料
  const items = Object.entries(data.photos).filter(([id, v]) =>
    memberOf(id) && v && typeof v.photo === "string" && v.photo.startsWith("data:image/"));
  if (items.length === 0) {
    alert("備份檔裡沒有可以還原的照片");
    return;
  }
  if (!confirm(`要還原 ${items.length} 位成員的照片嗎？`)) return;
  try {
    const batch = writeBatch(db);
    items.forEach(([id, v]) => batch.update(doc(db, "members", id), { photo: v.photo }));
    await batch.commit();
    alert(`已還原 ${items.length} 位成員的照片`);
  } catch (err) {
    alert("還原失敗：" + (err.code || err));
  }
});

function renderAdminMembers() {
  renderPhotoInfo();
  const list = $("memberList");
  const members = activeMembers();
  list.innerHTML = "";

  if (members.length === 0) {
    list.innerHTML = '<p class="hint">還沒有成員，從上方新增第一位吧</p>';
  }

  members.forEach((m) => {
    const row = document.createElement("div");
    row.className = "list-row";

    const left = document.createElement("div");
    left.className = "who";
    const av = avatarEl(m.id, 38);
    av.classList.add("clickable");
    av.title = "點一下更換頭像";
    av.addEventListener("click", () => {
      photoTargetId = m.id;
      photoInput.click();
    });
    const nameSpan = document.createElement("span");
    nameSpan.textContent = m.name;
    left.append(av, nameSpan);
    if (m.guest) {
      const tag = document.createElement("span");
      tag.className = "guest-tag";
      tag.textContent = "臨時";
      left.appendChild(tag);
    }

    const actions = document.createElement("div");
    actions.className = "actions";

    if (m.guest) {
      const promoteBtn = document.createElement("button");
      promoteBtn.className = "btn small";
      promoteBtn.textContent = "轉為正式";
      promoteBtn.addEventListener("click", async () => {
        if (!confirm(`把「${m.name}」轉為正式成員？\n他之前的比賽也會開始列入賽季排名。`)) return;
        try {
          await updateDoc(doc(db, "members", m.id), { guest: false });
        } catch (err) {
          alert("轉換失敗：" + err.code);
        }
      });
      actions.appendChild(promoteBtn);
    }

    const editBtn = document.createElement("button");
    editBtn.className = "icon-btn";
    editBtn.innerHTML = '<i class="ti ti-edit"></i>';
    editBtn.setAttribute("aria-label", "編輯");
    editBtn.addEventListener("click", () => startEdit(row, m));

    const delBtn = document.createElement("button");
    delBtn.className = "icon-btn del";
    delBtn.innerHTML = '<i class="ti ti-trash"></i>';
    delBtn.setAttribute("aria-label", "刪除");
    delBtn.addEventListener("click", () => removeMember(m.id, m.name));

    actions.append(editBtn, delBtn);
    row.append(left, actions);
    list.appendChild(row);
  });

  const guests = members.filter((m) => m.guest).length;
  $("memberCount").textContent = members.length;
  $("guestCount").textContent = guests ? `（其中臨時球友 ${guests} 位）` : "";
}

function startEdit(row, member) {
  row.innerHTML = "";
  const input = document.createElement("input");
  input.value = member.name;
  input.maxLength = 20;

  const saveBtn = document.createElement("button");
  saveBtn.className = "btn primary";
  saveBtn.textContent = "儲存";
  saveBtn.addEventListener("click", () => renameMember(member.id, input.value));

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") renameMember(member.id, input.value);
    if (e.key === "Escape") renderAdminMembers();
  });

  row.append(input, saveBtn);
  input.focus();
}

// =====================================================
// 場次
// =====================================================

// ---------- 場次：即時監聽 ----------
onSnapshot(collection(db, "sessions"), (snap) => {
  state.sessions = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((s) => s.title)                      // 舊版測試資料沒有標題，略過
    .sort((a, b) => (b.date.localeCompare(a.date)) || (b.seq - a.seq));

  // 沒有手動選過場次的話，自動顯示最新的一場
  if (!state.pinned || !currentSession()) {
    selectSession(state.sessions.length ? state.sessions[0].id : null, false);
  }
  if (state.mode === "view" && state.sessions.length === 0) state.mode = "new";
  renderAll();
});

// ---------- 比賽：一次監聽所有比賽，各頁面再自己篩選 ----------
onSnapshot(collection(db, "matches"), (snap) => {
  state.allMatches = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((m) => m.sessionId)                  // 舊版測試資料沒有場次，略過
    .sort((a, b) => a.seq - b.seq);
  refreshCurrentMatches();
  renderAll();
});

function matchesOf(sessionId) {
  return state.allMatches.filter((m) => m.sessionId === sessionId);
}

function refreshCurrentMatches() {
  state.matches = state.currentId ? matchesOf(state.currentId) : [];
}

// ---------- 場次：切換 ----------
function selectSession(id, pinned) {
  if (pinned !== undefined) state.pinned = pinned;
  state.currentId = id;
  refreshCurrentMatches();
}

$("sessionSelect").addEventListener("change", (e) => {
  const v = e.target.value;
  if (v === "__new") {
    openForm("new");
  } else {
    state.mode = "view";
    selectSession(v, true);
    renderToday();
  }
});

// ---------- 場次：新增／編輯表單 ----------
function defaultTitle(dateString) {
  return `${dateLabel(dateString)}例行賽`;
}

let titleTouched = false;   // 使用者是否自己改過標題

// 一打開網頁，先把表單填好今天的日期和預設標題
$("sessionDate").value = todayStr();
$("sessionTitle").value = defaultTitle(todayStr());

function openForm(mode) {
  state.mode = mode;
  $("pickSearch").value = "";
  const s = currentSession();
  state.courtChoice = mode === "edit" && s && s.courts ? s.courts : "auto";
  if (mode === "edit" && s) {
    $("sessionDate").value = s.date;
    $("sessionTitle").value = s.title;
    state.selected = new Set(s.attendees);
    titleTouched = true;
  } else {
    const d = todayStr();
    $("sessionDate").value = d;
    $("sessionTitle").value = defaultTitle(d);
    state.selected = new Set();
    titleTouched = false;
  }
  renderToday();
}

$("sessionDate").addEventListener("change", () => {
  if (!titleTouched && $("sessionDate").value) {
    $("sessionTitle").value = defaultTitle($("sessionDate").value);
  }
});
$("sessionTitle").addEventListener("input", () => { titleTouched = true; });

$("editAttendBtn").addEventListener("click", () => openForm("edit"));

$("cancelEditBtn").addEventListener("click", () => {
  state.mode = state.sessions.length ? "view" : "new";
  renderToday();
});

$("startBtn").addEventListener("click", async () => {
  const date = $("sessionDate").value;
  const title = $("sessionTitle").value.trim() || defaultTitle(date);
  const attendees = [...state.selected];

  if (!date) {
    alert("請選擇日期");
    return;
  }
  if (attendees.length < 4) {
    alert("至少需要 4 人才能開始");
    return;
  }

  try {
    if (state.mode === "edit" && currentSession()) {
      const batch = writeBatch(db);
      batch.update(doc(db, "sessions", state.currentId), {
        date, title, attendees,
        courts: state.courtChoice === "auto" ? null : state.courtChoice,
        updatedAt: serverTimestamp()
      });
      // 日期改了的話，這個場次的比賽日期也要一起改
      if (date !== currentSession().date) {
        state.matches.forEach((m) => batch.update(doc(db, "matches", m.id), { date }));
      }
      await batch.commit();
      state.mode = "view";
      renderToday();
    } else {
      const courtsSetting = state.courtChoice === "auto" ? null : state.courtChoice;
      const ref = await addDoc(collection(db, "sessions"), {
        date, title, attendees,
        courts: courtsSetting,
        seq: Date.now(),
        createdAt: serverTimestamp()
      });
      state.mode = "view";
      selectSession(ref.id, true);
      // 新場次：所有場地各排第一場
      const courts = COURT_NAMES.slice(0, courtsFor(attendees.length, state.courtChoice));
      await scheduleNext(courts, { id: ref.id, date, attendees });
    }
  } catch (err) {
    alert("儲存失敗：" + err.code);
  }
});

// =====================================================
// 智慧分組
// =====================================================

// 依出席人數決定場地數：4～9 人 1 個場地，10 人以上 2 個場地
function courtCount(n) {
  if (n < 4) return 0;
  return n >= 10 ? 2 : 1;
}

// 加上手動選擇：choice 是 "auto"、1 或 2
// 選 2 個場地但不到 8 人，湊不滿兩場，所以退回 1 個場地
function courtsFor(n, choice) {
  if (n < 4) return 0;
  if (choice === 1) return 1;
  if (choice === 2) return n >= 8 ? 2 : 1;
  return courtCount(n);
}

// 某個場次實際使用的場地數（舊場次沒有設定，就用自動）
function sessionCourts(s) {
  return courtsFor(activeAttendees(s).length, s.courts || "auto");
}

// 臨時沒來或先走的人：留在出席名單裡（打過的比賽照算），但之後不會再被排進比賽
function awayOf(s) {
  return new Set((s && s.away) || []);
}

// 還在場、可以排進比賽的人
function activeAttendees(s) {
  const away = awayOf(s);
  return s.attendees.filter((id) => !away.has(id));
}

state.courtChoice = "auto";

document.querySelectorAll("[data-courts]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const v = btn.dataset.courts;
    state.courtChoice = v === "auto" ? "auto" : Number(v);
    renderSetup();
  });
});

// 兩個人的搭檔代號：A 和 B、B 和 A 都會變成同一個代號
function pairKey(a, b) {
  return [a, b].sort().join("|");
}

// 洗牌：把陣列順序打亂（Fisher-Yates 洗牌法）
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function isFinished(m) {
  return m.scoreA !== null && m.scoreA !== undefined;
}

// 預排的下一場：已經排好組合，等這個場地目前的比賽打完才開始
function isQueued(m) {
  return !isFinished(m) && m.queued === true;
}

// 正在場上打的比賽
function isLive(m) {
  return !isFinished(m) && m.queued !== true;
}

// 統計目前場次每個人的上場次數、搭檔次數、勝場
// includeQueued：預排的下一場要不要算進去（排賽時要算，畫面上顯示時不算）
function sessionStats(includeQueued = false) {
  const plays = {};
  const partners = {};
  const wins = {};
  state.matches.forEach((m) => {
    if (!includeQueued && isQueued(m)) return;
    [...m.teamA, ...m.teamB].forEach((id) => {
      plays[id] = (plays[id] || 0) + 1;
    });
    [m.teamA, m.teamB].forEach((t) => {
      const k = pairKey(t[0], t[1]);
      partners[k] = (partners[k] || 0) + 1;
    });
    if (isFinished(m)) {
      const winner = m.scoreA > m.scoreB ? m.teamA : m.teamB;
      winner.forEach((id) => { wins[id] = (wins[id] || 0) + 1; });
    }
  });
  return { plays, partners, wins };
}

// 挑 4 個人：上場次數少的優先，次數一樣就隨機
function pickFour(available, plays) {
  return shuffle(available)
    .sort((a, b) => (plays[a] || 0) - (plays[b] || 0))
    .slice(0, 4);
}

// 4 個人有 3 種分隊方式，選「搭檔過最少次」的那一種
function bestPairing(four, partners) {
  const [p, q, r, s] = four;
  const options = shuffle([
    [[p, q], [r, s]],
    [[p, r], [q, s]],
    [[p, s], [q, r]]
  ]);
  let best = null;
  let bestCost = Infinity;
  options.forEach(([t1, t2]) => {
    const cost = (partners[pairKey(...t1)] || 0) + (partners[pairKey(...t2)] || 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = [t1, t2];
    }
  });
  return best;
}

// 幫指定的場地排下一場
// courts：要排的場地，例如 ["A"]；session：預設是目前場次
async function scheduleNext(courts, session = currentSession()) {
  if (!session) return;
  const unfinished = state.matches.filter((m) => !isFinished(m));
  const busy = new Set(unfinished.flatMap((m) => [...m.teamA, ...m.teamB]));
  const freeCourts = courts.filter((c) => !unfinished.some((m) => m.court === c));

  const { plays, partners } = sessionStats(true);
  if (session.closed) return;
  let available = activeAttendees(session).filter((id) => !busy.has(id));
  const newMatches = [];

  for (const court of freeCourts) {
    if (available.length < 4) break;
    const four = pickFour(available, plays);
    const [teamA, teamB] = bestPairing(four, partners);
    newMatches.push({ court, teamA, teamB });

    // 更新暫存統計，讓下一個場地也考慮到剛剛排的人
    four.forEach((id) => { plays[id] = (plays[id] || 0) + 1; });
    partners[pairKey(...teamA)] = (partners[pairKey(...teamA)] || 0) + 1;
    partners[pairKey(...teamB)] = (partners[pairKey(...teamB)] || 0) + 1;
    available = available.filter((id) => !four.includes(id));
  }

  if (newMatches.length === 0) {
    alert("目前可上場的人數不足 4 人，請等另一場打完");
    return;
  }

  try {
    for (let i = 0; i < newMatches.length; i++) {
      await addDoc(collection(db, "matches"), {
        sessionId: session.id,
        date: session.date,
        court: newMatches[i].court,
        teamA: newMatches[i].teamA,
        teamB: newMatches[i].teamB,
        scoreA: null,
        scoreB: null,
        seq: Date.now() + i,
        createdAt: serverTimestamp()
      });
    }
  } catch (err) {
    alert("分組失敗：" + err.code);
  }
}

// =====================================================
// 預排下一場：目前這場還在打，就先排好下一場的組合，讓大家有期待
// =====================================================

// 幫某個場地挑下一場的 4 個人
// 可以選的人：今天出席、而且不在「其他場地」進行中或預排的比賽裡
// （這個場地正在打的人可以排進下一場，交給上場次數去平衡）
function pickQueuedTeams(court, session, excludeMatchId = null) {
  const otherBusy = new Set(state.matches
    .filter((m) => !isFinished(m) && m.court !== court && m.id !== excludeMatchId)
    .flatMap((m) => [...m.teamA, ...m.teamB]));
  const available = activeAttendees(session).filter((id) => !otherBusy.has(id));
  if (available.length < 4) return null;
  // 統計時把「這場預排」本身排除，重抽才不會被自己影響
  const { plays, partners } = sessionStats(true);
  const old = state.matches.find((m) => m.id === excludeMatchId);
  if (old) {
    [...old.teamA, ...old.teamB].forEach((id) => { plays[id] -= 1; });
    partners[pairKey(...old.teamA)] -= 1;
    partners[pairKey(...old.teamB)] -= 1;
  }
  const four = pickFour(available, plays);
  return bestPairing(four, partners);
}

async function queueNext(court, session = currentSession()) {
  if (!session || session.closed) return;
  if (state.matches.some((m) => isQueued(m) && m.court === court)) return;
  const teams = pickQueuedTeams(court, session);
  if (!teams) {
    alert("可以排進下一場的人不足 4 人");
    return;
  }
  try {
    await addDoc(collection(db, "matches"), {
      sessionId: session.id,
      date: session.date,
      court,
      teamA: teams[0],
      teamB: teams[1],
      scoreA: null,
      scoreB: null,
      queued: true,
      seq: Date.now(),
      createdAt: serverTimestamp()
    });
  } catch (err) {
    alert("預排失敗：" + err.code);
  }
}

// 重新抽一次預排的組合
async function reshuffleQueued(match) {
  const teams = pickQueuedTeams(match.court, currentSession(), match.id);
  if (!teams) {
    alert("可以排進下一場的人不足 4 人");
    return;
  }
  try {
    await updateDoc(doc(db, "matches", match.id), { teamA: teams[0], teamB: teams[1] });
  } catch (err) {
    alert("重抽失敗：" + err.code);
  }
}

// 讓預排的那一場開始（目前這場打完或被取消時自動呼叫）
// doneId：剛打完或剛取消的那一場（畫面資料可能還沒更新，先把它排除）
async function promoteQueued(court, doneId = null) {
  const q = state.matches.find((m) => isQueued(m) && m.court === court);
  if (!q) return;
  if (state.matches.some((m) => isLive(m) && m.court === court && m.id !== doneId)) return;
  try {
    await updateDoc(doc(db, "matches", q.id), { queued: false, seq: Date.now() });
  } catch (err) {
    alert("開始下一場失敗：" + err.code);
  }
}

// =====================================================
// 比分
// =====================================================

async function saveScore(matchId, inputA, inputB, msgEl) {
  const a = parseInt(inputA.value, 10);
  const b = parseInt(inputB.value, 10);
  if (isNaN(a) || isNaN(b) || a < 0 || b < 0) {
    msgEl.textContent = "請輸入兩隊的分數";
    return;
  }
  if (a === b) {
    msgEl.textContent = "比分不能相同";
    return;
  }
  try {
    await updateDoc(doc(db, "matches", matchId), {
      scoreA: a,
      scoreB: b,
      finishedAt: serverTimestamp()
    });
  } catch (err) {
    msgEl.textContent = "儲存失敗：" + err.code;
    return;
  }
  // 這個場地有預排的下一場，就直接開始
  const m = state.matches.find((x) => x.id === matchId);
  if (m) await promoteQueued(m.court, matchId);
}

// 管理員可以取消還沒打的比賽（例如分錯組）
async function cancelMatch(matchId) {
  const m = state.matches.find((x) => x.id === matchId);
  const msg = m && isQueued(m) ? "確定要取消預排的下一場嗎？" : "確定要取消這場比賽嗎？";
  if (!confirm(msg)) return;
  try {
    await deleteDoc(doc(db, "matches", matchId));
  } catch (err) {
    alert("取消失敗：" + err.code);
    return;
  }
  // 取消的是正在打的比賽，就讓預排的下一場開始
  if (m && !isQueued(m)) await promoteQueued(m.court, matchId);
}

// =====================================================
// 調整對戰組合（臨時異動：換搭檔、換對手、換人）
// 任何人都能調整還沒打完的比賽；規則本來就允許任何人修改 matches
// =====================================================

const adj = { matchId: null, court: null, teamA: [], teamB: [], sel: null };

function openAdjust(match) {
  adj.matchId = match.id;
  adj.court = match.court;
  adj.teamA = [...match.teamA];
  adj.teamB = [...match.teamB];
  adj.sel = null;
  $("adjTitle").textContent = isQueued(match)
    ? `調整 ${match.court} 場下一場的組合`
    : `調整 ${match.court} 場的對戰組合`;
  $("adjMsg").textContent = "";
  renderAdjust();
  $("adjustModal").classList.remove("hidden");
}

function closeAdjust() {
  adj.matchId = null;
  $("adjustModal").classList.add("hidden");
}

// 休息中、可以換上場的人：今天出席，而且不在這場、也不在別的進行中比賽
function adjBenchIds() {
  const s = currentSession();
  if (!s) return [];
  const inThis = new Set([...adj.teamA, ...adj.teamB]);
  const busyOther = new Set(state.matches
    .filter((m) => !isFinished(m) && m.court !== adj.court)
    .flatMap((m) => [...m.teamA, ...m.teamB]));
  return activeAttendees(s).filter((id) => !inThis.has(id) && !busyOther.has(id));
}

function renderAdjust() {
  const { plays } = sessionStats();
  const four = [...adj.teamA, ...adj.teamB];
  // 休息名單只列「正在場上」以外的人，所以這裡另外標出誰已經排進預排
  const [p, q, r, t] = four;
  const nowKey = (a, b) => [pairKey(...a), pairKey(...b)].sort().join("|");
  const current = nowKey(adj.teamA, adj.teamB);

  // 1. 這 4 個人的 3 種分隊方式
  const pairsBox = $("adjPairs");
  pairsBox.innerHTML = "";
  [[[p, q], [r, t]], [[p, r], [q, t]], [[p, t], [q, r]]].forEach(([a, b]) => {
    const btn = document.createElement("button");
    btn.className = "adj-pair" + (nowKey(a, b) === current ? " on" : "");
    btn.textContent = `${nameOf(a[0])}＋${nameOf(a[1])}　vs　${nameOf(b[0])}＋${nameOf(b[1])}`;
    btn.addEventListener("click", () => {
      adj.teamA = a;
      adj.teamB = b;
      adj.sel = null;
      renderAdjust();
    });
    pairsBox.appendChild(btn);
  });

  // 2. 場上的 4 個位置：點一下選取；再點另一個場上的人＝兩人交換位置
  [["adjTeamA", "teamA"], ["adjTeamB", "teamB"]].forEach(([boxId, team]) => {
    const box = $(boxId);
    box.innerHTML = "";
    adj[team].forEach((id, i) => {
      const slot = document.createElement("button");
      const isSel = adj.sel && adj.sel.team === team && adj.sel.i === i;
      slot.className = "adj-slot" + (isSel ? " sel" : "");
      const name = document.createElement("span");
      name.textContent = nameOf(id);
      slot.append(avatarEl(id, 28, plays[id] || 0), name);
      slot.addEventListener("click", () => {
        if (!adj.sel) {
          adj.sel = { team, i };
        } else if (isSel) {
          adj.sel = null;
        } else {
          const a = adj[adj.sel.team][adj.sel.i];
          adj[adj.sel.team][adj.sel.i] = id;
          adj[team][i] = a;
          adj.sel = null;
        }
        renderAdjust();
      });
      box.appendChild(slot);
    });
  });

  // 3. 休息中的人：先選場上的人，再點這裡＝換人
  const bench = $("adjBench");
  bench.innerHTML = "";
  bench.classList.toggle("pick", !!adj.sel);
  const ids = adjBenchIds().sort((a, b) => (plays[a] || 0) - (plays[b] || 0));
  if (ids.length === 0) {
    bench.innerHTML = '<span class="empty">目前沒有休息中的人可以換</span>';
  }
  ids.forEach((id) => {
    const item = document.createElement("button");
    item.className = "rest-item";
    const name = document.createElement("span");
    name.textContent = nameOf(id);
    item.append(avatarEl(id, 40, plays[id] || 0), name);
    item.addEventListener("click", () => {
      if (!adj.sel) {
        $("adjMsg").textContent = "請先點場上要換下的人";
        return;
      }
      adj[adj.sel.team][adj.sel.i] = id;
      adj.sel = null;
      $("adjMsg").textContent = "";
      renderAdjust();
    });
    bench.appendChild(item);
  });
}

$("adjCancelBtn").addEventListener("click", closeAdjust);

$("adjSaveBtn").addEventListener("click", async () => {
  const match = state.matches.find((m) => m.id === adj.matchId);
  if (!match || isFinished(match)) {
    $("adjMsg").textContent = "這場比賽已經結束或被取消了";
    return;
  }
  const four = [...adj.teamA, ...adj.teamB];
  if (new Set(four).size !== 4) {
    $("adjMsg").textContent = "同一個人不能出現兩次";
    return;
  }
  // 存檔前再確認一次：換上的人沒有在別的場地比賽
  const busyOther = new Set(state.matches
    .filter((m) => !isFinished(m) && m.court !== match.court)
    .flatMap((m) => [...m.teamA, ...m.teamB]));
  const clash = four.find((id) => busyOther.has(id));
  if (clash) {
    $("adjMsg").textContent = `${nameOf(clash)} 正在另一個場地比賽`;
    return;
  }
  try {
    await updateDoc(doc(db, "matches", match.id), { teamA: adj.teamA, teamB: adj.teamB });
    closeAdjust();
  } catch (err) {
    $("adjMsg").textContent = "儲存失敗：" + err.code;
  }
});

// =====================================================
// 畫面：今日頁
// =====================================================

function todaySub() {
  const s = currentSession();
  if (state.mode !== "view" || !s || needsStartCard()) return dateLabel(todayStr());
  const c = sessionCourts(s);
  const away = awayOf(s).size;
  return `${dateLabel(s.date)} · 出席 ${s.attendees.length - away} 人` + (away ? `（${away} 人沒來／先走）` : "") + ` · ${c} 個場地`;
}

// 今天還沒有場次、使用者也沒有特別選舊場次時，顯示「開始今天的場次」
function needsStartCard() {
  const s = currentSession();
  return state.mode === "view" && s && s.date !== todayStr() && !state.pinned;
}

function renderToday() {
  renderSessionSelect();
  const start = needsStartCard();
  const showForm = !start && (state.mode !== "view" || !currentSession());
  $("todayStart").classList.toggle("hidden", !start);
  $("todaySetup").classList.toggle("hidden", !showForm);
  $("todayLive").classList.toggle("hidden", showForm || start);
  if (start) {
    const s = currentSession();
    $("lastSessionInfo").textContent = `上一場：${s.title}`;
  } else if (showForm) renderSetup();
  else renderLive();

  if (!$("view-today").classList.contains("hidden")) {
    $("pageSub").textContent = todaySub();
  }
}

// 場次下拉選單
function renderSessionSelect() {
  const sel = $("sessionSelect");
  sel.innerHTML = "";
  state.sessions.forEach((s) => {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = s.title;
    sel.appendChild(opt);
  });
  const add = document.createElement("option");
  add.value = "__new";
  add.textContent = "＋ 新增場次";
  sel.appendChild(add);
  sel.value = state.mode === "new" || !state.currentId || needsStartCard() ? "__new" : state.currentId;
}

// 出席勾選表單
let showAllMembers = false;

// 上一個場次（編輯時不算自己）
function lastSession() {
  return state.sessions.find((x) => !(state.mode === "edit" && x.id === state.currentId)) || null;
}

// 最近 8 個場次，每個人出席幾次
function recentAttendance() {
  const count = {};
  state.sessions
    .filter((x) => !(state.mode === "edit" && x.id === state.currentId))
    .slice(0, 8)
    .forEach((x) => x.attendees.forEach((id) => { count[id] = (count[id] || 0) + 1; }));
  return count;
}

function pickItem(m) {
  const item = document.createElement("button");
  item.className = "pick" + (state.selected.has(m.id) ? " on" : "");
  const name = document.createElement("span");
  name.className = "pick-name";
  name.textContent = m.name;
  const av = avatarEl(m.id, 46);
  if (m.guest) {
    const tag = document.createElement("span");
    tag.className = "guest-mark";
    tag.textContent = "臨時";
    av.appendChild(tag);
  }
  item.append(av, name);
  item.addEventListener("click", () => {
    if (state.selected.has(m.id)) state.selected.delete(m.id);
    else state.selected.add(m.id);
    renderSetup();
  });
  return item;
}

function renderSetup() {
  const editing = state.mode === "edit";
  $("formTitle").textContent = editing ? "編輯場次" : "新增場次";
  $("startBtn").textContent = editing ? "儲存" : "開始比賽";
  $("cancelEditBtn").classList.toggle("hidden", !(editing || state.sessions.length));

  const q = $("pickSearch").value.trim();
  const count = recentAttendance();
  const byFreq = (a, b) => (count[b.id] || 0) - (count[a.id] || 0) || a.name.localeCompare(b.name, "zh-Hant");
  const members = activeMembers();

  const box = $("attendChips");
  const more = $("attendMore");
  box.innerHTML = "";
  more.innerHTML = "";

  if (q) {
    // 搜尋時：一個清單顯示所有符合的人
    const found = members.filter((m) => m.name.includes(q)).sort(byFreq);
    found.forEach((m) => box.appendChild(pickItem(m)));
    $("freqLabel").textContent = found.length ? `搜尋「${q}」` : `找不到「${q}」`;
    $("moreToggle").classList.add("hidden");
    more.classList.add("hidden");
    $("addGuestText").textContent = found.some((m) => m.name === q) ? "臨時加人" : `新增臨時球友「${q}」`;
  } else {
    // 常來的（最近 8 場出席 2 次以上，或已經選了的人）排前面，其他收起來
    const frequent = members.filter((m) => state.selected.has(m.id) || (count[m.id] || 0) >= 2).sort(byFreq);
    const others = members.filter((m) => !frequent.includes(m)).sort(byFreq);
    frequent.forEach((m) => box.appendChild(pickItem(m)));
    others.forEach((m) => more.appendChild(pickItem(m)));
    $("freqLabel").textContent = frequent.length ? "常來的" : "所有成員";
    if (!frequent.length) { showAllMembers = true; }
    $("moreToggle").classList.toggle("hidden", others.length === 0 || !frequent.length);
    $("moreToggle").innerHTML = showAllMembers
      ? '<i class="ti ti-chevron-up"></i> 收起其他成員'
      : `<i class="ti ti-chevron-down"></i> 其他成員（${others.length}）`;
    more.classList.toggle("hidden", !showAllMembers);
    $("addGuestText").textContent = "臨時加人";
  }

  // 帶入上次出席
  const last = lastSession();
  const lastIds = last ? last.attendees.filter((id) => members.some((m) => m.id === id)) : [];
  $("fillLastBtn").classList.toggle("hidden", lastIds.length === 0);
  $("fillLastText").textContent = `帶入上次 ${lastIds.length} 人`;

  const n = state.selected.size;
  const c = courtsFor(n, state.courtChoice);
  $("selCount").textContent = n;
  $("courtInfo").textContent = c === 0 ? "至少需要 4 人"
    : state.courtChoice === 2 && n < 8 ? "2 個場地至少需要 8 人，先用 1 個場地"
    : `使用 ${c} 個場地`;
  document.querySelectorAll("[data-courts]").forEach((b) => {
    b.classList.toggle("active", String(state.courtChoice) === b.dataset.courts);
  });
}

$("pickSearch").addEventListener("input", renderSetup);

$("moreToggle").addEventListener("click", () => {
  showAllMembers = !showAllMembers;
  renderSetup();
});

$("fillLastBtn").addEventListener("click", () => {
  const last = lastSession();
  if (!last) return;
  last.attendees.forEach((id) => { if (activeMembers().some((m) => m.id === id)) state.selected.add(id); });
  renderSetup();
});

// 任何人都可以新增「臨時球友」；安全規則只允許新增 guest: true 的成員
$("addGuestBtn").addEventListener("click", async () => {
  const typed = $("pickSearch").value.trim();
  const name = (window.prompt("臨時球友的名字", typed) || "").trim();
  if (!name) return;
  if (name.length > 20) {
    alert("名字最多 20 個字");
    return;
  }
  const existing = activeMembers().find((m) => m.name === name);
  if (existing) {
    state.selected.add(existing.id);
    $("pickSearch").value = "";
    renderSetup();
    return;
  }
  try {
    const ref = await addDoc(collection(db, "members"), {
      name, active: true, guest: true, createdAt: serverTimestamp()
    });
    state.selected.add(ref.id);
    $("pickSearch").value = "";
    renderSetup();
  } catch (err) {
    alert("新增失敗：" + err.code + "（請管理員確認安全規則已更新）");
  }
});

$("startTodayBtn").addEventListener("click", () => {
  $("pickSearch").value = "";
  showAllMembers = false;
  openForm("new");
});

$("viewLastBtn").addEventListener("click", () => {
  state.pinned = true;
  renderToday();
});

// 一位球員：頭像（含上場次數）＋名字
function playerEl(id, plays, alignRight = false) {
  const row = document.createElement("div");
  row.className = "player" + (alignRight ? " right" : "");
  const name = document.createElement("span");
  name.textContent = nameOf(id);
  row.append(avatarEl(id, 34, plays[id] || 0), name);
  return row;
}

// =====================================================
// 臨時沒來／先走
// =====================================================

async function markAway(id) {
  const s = currentSession();
  if (!s) return;
  if (!confirm(`把「${nameOf(id)}」標記為沒來／先走？\n之後排賽不會再排到他，已經打完的比賽照樣算。`)) return;
  try {
    await updateDoc(doc(db, "sessions", s.id), { away: [...awayOf(s), id] });
  } catch (err) {
    alert("標記失敗：" + err.code);
    return;
  }
  // 他如果已經被排進「下一場預告」，換一個人補上
  const q = state.matches.find((m) => isQueued(m) && (m.teamA.includes(id) || m.teamB.includes(id)));
  if (!q) return;
  const away = new Set([...awayOf(s), id]);
  const { plays } = sessionStats(true);
  const otherBusy = new Set(state.matches
    .filter((m) => !isFinished(m) && m.court !== q.court)
    .flatMap((m) => [...m.teamA, ...m.teamB]));
  const four = [...q.teamA, ...q.teamB];
  const sub = s.attendees
    .filter((x) => !away.has(x) && !otherBusy.has(x) && !four.includes(x))
    .sort((a, b) => (plays[a] || 0) - (plays[b] || 0))[0];
  try {
    if (sub) {
      const swap = (t) => t.map((x) => (x === id ? sub : x));
      await updateDoc(doc(db, "matches", q.id), { teamA: swap(q.teamA), teamB: swap(q.teamB) });
    } else {
      await deleteDoc(doc(db, "matches", q.id));
      alert("可以補上的人不夠，下一場預告已取消");
    }
  } catch (err) {
    alert("更新下一場預告失敗：" + err.code);
  }
}

async function unmarkAway(id) {
  const s = currentSession();
  if (!s) return;
  if (!confirm(`「${nameOf(id)}」回來了？之後排賽會再排到他。`)) return;
  try {
    await updateDoc(doc(db, "sessions", s.id), { away: [...awayOf(s)].filter((x) => x !== id) });
  } catch (err) {
    alert("更新失敗：" + err.code);
  }
}

// =====================================================
// 結束今日賽程
// =====================================================

$("endDayBtn").addEventListener("click", async () => {
  const s = currentSession();
  if (!s) return;
  const live = state.matches.filter(isLive);
  const queued = state.matches.filter(isQueued);
  let msg = "確定要結束今日賽程嗎？\n結束後不會再排新的比賽，排行就是今天的最終結果。";
  if (live.length) msg += `\n\n注意：${live.map((m) => m.court + " 場").join("、")}還沒輸入比分，這場會被取消。`;
  if (!confirm(msg)) return;
  try {
    for (const m of [...queued, ...live]) await deleteDoc(doc(db, "matches", m.id));
    await updateDoc(doc(db, "sessions", s.id), { closed: true, closedAt: serverTimestamp() });
  } catch (err) {
    alert("結束失敗：" + err.code + (err.code === "permission-denied" ? "\n（請管理員更新 Firestore 規則，讓還沒輸入比分的比賽可以被取消）" : ""));
  }
});

$("reopenBtn").addEventListener("click", async () => {
  const s = currentSession();
  if (!s || !confirm("要重新開啟今天的賽程嗎？")) return;
  try {
    await updateDoc(doc(db, "sessions", s.id), { closed: false });
  } catch (err) {
    alert("重新開啟失敗：" + err.code);
  }
});

// 場地卡片下方：預排的下一場（預告），或「先排下一場」按鈕
function nextUpEl(court, queued) {
  const box = document.createElement("div");
  box.className = "next-up";
  if (!queued) {
    const btn = document.createElement("button");
    btn.className = "btn small block ghost-btn";
    btn.innerHTML = `<i class="ti ti-calendar-plus"></i> 先排下一場`;
    btn.addEventListener("click", () => queueNext(court));
    box.appendChild(btn);
    return box;
  }
  const head = document.createElement("div");
  head.className = "next-head";
  head.innerHTML = `<span><i class="ti ti-clock"></i> 下一場預告</span>`;
  const teams = document.createElement("div");
  teams.className = "next-teams";
  const a = document.createElement("span");
  a.textContent = queued.teamA.map(nameOf).join("＋");
  const vs = document.createElement("span");
  vs.className = "vs";
  vs.textContent = "vs";
  const b = document.createElement("span");
  b.textContent = queued.teamB.map(nameOf).join("＋");
  teams.append(a, vs, b);

  const btns = document.createElement("div");
  btns.className = "next-btns";
  const adjBtn = document.createElement("button");
  adjBtn.className = "btn small";
  adjBtn.innerHTML = `<i class="ti ti-arrows-exchange"></i> 調整`;
  adjBtn.addEventListener("click", () => openAdjust(queued));
  const reBtn = document.createElement("button");
  reBtn.className = "btn small";
  reBtn.innerHTML = `<i class="ti ti-refresh"></i> 重抽`;
  reBtn.addEventListener("click", () => reshuffleQueued(queued));
  btns.append(adjBtn, reBtn);
  const cBtn = document.createElement("button");
  cBtn.className = "btn small";
  cBtn.textContent = "取消";
  cBtn.addEventListener("click", () => cancelMatch(queued.id));
  btns.appendChild(cBtn);
  box.append(head, teams, btns);
  return box;
}

function renderLive() {
  const s = currentSession();
  const { plays, wins } = sessionStats();
  const closed = !!s.closed;
  const away = awayOf(s);
  $("closedCard").classList.toggle("hidden", !closed);
  $("endDayBtn").classList.toggle("hidden", closed);
  $("editAttendBtn").classList.toggle("hidden", closed);
  $("reopenBtn").classList.toggle("hidden", !(closed && state.user));
  $("courts").classList.toggle("hidden", closed);
  $("tonightTitle").textContent = closed ? "今日最終排名" : "本場即時排行";
  if (closed) {
    const fin = state.matches.filter(isFinished).length;
    $("closedInfo").textContent = `共打了 ${fin} 場比賽，可以用右上角的按鈕把排名和比賽結果分享到 LINE 群組`;
  }
  const unfinished = state.matches.filter((m) => !isFinished(m));
  // 依設定的場地數顯示；場地數改少時，還沒打完的那一場先保留到打完為止
  const courts = COURT_NAMES.filter((c, i) => i < sessionCourts(s) || unfinished.some((m) => m.court === c));
  // 正在場上的人（休息名單不列）；預排的人另外標「下一場」
  const busy = new Set(unfinished.filter(isLive).flatMap((m) => [...m.teamA, ...m.teamB]));
  const nextUp = {};
  unfinished.filter(isQueued).forEach((m) => {
    [...m.teamA, ...m.teamB].forEach((id) => { nextUp[id] = m.court; });
  });

  // --- 場地卡片 ---
  const courtsBox = $("courts");
  courtsBox.innerHTML = "";
  courtsBox.classList.toggle("two", courts.length === 2);

  courts.forEach((court) => {
    const courtMatches = state.matches.filter((m) => m.court === court && !isQueued(m));
    const current = courtMatches.find(isLive);
    const queued = state.matches.find((m) => isQueued(m) && m.court === court);
    const card = document.createElement("div");
    card.className = "court-card";

    // 這個場地沒有進行中的比賽：顯示上一場結果＋「排下一場」按鈕
    if (!current) {
      const last = courtMatches[courtMatches.length - 1];
      const head = document.createElement("div");
      head.className = "court-head";
      const l = document.createElement("span");
      l.textContent = last ? `${court} 場 · 第 ${courtMatches.length} 場打完` : `${court} 場`;
      const r = document.createElement("span");
      r.className = "mono";
      r.textContent = last ? `${last.scoreA}:${last.scoreB}` : "";
      head.append(l, r);

      const btn = document.createElement("button");
      btn.className = "btn primary block";
      if (queued) {
        // 正在打的那場被取消了，預排的下一場還在：按一下開始
        btn.innerHTML = `<i class="ti ti-player-play"></i> 開始預排的下一場`;
        btn.addEventListener("click", () => promoteQueued(court));
      } else {
        btn.innerHTML = `<i class="ti ti-player-play"></i> 排 ${court} 場下一場`;
        btn.addEventListener("click", () => scheduleNext([court]));
      }

      card.append(head, btn);
      courtsBox.appendChild(card);
      return;
    }

    const no = courtMatches.indexOf(current) + 1;
    card.innerHTML = `
      <div class="court-head"><span>${court} 場 · 第 ${no} 場</span><span class="live-dot">● LIVE</span></div>
      <div class="court-body">
        <div class="team"></div>
        <div class="score-box">
          <input type="number" inputmode="numeric" min="0" max="99" placeholder="0" aria-label="左隊分數">
          <span>:</span>
          <input type="number" inputmode="numeric" min="0" max="99" placeholder="0" aria-label="右隊分數">
        </div>
        <div class="team right"></div>
      </div>
      <div class="court-foot">
        <p class="error"></p>
        <button class="btn small adjust"><i class="ti ti-arrows-exchange"></i> 調整</button>
        <button class="btn small cancel hidden">取消</button>
        <button class="btn primary small save">完成</button>
      </div>`;

    const [teamAEl, teamBEl] = card.querySelectorAll(".team");
    current.teamA.forEach((id) => teamAEl.appendChild(playerEl(id, plays)));
    current.teamB.forEach((id) => teamBEl.appendChild(playerEl(id, plays, true)));

    const [inA, inB] = card.querySelectorAll("input");
    const msg = card.querySelector(".error");
    card.querySelector(".save").addEventListener("click", () => saveScore(current.id, inA, inB, msg));
    card.querySelector(".adjust").addEventListener("click", () => openAdjust(current));
    [inA, inB].forEach((el) => el.addEventListener("input", () => { msg.textContent = ""; }));

    const cancelBtn = card.querySelector(".cancel");
    cancelBtn.classList.remove("hidden");
    cancelBtn.addEventListener("click", () => cancelMatch(current.id));
    card.appendChild(nextUpEl(court, queued));
    courtsBox.appendChild(card);
  });

  // --- 休息中 ---
  const restBox = $("restList");
  restBox.innerHTML = "";
  const resting = activeAttendees(s)
    .filter((id) => !busy.has(id))
    .sort((a, b) => (plays[a] || 0) - (plays[b] || 0));
  $("restCard").classList.toggle("hidden", closed || (resting.length === 0 && away.size === 0));
  resting.forEach((id) => {
    const item = document.createElement("button");
    item.className = "rest-item tappable";
    item.title = "點一下標記沒來／先走";
    item.addEventListener("click", () => markAway(id));
    const name = document.createElement("span");
    name.textContent = nameOf(id);
    item.append(avatarEl(id, 40, plays[id] || 0), name);
    if (nextUp[id]) {
      const tag = document.createElement("span");
      tag.className = "next-tag";
      tag.textContent = courts.length > 1 ? `${nextUp[id]} 場下一場` : "下一場";
      item.appendChild(tag);
    }
    restBox.appendChild(item);
  });

  // --- 沒來／先走 ---
  $("awayRow").classList.toggle("hidden", away.size === 0);
  const awayBox = $("awayList");
  awayBox.innerHTML = "";
  [...away].filter((id) => s.attendees.includes(id)).forEach((id) => {
    const chip = document.createElement("button");
    chip.className = "chip away-chip";
    chip.title = "點一下恢復出席";
    chip.innerHTML = `<span></span> <i class="ti ti-arrow-back-up"></i>`;
    chip.firstChild.textContent = nameOf(id);
    chip.addEventListener("click", () => unmarkAway(id));
    awayBox.appendChild(chip);
  });

  // --- 上場次數摘要 ---
  const counts = activeAttendees(s).map((id) => plays[id] || 0);
  $("playSummary").textContent = state.matches.length && counts.length
    ? `上場次數：最少 ${Math.min(...counts)} 場、最多 ${Math.max(...counts)} 場`
    : "";

  // --- 即時排行 ---
  const rankBox = $("tonightRank");
  rankBox.innerHTML = "";
  const ranked = s.attendees.filter((id) => !away.has(id) || plays[id]).sort((a, b) =>
    (wins[b] || 0) - (wins[a] || 0) || (plays[a] || 0) - (plays[b] || 0)
  );
  ranked.forEach((id, i) => {
    const row = document.createElement("div");
    row.className = "rank-row";
    const left = document.createElement("span");
    left.className = "who";
    const rk = document.createElement("span");
    rk.className = "rk mono";
    rk.textContent = i + 1;
    const name = document.createElement("span");
    name.textContent = nameOf(id);
    left.append(rk, avatarEl(id, 24), name);
    const right = document.createElement("span");
    right.className = "mono muted";
    right.textContent = `${wins[id] || 0} 勝 / ${plays[id] || 0} 場`;
    row.append(left, right);
    rankBox.appendChild(row);
  });

  // --- 已完成 ---
  const doneBox = $("doneList");
  doneBox.innerHTML = "";
  const done = state.matches.filter(isFinished).reverse();
  $("doneCard").classList.toggle("hidden", done.length === 0);
  done.forEach((m) => {
    const row = document.createElement("div");
    row.className = "done-row";
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = `${m.court} 場`;
    row.append(tag, ...resultCells(m));
    doneBox.appendChild(row);
  });
}

// 比賽結果的三格：A 隊、比分、B 隊；勝隊加粗並標「勝」
function resultCells(m) {
  const fin = isFinished(m);
  const aWin = fin && m.scoreA > m.scoreB;
  const bWin = fin && m.scoreB > m.scoreA;
  const badge = () => {
    const b = document.createElement("span");
    b.className = "win-badge";
    b.textContent = "勝";
    return b;
  };
  const ta = document.createElement("span");
  ta.className = "res-team" + (aWin ? " win" : fin ? " lose" : "");
  const na = document.createElement("span");
  na.textContent = m.teamA.map(nameOf).join("、");
  ta.append(na);
  if (aWin) ta.append(badge());

  const sc = document.createElement("span");
  sc.className = "sc mono";
  if (fin) {
    const a = document.createElement("b");
    a.textContent = m.scoreA;
    a.className = aWin ? "hi" : "lo";
    const b = document.createElement("b");
    b.textContent = m.scoreB;
    b.className = bWin ? "hi" : "lo";
    sc.append(a, ":", b);
  } else {
    sc.textContent = isQueued(m) ? "預排" : "未完成";
  }

  const tb = document.createElement("span");
  tb.className = "res-team r" + (bWin ? " win" : fin ? " lose" : "");
  if (bWin) tb.append(badge());
  const nb = document.createElement("span");
  nb.textContent = m.teamB.map(nameOf).join("、");
  tb.append(nb);
  return [ta, sc, tb];
}

// =====================================================
// 步驟 6：賽季
// =====================================================

const WIN_PTS = 2;   // 勝隊每人得幾分

onSnapshot(collection(db, "seasons"), (snap) => {
  state.seasons = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  renderAdminSeasons();
  renderRank();
  renderAnalysis();
});

// 目前的賽季：今天落在區間內的那一季；都沒有的話用最新的一季
function currentSeason() {
  const t = todayStr();
  return state.seasons.find((s) => s.startDate <= t && t <= s.endDate) || state.seasons[0] || null;
}

// ---------- 後台：建立／編輯賽季 ----------
let editingSeasonId = null;

function resetSeasonForm() {
  editingSeasonId = null;
  $("seasonName").value = "";
  $("seasonStart").value = todayStr();
  $("seasonEnd").value = "";
  $("seasonFormTitle").textContent = "建立新賽季";
  $("seasonSave").textContent = "建立賽季";
  $("seasonCancel").classList.add("hidden");
}
resetSeasonForm();

$("seasonCancel").addEventListener("click", resetSeasonForm);

$("seasonSave").addEventListener("click", async () => {
  const name = $("seasonName").value.trim();
  const startDate = $("seasonStart").value;
  const endDate = $("seasonEnd").value;
  if (!name || !startDate || !endDate) {
    alert("請填寫賽季名稱、開始日和結束日");
    return;
  }
  if (startDate > endDate) {
    alert("結束日不能早於開始日");
    return;
  }
  try {
    if (editingSeasonId) {
      await updateDoc(doc(db, "seasons", editingSeasonId), { name, startDate, endDate });
    } else {
      await addDoc(collection(db, "seasons"), { name, startDate, endDate, createdAt: serverTimestamp() });
    }
    resetSeasonForm();
  } catch (err) {
    alert("儲存失敗：" + err.code);
  }
});

function renderAdminSeasons() {
  const list = $("seasonList");
  list.innerHTML = "";
  if (state.seasons.length === 0) {
    list.innerHTML = '<p class="hint">還沒有賽季，從上方建立第一個吧</p>';
    return;
  }
  const cur = currentSeason();
  state.seasons.forEach((se) => {
    const row = document.createElement("div");
    row.className = "list-row";
    const left = document.createElement("div");
    const name = document.createElement("div");
    name.textContent = se.name + (cur && cur.id === se.id ? "（目前賽季）" : "");
    const range = document.createElement("div");
    range.className = "hint";
    range.style.margin = "0";
    range.textContent = `${se.startDate} ～ ${se.endDate}`;
    left.append(name, range);

    const actions = document.createElement("div");
    actions.className = "actions";
    const editBtn = document.createElement("button");
    editBtn.className = "icon-btn";
    editBtn.innerHTML = '<i class="ti ti-edit"></i>';
    editBtn.setAttribute("aria-label", "編輯");
    editBtn.addEventListener("click", () => {
      editingSeasonId = se.id;
      $("seasonName").value = se.name;
      $("seasonStart").value = se.startDate;
      $("seasonEnd").value = se.endDate;
      $("seasonFormTitle").textContent = "編輯賽季";
      $("seasonSave").textContent = "儲存";
      $("seasonCancel").classList.remove("hidden");
    });
    const delBtn = document.createElement("button");
    delBtn.className = "icon-btn del";
    delBtn.innerHTML = '<i class="ti ti-trash"></i>';
    delBtn.setAttribute("aria-label", "刪除");
    delBtn.addEventListener("click", async () => {
      if (!confirm(`確定要刪除賽季「${se.name}」嗎？\n（比賽紀錄不會被刪除）`)) return;
      try {
        await deleteDoc(doc(db, "seasons", se.id));
      } catch (err) {
        alert("刪除失敗：" + err.code);
      }
    });
    actions.append(editBtn, delBtn);
    row.append(left, actions);
    list.appendChild(row);
  });
}

// =====================================================
// 步驟 6：排行榜
// =====================================================

// 從一堆比賽算出每個人的積分、勝場、敗場、勝率
function computeTable(matches) {
  const table = {};
  const row = (id) => (table[id] = table[id] || { id, points: 0, wins: 0, losses: 0 });
  matches.filter(isFinished).forEach((m) => {
    const aWin = m.scoreA > m.scoreB;
    const winners = aWin ? m.teamA : m.teamB;
    const losers = aWin ? m.teamB : m.teamA;
    winners.forEach((id) => { row(id).wins++; row(id).points += WIN_PTS; });
    losers.forEach((id) => { row(id).losses++; });
  });
  return Object.values(table)
    .map((r) => ({ ...r, games: r.wins + r.losses, rate: r.wins / (r.wins + r.losses) }))
    .sort((a, b) => b.points - a.points || b.rate - a.rate || a.games - b.games);
}

// 某個賽季（或全部）的比賽
function matchesInSeason(seasonId) {
  if (seasonId === "all") return state.allMatches;
  const se = state.seasons.find((s) => s.id === seasonId);
  if (!se) return [];
  return state.allMatches.filter((m) => se.startDate <= m.date && m.date <= se.endDate);
}

$("seasonSelect").addEventListener("change", (e) => {
  state.rankSeason = e.target.value;
  renderRank();
});

// 積分榜／勝率榜切換
state.rankMode = "points";
document.querySelectorAll("#rankModeSeg .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.rankMode = btn.dataset.mode;
    document.querySelectorAll("#rankModeSeg .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderRank();
  });
});

// 勝率榜的門檻：至少要打滿「這段期間出賽最多的人」三成的場數，最少 5 場
function rateThreshold(table) {
  const most = Math.max(0, ...table.map((r) => r.wins + r.losses));
  return Math.max(5, Math.ceil(most * 0.3));
}

function renderRank() {
  // 下拉選單：各賽季＋全部紀錄
  const sel = $("seasonSelect");
  sel.innerHTML = "";
  state.seasons.forEach((se) => {
    const opt = document.createElement("option");
    opt.value = se.id;
    opt.textContent = se.name;
    sel.appendChild(opt);
  });
  const all = document.createElement("option");
  all.value = "all";
  all.textContent = "全部紀錄";
  sel.appendChild(all);

  if (!state.rankSeason || (state.rankSeason !== "all" && !state.seasons.some((s) => s.id === state.rankSeason))) {
    const cur = currentSeason();
    state.rankSeason = cur ? cur.id : "all";
  }
  sel.value = state.rankSeason;

  const matches = matchesInSeason(state.rankSeason);
  const sessionCount = new Set(matches.map((m) => m.sessionId)).size;
  const finished = matches.filter(isFinished).length;
  const se = state.seasons.find((s) => s.id === state.rankSeason);
  $("rankInfo").textContent = (se ? `${se.startDate} ～ ${se.endDate} · ` : "") +
    `共 ${sessionCount} 個場次、${finished} 場比賽`;

  const list = $("rankList");
  list.innerHTML = "";
  let table = computeTable(matches).filter(notGuest);   // 臨時球友不列入賽季排名
  const rateMode = state.rankMode === "rate";
  $("rankColA").textContent = rateMode ? "勝率" : "積分";
  $("rankColB").textContent = rateMode ? "戰績" : "勝率";
  if (table.length === 0) {
    list.innerHTML = '<p class="hint" style="padding:12px 0">這段期間還沒有比賽紀錄</p>';
    $("rankNote").textContent = "";
    return;
  }

  let below = [];
  if (rateMode) {
    const need = rateThreshold(table);
    const byRate = (a, b) => b.rate - a.rate || b.wins - a.wins || a.losses - b.losses;
    below = table.filter((r) => r.wins + r.losses < need).sort(byRate);
    table = table.filter((r) => r.wins + r.losses >= need).sort(byRate);
    $("rankNote").textContent = `勝率榜：至少出賽 ${need} 場才列入排名（這段期間出賽最多者場數的三成，最少 5 場），避免只打幾場的人勝率過高。勝率相同時，勝場多者在前。`;
  } else {
    $("rankNote").textContent = "勝隊每人 +2 分；同分時勝率高者在前";
  }

  const lineFor = (r, i, muted) => {
    const row = document.createElement("div");
    row.className = "rank-line" + (i === 0 && !muted ? " first" : "") + (muted ? " below" : "");

    const rk = document.createElement("span");
    rk.className = "rk mono";
    rk.textContent = i + 1;

    const who = document.createElement("span");
    who.className = "who";
    const nm = document.createElement("span");
    nm.textContent = nameOf(r.id);
    who.append(avatarEl(r.id, 32), nm);

    const pct = Math.round(r.rate * 100);
    const pts = document.createElement("span");
    pts.className = "pts mono r";
    pts.textContent = rateMode ? `${pct}%` : r.points;

    const rate = document.createElement("span");
    rate.className = "rate r";
    rate.innerHTML = rateMode
      ? `<span class="mono">${r.wins + r.losses} 場</span><span class="rec">${r.wins}勝${r.losses}敗</span><span class="bar"><span style="width:${pct}%"></span></span>`
      : `<span class="mono">${pct}%</span><span class="rec">${r.wins}勝${r.losses}敗</span><span class="bar"><span style="width:${pct}%"></span></span>`;

    if (muted) rk.textContent = "–";
    row.append(rk, who, pts, rate);
    return row;
  };

  table.forEach((r, i) => list.appendChild(lineFor(r, i, false)));
  if (below.length) {
    const sep = document.createElement("p");
    sep.className = "rank-sep";
    sep.textContent = `出賽場數未達門檻（${below.length} 人）`;
    list.appendChild(sep);
    below.forEach((r, i) => list.appendChild(lineFor(r, i, true)));
  }
}

// =====================================================
// 步驟 6：歷史紀錄
// =====================================================

$("historyBack").addEventListener("click", () => {
  state.historyId = null;
  renderHistory();
});

function renderHistory() {
  const showDetail = state.historyId && state.sessions.some((s) => s.id === state.historyId);
  $("historyList").classList.toggle("hidden", showDetail);
  $("historyDetail").classList.toggle("hidden", !showDetail);
  if (showDetail) renderHistoryDetail();
  else renderHistoryList();
}

function renderHistoryList() {
  const box = $("historyList");
  box.innerHTML = "";
  if (state.sessions.length === 0) {
    box.innerHTML = '<div class="card empty"><i class="ti ti-history"></i><p>還沒有任何場次</p></div>';
    return;
  }
  state.sessions.forEach((s) => {
    const ms = matchesOf(s.id);
    const finished = ms.filter(isFinished).length;
    const top = computeTable(ms)[0];

    const card = document.createElement("button");
    card.className = "card history-item";
    const left = document.createElement("div");
    const title = document.createElement("div");
    title.className = "hi-title";
    title.textContent = s.title;
    const info = document.createElement("div");
    info.className = "hint";
    info.style.margin = "2px 0 0";
    info.textContent = `${dateLabel(s.date)} · ${s.attendees.length} 人 · ${finished} 場`;
    left.append(title, info);

    const right = document.createElement("div");
    right.className = "hi-mvp";
    if (top) {
      const lab = document.createElement("span");
      lab.className = "hint";
      lab.style.margin = "0";
      lab.textContent = "MVP";
      right.append(lab, avatarEl(top.id, 30));
    }
    card.append(left, right);
    card.addEventListener("click", () => {
      state.historyId = s.id;
      renderHistory();
      window.scrollTo(0, 0);
    });
    box.appendChild(card);
  });
}

function renderHistoryDetail() {
  const s = state.sessions.find((x) => x.id === state.historyId);
  const ms = matchesOf(s.id);
  $("hdTitle").textContent = s.title;
  $("hdInfo").textContent = `${dateLabel(s.date)} · 出席 ${s.attendees.length} 人 · ${ms.filter(isFinished).length} 場比賽`;

  // 當天排名
  const rankBox = $("hdRank");
  rankBox.innerHTML = "";
  const table = computeTable(ms);
  if (table.length === 0) rankBox.innerHTML = '<p class="hint">沒有完成的比賽</p>';
  table.forEach((r, i) => {
    const row = document.createElement("div");
    row.className = "rank-row";
    const left = document.createElement("span");
    left.className = "who";
    const rk = document.createElement("span");
    rk.className = "rk mono";
    rk.textContent = i + 1;
    const nm = document.createElement("span");
    nm.textContent = nameOf(r.id);
    left.append(rk, avatarEl(r.id, 24), nm);
    const right = document.createElement("span");
    right.className = "mono muted";
    right.textContent = `${r.wins} 勝 ${r.losses} 敗 · +${r.points}`;
    row.append(left, right);
    rankBox.appendChild(row);
  });

  // 所有比賽
  const box = $("hdMatches");
  box.innerHTML = "";
  const counter = {};
  ms.forEach((m) => {
    counter[m.court] = (counter[m.court] || 0) + 1;
    box.appendChild(historyMatchRow(m, `${m.court}${counter[m.court]}`));
  });
  if (ms.length === 0) box.innerHTML = '<p class="hint">沒有比賽紀錄</p>';

  $("hdDelete").classList.toggle("hidden", !state.user);
  $("hdEditBtn").classList.toggle("hidden", !state.user);
  if (!state.user) $("hdEditForm").classList.add("hidden");
}

// 歷史頁：管理員編輯場次的標題和日期
$("hdEditBtn").addEventListener("click", () => {
  const s = state.sessions.find((x) => x.id === state.historyId);
  if (!s) return;
  $("hdDate").value = s.date;
  $("hdTitleInput").value = s.title;
  $("hdEditForm").classList.remove("hidden");
  $("hdTitleInput").focus();
});

$("hdEditCancel").addEventListener("click", () => $("hdEditForm").classList.add("hidden"));

$("hdEditSave").addEventListener("click", async () => {
  const s = state.sessions.find((x) => x.id === state.historyId);
  const date = $("hdDate").value;
  const title = $("hdTitleInput").value.trim();
  if (!s || !date || !title) {
    alert("請填寫日期和標題");
    return;
  }
  try {
    // 場次和它底下所有比賽的日期要一起改，排行榜的賽季區間才會正確
    const batch = writeBatch(db);
    batch.update(doc(db, "sessions", s.id), { date, title });
    if (date !== s.date) {
      matchesOf(s.id).forEach((m) => batch.update(doc(db, "matches", m.id), { date }));
    }
    await batch.commit();
    $("hdEditForm").classList.add("hidden");
  } catch (err) {
    alert("儲存失敗：" + err.code);
  }
});

// 一場比賽的列；管理員多了編輯、刪除按鈕
function historyMatchRow(m, label) {
  const row = document.createElement("div");
  row.className = "done-row hist";
  const tag = document.createElement("span");
  tag.className = "tag";
  tag.textContent = label;

  const fin = isFinished(m);
  const [ta, sc, tb] = resultCells(m);
  row.append(tag, ta, sc, tb);

  if (state.user) {
    const actions = document.createElement("span");
    actions.className = "actions";
    const editBtn = document.createElement("button");
    editBtn.className = "icon-btn";
    editBtn.innerHTML = '<i class="ti ti-edit"></i>';
    editBtn.setAttribute("aria-label", "修改比分");
    editBtn.addEventListener("click", () => {
      const box = document.createElement("span");
      box.className = "score-box small";
      box.innerHTML = '<input type="number" inputmode="numeric" min="0" max="99"><span>:</span><input type="number" inputmode="numeric" min="0" max="99">';
      const [inA, inB] = box.querySelectorAll("input");
      inA.value = fin ? m.scoreA : "";
      inB.value = fin ? m.scoreB : "";
      sc.replaceWith(box);
      const msg = document.createElement("p");
      msg.className = "error";
      const save = document.createElement("button");
      save.className = "btn primary small";
      save.textContent = "儲存";
      save.addEventListener("click", () => saveScore(m.id, inA, inB, msg));
      actions.replaceChildren(save);
      row.after(msg);
      inA.focus();
    });
    const delBtn = document.createElement("button");
    delBtn.className = "icon-btn del";
    delBtn.innerHTML = '<i class="ti ti-trash"></i>';
    delBtn.setAttribute("aria-label", "刪除比賽");
    delBtn.addEventListener("click", async () => {
      if (!confirm("確定要刪除這場比賽嗎？積分會重新計算。")) return;
      try {
        await deleteDoc(doc(db, "matches", m.id));
      } catch (err) {
        alert("刪除失敗：" + err.code);
      }
    });
    actions.append(editBtn, delBtn);
    row.appendChild(actions);
  }
  return row;
}

// 刪除整個場次：場次本身＋它的所有比賽，用 batch 一次完成
$("hdDelete").addEventListener("click", async () => {
  const s = state.sessions.find((x) => x.id === state.historyId);
  if (!s) return;
  const ms = matchesOf(s.id);
  if (!confirm(`確定要刪除「${s.title}」嗎？\n這個場次的 ${ms.length} 場比賽也會一起刪除，無法復原。`)) return;
  try {
    const batch = writeBatch(db);
    ms.forEach((m) => batch.delete(doc(db, "matches", m.id)));
    batch.delete(doc(db, "sessions", s.id));
    await batch.commit();
    state.historyId = null;
    if (state.currentId === s.id) state.pinned = false;
  } catch (err) {
    alert("刪除失敗：" + err.code);
  }
});

// =====================================================
// 全部重畫
// =====================================================
function renderAll() {
  renderToday();
  renderRank();
  renderHistory();
  renderAnalysis();
  renderReport();
  // 調整視窗開著時，別人剛好排了另一場或輸入比分，休息名單要跟著更新
  if (adj.matchId) renderAdjust();
}

// =====================================================
// 匯入舊版羽球積分板的備份
// =====================================================

let importPlan = null;   // 解析好、等待確認的匯入計畫

$("importPick").addEventListener("click", () => $("importFile").click());

$("importFile").addEventListener("change", async () => {
  const file = $("importFile").files[0];
  $("importFile").value = "";
  if (!file) return;
  $("importResult").textContent = "";
  try {
    const data = JSON.parse(await file.text());
    importPlan = buildImportPlan(data);
    showImportPreview(importPlan);
  } catch (err) {
    importPlan = null;
    $("importPreview").classList.add("hidden");
    $("importResult").textContent = "讀取失敗：" + (err.message || err);
  }
});

$("importCancel").addEventListener("click", () => {
  importPlan = null;
  $("importPreview").classList.add("hidden");
});

// 比分是否有填（舊版的比分是文字，空白代表沒打）
function hasScore(m) {
  return String(m.scoreA ?? "").trim() !== "" && String(m.scoreB ?? "").trim() !== "";
}

// 第一步：只分析、不寫入，先算出「要匯入什麼」
function buildImportPlan(data) {
  if (!data || !Array.isArray(data.sessions)) {
    throw new Error("這不是舊版積分板的備份檔（找不到 sessions）");
  }

  // 已經匯入過的場次（用舊版 ID 判斷）
  const imported = new Set(state.sessions.map((s) => s.importId).filter(Boolean));

  const sessions = [];
  const skipped = { already: 0, noScore: [] };
  const names = new Set();

  data.sessions.forEach((s) => {
    if (imported.has(s.id)) { skipped.already++; return; }
    const matches = (s.matches || []).filter(hasScore);
    if (matches.length === 0) { skipped.noScore.push(s.name || s.date); return; }

    sessions.push({ old: s, matches });
    (s.attendees || []).forEach((n) => names.add(n));
    matches.forEach((m) => [...m.teamA, ...m.teamB].forEach((n) => names.add(n)));
  });

  // 名字對應：先找系統裡同名的成員（優先找還在團裡的）
  const nameToId = {};
  const newNames = [];
  names.forEach((n) => {
    const found = state.members.find((m) => m.name === n && m.active) ||
                  state.members.find((m) => m.name === n);
    if (found) nameToId[n] = found.id;
    else newNames.push(n);
  });

  const matchCount = sessions.reduce((sum, s) => sum + s.matches.length, 0);
  return { sessions, skipped, nameToId, newNames, matchCount };
}

function showImportPreview(plan) {
  const box = $("importSummary");
  box.innerHTML = "";
  const lines = [
    `要匯入的場次：${plan.sessions.length} 個`,
    `要匯入的比賽：${plan.matchCount} 場`,
    `對應到現有成員：${Object.keys(plan.nameToId).length} 人`,
    `會新增的成員：${plan.newNames.length} 人` + (plan.newNames.length ? `（${plan.newNames.join("、")}）` : ""),
    `略過（之前已匯入）：${plan.skipped.already} 個場次`,
    `略過（整場沒有比分）：${plan.skipped.noScore.length} 個場次` +
      (plan.skipped.noScore.length ? `（${plan.skipped.noScore.join("、")}）` : "")
  ];
  lines.forEach((t) => {
    const p = document.createElement("p");
    p.style.margin = "4px 0";
    p.textContent = t;
    box.appendChild(p);
  });
  $("importGo").disabled = plan.sessions.length === 0;
  $("importPreview").classList.remove("hidden");
}

// 第二步：使用者按確認後，才真的寫進資料庫
$("importGo").addEventListener("click", async () => {
  if (!importPlan || importPlan.sessions.length === 0) return;
  const plan = importPlan;
  $("importGo").disabled = true;
  $("importResult").textContent = "匯入中…";

  try {
    // 一個 batch 最多 500 筆寫入，所以分批送出
    const ops = [];
    const nameToId = { ...plan.nameToId };

    // 1. 新增成員
    plan.newNames.forEach((n) => {
      const ref = doc(collection(db, "members"));   // 先產生一個新的 ID
      nameToId[n] = ref.id;
      ops.push([ref, { name: n, active: true, createdAt: serverTimestamp() }]);
    });

    // 2. 場次和比賽
    plan.sessions.forEach(({ old, matches }, i) => {
      const sRef = doc(collection(db, "sessions"));
      const base = Date.parse(old.date) || Date.now();
      ops.push([sRef, {
        date: old.date,
        title: old.name || old.date,
        attendees: (old.attendees || []).map((n) => nameToId[n]),
        seq: base + i,
        importId: old.id,
        createdAt: serverTimestamp()
      }]);
      matches.forEach((m, j) => {
        ops.push([doc(collection(db, "matches")), {
          sessionId: sRef.id,
          date: old.date,
          court: m.court || "A",
          teamA: m.teamA.map((n) => nameToId[n]),
          teamB: m.teamB.map((n) => nameToId[n]),
          scoreA: parseInt(m.scoreA, 10),
          scoreB: parseInt(m.scoreB, 10),
          seq: base + j,
          importId: m.id,
          createdAt: serverTimestamp()
        }]);
      });
    });

    for (let k = 0; k < ops.length; k += 400) {
      const batch = writeBatch(db);
      ops.slice(k, k + 400).forEach(([ref, data]) => batch.set(ref, data));
      await batch.commit();
    }

    $("importResult").textContent =
      `匯入完成：${plan.sessions.length} 個場次、${plan.matchCount} 場比賽、新增 ${plan.newNames.length} 位成員。`;
    $("importPreview").classList.add("hidden");
    importPlan = null;
  } catch (err) {
    $("importResult").textContent = "匯入失敗：" + (err.code || err.message);
    $("importGo").disabled = false;
  }
});

// =====================================================
// 步驟 7：個人分析
// =====================================================

const MIN_TOGETHER = 3;   // 搭檔、對手至少要幾場才列入

state.anaPlayer = null;
state.anaSeason = null;

$("anaPlayer").addEventListener("change", (e) => { state.anaPlayer = e.target.value; renderAnalysis(); });
$("anaSeason").addEventListener("change", (e) => { state.anaSeason = e.target.value; renderAnalysis(); });
$("anaSession").addEventListener("change", (e) => { state.anaSession = e.target.value; renderAnalysis(); });

// 依賽季／依場次切換
state.anaScope = "season";
state.anaSession = null;
document.querySelectorAll("#anaScopeSeg .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.anaScope = btn.dataset.scope;
    document.querySelectorAll("#anaScopeSeg .seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderAnalysis();
  });
});

// 某位球員在一堆比賽中的完整數據
function playerStats(pid, matches) {
  const mine = matches.filter(isFinished).filter((m) => m.teamA.includes(pid) || m.teamB.includes(pid));
  let wins = 0, diffSum = 0;
  const partners = {};    // 搭檔 → { games, wins }
  const opponents = {};   // 對手 → { games, wins }
  const results = [];     // 依時間順序的勝負：true 贏、false 輸
  const bySession = {};   // 每個場次拿到的積分

  mine.forEach((m) => {
    const inA = m.teamA.includes(pid);
    const myTeam = inA ? m.teamA : m.teamB;
    const oppTeam = inA ? m.teamB : m.teamA;
    const myScore = inA ? m.scoreA : m.scoreB;
    const oppScore = inA ? m.scoreB : m.scoreA;
    const win = myScore > oppScore;

    if (win) wins++;
    diffSum += myScore - oppScore;
    results.push(win);

    const partner = myTeam.find((id) => id !== pid);
    partners[partner] = partners[partner] || { games: 0, wins: 0 };
    partners[partner].games++;
    if (win) partners[partner].wins++;

    oppTeam.forEach((o) => {
      opponents[o] = opponents[o] || { games: 0, wins: 0 };
      opponents[o].games++;
      if (win) opponents[o].wins++;
    });

    bySession[m.sessionId] = (bySession[m.sessionId] || 0) + (win ? WIN_PTS : 0);
  });

  const games = mine.length;
  return {
    games, wins, losses: games - wins,
    points: wins * WIN_PTS,
    rate: games ? wins / games : 0,
    avgDiff: games ? diffSum / games : 0,
    partners, opponents, results, bySession
  };
}

// 把 { id: {games, wins} } 轉成排序好的清單，只留場數夠的
function rankPairs(obj, highFirst = true, min = MIN_TOGETHER) {
  return Object.entries(obj)
    .filter(([, v]) => v.games >= min)
    .map(([id, v]) => ({ id, ...v, rate: v.wins / v.games }))
    .sort((a, b) => highFirst
      ? b.rate - a.rate || b.games - a.games
      : a.rate - b.rate || b.games - a.games);
}

function renderAnalysis() {
  // --- 賽季選單（和排行頁一樣，多一個「全部紀錄」）---
  const ss = $("anaSeason");
  ss.innerHTML = "";
  state.seasons.forEach((se) => {
    const o = document.createElement("option");
    o.value = se.id;
    o.textContent = se.name;
    ss.appendChild(o);
  });
  const allOpt = document.createElement("option");
  allOpt.value = "all";
  allOpt.textContent = "全部紀錄";
  ss.appendChild(allOpt);
  if (!state.anaSeason || (state.anaSeason !== "all" && !state.seasons.some((s) => s.id === state.anaSeason))) {
    const cur = currentSeason();
    state.anaSeason = cur ? cur.id : "all";
  }
  ss.value = state.anaSeason;

  const bySession = state.anaScope === "session";
  $("anaSeasonBar").classList.toggle("hidden", bySession);
  $("anaSessionBar").classList.toggle("hidden", !bySession);

  // 依場次時，球員選單列出所有有比賽紀錄的人
  const matches = bySession ? state.allMatches : matchesInSeason(state.anaSeason);

  // --- 球員選單：這段期間有出賽的人，依積分排 ---
  const table = computeTable(matches);
  const ps = $("anaPlayer");
  ps.innerHTML = "";
  const ids = table.filter(notGuest).map((r) => r.id);
  activeMembers().forEach((m) => { if (!m.guest && !ids.includes(m.id)) ids.push(m.id); });
  ids.forEach((id) => {
    const o = document.createElement("option");
    o.value = id;
    o.textContent = nameOf(id);
    ps.appendChild(o);
  });
  if (!state.anaPlayer || !ids.includes(state.anaPlayer)) state.anaPlayer = ids[0] || null;
  ps.value = state.anaPlayer || "";

  // --- 依場次：場次選單只列這位球員有上場的場次，最新的在前 ---
  let scopeMatches = matches;
  let session = null;
  $("anaScopeInfo").textContent = "";
  if (bySession) {
    const pid = state.anaPlayer;
    const played = state.sessions
      .filter((s) => matchesOf(s.id).some((m) => isFinished(m) && (m.teamA.includes(pid) || m.teamB.includes(pid))))
      .sort((a, b) => b.date.localeCompare(a.date) || (b.seq || 0) - (a.seq || 0));
    const sel = $("anaSession");
    sel.innerHTML = "";
    played.forEach((s) => {
      const o = document.createElement("option");
      o.value = s.id;
      o.textContent = `${s.date.slice(5).replace("-", "/")}　${s.title}`;
      sel.appendChild(o);
    });
    if (!played.some((s) => s.id === state.anaSession)) state.anaSession = played[0] ? played[0].id : null;
    sel.value = state.anaSession || "";
    session = played.find((s) => s.id === state.anaSession) || null;
    scopeMatches = session ? matchesOf(session.id) : [];
    if (session) {
      const t = computeTable(scopeMatches);
      const rank = t.findIndex((r) => r.id === pid) + 1;
      $("anaScopeInfo").textContent = `${dateLabel(session.date)} · 當天第 ${rank} 名（共 ${t.length} 人上場）`;
    }
  }

  const st = state.anaPlayer ? playerStats(state.anaPlayer, scopeMatches) : null;
  const empty = !st || st.games === 0;
  $("anaEmpty").classList.toggle("hidden", !empty);
  $("anaBody").classList.toggle("hidden", empty);
  if (empty) return;

  // 依場次時，搭檔和對手只要一起打過 1 場就列出來
  const minPair = bySession ? 1 : MIN_TOGETHER;
  $("anaChartTitle").textContent = bySession ? "積分走勢（每一場比賽後的累積積分）" : "積分走勢（每個場次後的累積積分）";
  $("anaFormTitle").textContent = bySession ? "這個場次的勝敗" : "最近 10 場";
  $("anaPartnerTitle").textContent = bySession ? "這個場次的搭檔" : `最佳搭檔（一起打 ${MIN_TOGETHER} 場以上）`;
  $("anaOppTitle").textContent = bySession ? "這個場次的對手" : `對手分析（交手 ${MIN_TOGETHER} 場以上）`;

  // --- 數字卡片 ---
  $("stPts").textContent = st.points;
  $("stRate").textContent = Math.round(st.rate * 100) + "%";
  $("stGames").textContent = `${st.wins}勝${st.losses}敗`;
  $("stDiff").textContent = (st.avgDiff > 0 ? "+" : "") + st.avgDiff.toFixed(1);

  if (bySession) renderMatchTrend(st, scopeMatches);
  else renderTrendChart(st, scopeMatches);

  // --- 最近 10 場（依場次：這個場次的每一場）---
  const formBox = $("anaForm");
  formBox.innerHTML = "";
  (bySession ? st.results : st.results.slice(-10)).forEach((w) => {
    const dot = document.createElement("span");
    dot.className = "dot " + (w ? "w" : "l");
    dot.textContent = w ? "勝" : "敗";
    formBox.appendChild(dot);
  });
  // 目前的連勝或連敗
  let streak = 0;
  const last = st.results[st.results.length - 1];
  for (let i = st.results.length - 1; i >= 0 && st.results[i] === last; i--) streak++;
  $("anaStreak").textContent = bySession
    ? `打了 ${st.games} 場，${st.wins} 勝 ${st.losses} 敗`
    : `目前 ${streak} 連${last ? "勝" : "敗"}`;

  // --- 依場次：列出這位球員當天的每一場 ---
  $("anaMatchesCard").classList.toggle("hidden", !bySession);
  if (bySession) {
    const box = $("anaMatches");
    box.innerHTML = "";
    const pid = state.anaPlayer;
    const counter = {};
    scopeMatches.filter(isFinished).forEach((m) => {
      counter[m.court] = (counter[m.court] || 0) + 1;
      if (!m.teamA.includes(pid) && !m.teamB.includes(pid)) return;
      const row = document.createElement("div");
      row.className = "done-row";
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = `${m.court}${counter[m.court]}`;
      row.append(tag, ...resultCells(m));
      box.appendChild(row);
    });
  }

  // --- 搭檔、對手 ---
  renderPairList($("anaPartners"), rankPairs(st.partners, true, minPair).slice(0, 5), "搭檔");
  const opp = rankPairs(st.opponents, true, minPair);
  const oppBox = $("anaOpponents");
  oppBox.innerHTML = "";
  if (bySession) {
    // 一個場次交手次數很少，不標「最好打／苦主」，直接列出每位對手的戰績
    opp.forEach((o) => oppBox.appendChild(pairRow(o)));
  } else if (opp.length === 0) {
    oppBox.innerHTML = `<p class="hint">交手次數還不夠多</p>`;
  } else {
    const best = opp[0];
    const worst = opp[opp.length - 1];
    oppBox.append(
      pairRow(best, "最好打", "w"),
      ...(worst.id !== best.id ? [pairRow(worst, "苦主", "l")] : [])
    );
  }
}

function renderPairList(box, list) {
  box.innerHTML = "";
  if (list.length === 0) {
    box.innerHTML = `<p class="hint">一起打的場數還不夠多</p>`;
    return;
  }
  list.forEach((p, i) => box.appendChild(pairRow(p, i === 0 ? "最佳" : null)));
}

// 一列：頭像、名字、（標籤）、戰績與勝率
function pairRow(p, label = null, tone = "w") {
  const row = document.createElement("div");
  row.className = "rank-row";
  const left = document.createElement("span");
  left.className = "who";
  const nm = document.createElement("span");
  nm.textContent = nameOf(p.id);
  left.append(avatarEl(p.id, 26), nm);
  if (label) {
    const tag = document.createElement("span");
    tag.className = "tag-pill " + tone;
    tag.textContent = label;
    left.appendChild(tag);
  }
  const right = document.createElement("span");
  right.className = "mono";
  right.textContent = `${p.wins}勝${p.games - p.wins}敗 ${Math.round(p.rate * 100)}%`;
  if (label && tone === "w") right.classList.add("neon");
  row.append(left, right);
  return row;
}

// 依場次：每一場比賽後的累積積分
function renderMatchTrend(st, matches) {
  let total = 0;
  const points = [{ label: "開始", value: 0 },
    ...st.results.map((w, i) => ({ label: `第 ${i + 1} 場`, value: (total += w ? WIN_PTS : 0) }))];
  drawTrend(points, `共 ${st.results.length} 場，拿到 ${total} 分`);
}

// 積分走勢圖：用 SVG 自己畫，不需要額外的圖表套件
function renderTrendChart(st, matches) {
  const box = $("anaChart");
  // 這位球員有出賽的場次，依日期排序
  const sessionIds = [...new Set(matches.map((m) => m.sessionId))]
    .filter((id) => st.bySession[id] !== undefined)
    .map((id) => state.sessions.find((s) => s.id === id))
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);

  let total = 0;
  const points = sessionIds.map((s) => ({ label: dateLabel(s.date).split(" ")[0], value: (total += st.bySession[s.id]) }));
  drawTrend(points, `共 ${points.length} 個場次，累積 ${total} 分`);
}

function drawTrend(points, note) {
  const box = $("anaChart");
  const W = 320, H = 140, padL = 30, padR = 10, padT = 12, padB = 24;
  const maxV = Math.max(...points.map((p) => p.value), 2);
  const x = (i) => padL + (points.length === 1 ? (W - padL - padR) / 2 : i * (W - padL - padR) / (points.length - 1));
  const y = (v) => padT + (H - padT - padB) * (1 - v / maxV);

  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const dots = points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3" fill="#C6F432"/>`).join("");
  const first = points[0], lastP = points[points.length - 1];

  box.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="積分走勢圖">
      <line x1="${padL}" y1="${y(0)}" x2="${W - padR}" y2="${y(0)}" stroke="#374151"/>
      <line x1="${padL}" y1="${y(maxV)}" x2="${W - padR}" y2="${y(maxV)}" stroke="#374151" stroke-dasharray="3 3"/>
      <text x="${padL - 6}" y="${y(maxV) + 4}" fill="#6B7280" font-size="10" text-anchor="end">${maxV}</text>
      <text x="${padL - 6}" y="${y(0) + 4}" fill="#6B7280" font-size="10" text-anchor="end">0</text>
      <polyline points="${line}" fill="none" stroke="#C6F432" stroke-width="2.5" stroke-linejoin="round"/>
      ${dots}
      <text x="${x(0)}" y="${H - 6}" fill="#6B7280" font-size="10" text-anchor="start">${first.label}</text>
      ${points.length > 1 ? `<text x="${x(points.length - 1)}" y="${H - 6}" fill="#6B7280" font-size="10" text-anchor="end">${lastP.label}</text>` : ""}
    </svg>
    <p class="hint">${note}</p>`;
}

// =====================================================
// 步驟 8：AI 設定（Groq API Key 只存在這台裝置）
// =====================================================

const GROQ_URL = "https://api.groq.com/openai/v1";
const DEFAULT_MODEL = "llama-3.3-70b-versatile";

// 適合寫中文戰報、支援 Tool Use 的模型，越前面越優先
const PREFERRED_MODELS = [
  "llama-3.3-70b-versatile",
  "openai/gpt-oss-120b",
  "moonshotai/kimi-k2",
  "qwen/qwen3",
  "meta-llama/llama-4-maverick",
  "meta-llama/llama-4-scout",
  "openai/gpt-oss-20b",
  "llama-3.1-8b-instant"
];
function modelRank(id) {
  const i = PREFERRED_MODELS.findIndex((p) => id.startsWith(p));
  return i < 0 ? 99 : i;
}

// API Key 存在 Firestore 的 config/ai，安全規則設定為「只有管理員能讀寫」
// 所以任何裝置只要登入管理員就能使用，一般團員讀不到
const ai = { key: "", model: DEFAULT_MODEL };
const AI_DOC = () => doc(db, "config", "ai");

async function loadAiConfig() {
  $("aiStatus").textContent = "";
  if (!state.user) {
    ai.key = "";
    ai.model = DEFAULT_MODEL;
  } else {
    try {
      const snap = await getDoc(AI_DOC());
      const d = snap.exists() ? snap.data() : {};
      ai.key = d.groqKey || "";
      ai.model = d.model || DEFAULT_MODEL;
    } catch (err) {
      ai.key = "";
      $("aiStatus").textContent = "讀取 AI 設定失敗：" + err.code + "（請確認已加上 config 的安全規則）";
    }
  }
  $("aiKey").value = ai.key;
  fillModelSelect([]);
  if (state.user && !$("aiStatus").textContent.startsWith("讀取")) {
    $("aiStatus").textContent = ai.key ? "已設定 Key（存在雲端，只有管理員讀得到）" : "尚未設定 Key";
  }
  renderReport();
}

async function saveAiConfig() {
  await setDoc(AI_DOC(), { groqKey: ai.key, model: ai.model, updatedAt: serverTimestamp() });
}

function fillModelSelect(models) {
  const sel = $("aiModel");
  sel.innerHTML = "";
  const list = models.length ? models : [ai.model];
  if (!list.includes(ai.model)) list.unshift(ai.model);
  list.forEach((m) => {
    const o = document.createElement("option");
    o.value = m;
    o.textContent = m;
    sel.appendChild(o);
  });
  sel.value = ai.model;
}

fillModelSelect([]);

$("aiKeyToggle").addEventListener("click", () => {
  $("aiKey").type = $("aiKey").type === "password" ? "text" : "password";
});

$("aiModel").addEventListener("change", async (e) => {
  ai.model = e.target.value;
  try { await saveAiConfig(); } catch (err) { $("aiStatus").textContent = "儲存失敗：" + err.code; }
});

$("aiClear").addEventListener("click", async () => {
  if (!confirm("確定要清除 Key 嗎？所有裝置都會無法產生戰報。")) return;
  ai.key = "";
  $("aiKey").value = "";
  try {
    await saveAiConfig();
    $("aiStatus").textContent = "已清除 Key";
  } catch (err) {
    $("aiStatus").textContent = "清除失敗：" + err.code;
  }
  renderReport();
});

// 儲存並測試：用 Key 取得可用的模型清單，成功就代表 Key 有效
$("aiSave").addEventListener("click", async () => {
  const key = $("aiKey").value.trim();
  if (!key) {
    $("aiStatus").textContent = "請先輸入 Key";
    return;
  }
  $("aiStatus").textContent = "測試連線中…";
  try {
    const res = await fetch(`${GROQ_URL}/models`, { headers: { Authorization: `Bearer ${key}` } });
    if (!res.ok) throw new Error(res.status === 401 ? "Key 無效" : `HTTP ${res.status}`);
    const data = await res.json();
    // 排除：語音、安全過濾、不支援自訂工具（compound）、非中文取向（allam）的模型
    const chatModels = data.data
      .map((m) => m.id)
      .filter((id) => !/whisper|tts|guard|playai|orpheus|prompt|compound|allam/i.test(id))
      .sort((a, b) => modelRank(a) - modelRank(b) || a.localeCompare(b));
    ai.key = key;
    // 目前選的模型不在清單裡（或被排除），就改用最適合的那一個
    if (!chatModels.includes(ai.model)) {
      ai.model = chatModels[0] || DEFAULT_MODEL;
    }
    await saveAiConfig();
    fillModelSelect(chatModels);
    $("aiStatus").textContent = `連線成功，可用模型 ${chatModels.length} 個`;
    renderReport();
  } catch (err) {
    $("aiStatus").textContent = "連線失敗：" + (err.code ? "儲存到雲端失敗（" + err.code + "）" : err.message === "Failed to fetch" ? "網路錯誤或瀏覽器擋下請求" : err.message);
  }
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 呼叫 Groq 的聊天 API（和 OpenAI 的格式一樣）
// 免費方案有「每分鐘 token 上限」，超過會回傳 429，這時依照 Groq 建議的秒數等待後自動重試
async function callGroq(body, retries = 3) {
  const res = await fetch(`${GROQ_URL}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${ai.key}` },
    body: JSON.stringify({ model: ai.model, ...body })
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { msg = (await res.json()).error.message; } catch { /* 用預設訊息 */ }
    if (res.status === 429 && retries > 0) {
      // 錯誤訊息裡會寫「try again in 2.67s」，取出秒數；找不到就等 10 秒
      const m = msg.match(/try again in ([\d.]+)(ms|s)/i);
      const wait = m ? Math.ceil(parseFloat(m[1]) * (m[2] === "ms" ? 1 : 1000)) + 500 : 10000;
      logStep("clock", `達到 Groq 免費方案每分鐘用量上限，等待 ${Math.ceil(wait / 1000)} 秒後自動重試`, "warn");
      await sleep(wait);
      return callGroq(body, retries - 1);
    }
    if (res.status === 429) msg = "Groq 每分鐘用量已達上限，請等一分鐘再試";
    throw new Error(msg);
  }
  return (await res.json()).choices[0].message;
}

// =====================================================
// 步驟 8：給 AI 用的「工具」——全部由程式計算，保證數字正確
// =====================================================

// 找出某個日期所屬的賽季
function seasonOfDate(date) {
  return state.seasons.find((s) => s.startDate <= date && date <= s.endDate) || null;
}

// 名字 → ID（AI 只知道名字）
function idByName(name, candidates) {
  const n = String(name || "").trim();
  return candidates.find((id) => nameOf(id) === n) || null;
}

// --- 場次的事實資料 ---
function sessionFacts(sessionId) {
  const s = state.sessions.find((x) => x.id === sessionId);
  const ms = matchesOf(sessionId).filter(isFinished);
  const table = computeTable(ms);

  // 每個人本場的得失分差、最長連勝
  const extra = {};
  s.attendees.forEach((id) => { extra[id] = { diff: 0, streak: 0, best: 0 }; });
  ms.forEach((m) => {
    const aWin = m.scoreA > m.scoreB;
    [[m.teamA, m.scoreA - m.scoreB, aWin], [m.teamB, m.scoreB - m.scoreA, !aWin]].forEach(([team, d, win]) => {
      team.forEach((id) => {
        const e = extra[id] = extra[id] || { diff: 0, streak: 0, best: 0 };
        e.diff += d;
        e.streak = win ? e.streak + 1 : 0;
        e.best = Math.max(e.best, e.streak);
      });
    });
  });

  const describe = (m) => ({
    場地: m.court,
    隊伍A: m.teamA.map(nameOf).join("、"),
    隊伍B: m.teamB.map(nameOf).join("、"),
    比分: `${m.scoreA}:${m.scoreB}`,
    勝隊: (m.scoreA > m.scoreB ? m.teamA : m.teamB).map(nameOf).join("、")
  });
  const sortedByMargin = [...ms].sort((a, b) => Math.abs(a.scoreA - a.scoreB) - Math.abs(b.scoreA - b.scoreB));

  return {
    session: s,
    matches: ms,
    table,
    extra,
    overview: {
      場次標題: s.title,
      日期: s.date,
      出席人數: s.attendees.length,
      完成比賽數: ms.length,
      最激烈的一場: ms.length ? describe(sortedByMargin[0]) : null,
      分差最大的一場: ms.length ? describe(sortedByMargin[sortedByMargin.length - 1]) : null
    }
  };
}

function sessionStandings(f) {
  return f.table.map((r, i) => ({
    名次: i + 1,
    球員: nameOf(r.id),
    勝: r.wins,
    敗: r.losses,
    本場積分: r.points,
    得失分差: f.extra[r.id] ? f.extra[r.id].diff : 0,
    最長連勝: f.extra[r.id] ? f.extra[r.id].best : 0
  }));
}

function playerDetail(f, name) {
  const id = idByName(name, f.session.attendees);
  if (!id) return { 錯誤: `本場出席名單中找不到「${name}」`, 出席名單: f.session.attendees.map(nameOf) };
  const games = f.matches.filter((m) => m.teamA.includes(id) || m.teamB.includes(id)).map((m) => {
    const inA = m.teamA.includes(id);
    const my = inA ? m.scoreA : m.scoreB;
    const op = inA ? m.scoreB : m.scoreA;
    return {
      搭檔: (inA ? m.teamA : m.teamB).filter((x) => x !== id).map(nameOf)[0],
      對手: (inA ? m.teamB : m.teamA).map(nameOf).join("、"),
      比分: `${my}:${op}`,
      結果: my > op ? "勝" : "敗"
    };
  });
  return { 球員: nameOf(id), 本場出賽: games.length, 每一場: games };
}

function seasonContext(f) {
  const se = seasonOfDate(f.session.date);
  if (!se) return { 說明: "這個場次不在任何賽季期間內，沒有賽季排名" };
  const inSeason = matchesInSeason(se.id).filter(isFinished);
  const before = computeTable(inSeason.filter((m) => m.sessionId !== f.session.id && m.date <= f.session.date)).filter(notGuest);
  const after = computeTable(inSeason.filter((m) => m.date <= f.session.date)).filter(notGuest);
  const rankOf = (tbl, id) => { const i = tbl.findIndex((r) => r.id === id); return i < 0 ? null : i + 1; };
  const movers = f.session.attendees
    .map((id) => ({ id, from: rankOf(before, id), to: rankOf(after, id) }))
    .filter((x) => x.to !== null)
    .map((x) => ({ 球員: nameOf(x.id), 之前名次: x.from ?? "首次上榜", 之後名次: x.to, 進步名次: x.from ? x.from - x.to : null }))
    .sort((a, b) => (b.進步名次 ?? -99) - (a.進步名次 ?? -99));
  return {
    賽季: se.name,
    本場後賽季前五名: after.slice(0, 5).map((r, i) => ({ 名次: i + 1, 球員: nameOf(r.id), 積分: r.points, 勝率: Math.round(r.rate * 100) + "%" })),
    本場出席者名次變化: movers
  };
}

// --- 賽季回顧的事實資料：獎項全部由程式算出 ---
function seasonAwards(seasonId) {
  const se = state.seasons.find((s) => s.id === seasonId);
  const ms = matchesInSeason(seasonId).filter(isFinished);
  const table = computeTable(ms).filter(notGuest);   // 獎項只頒給正式成員
  if (!table.length) return { 說明: "這個賽季還沒有比賽" };

  const sessionsIn = state.sessions
    .filter((s) => (!se || (se.startDate <= s.date && s.date <= se.endDate)) && matchesOf(s.id).some(isFinished))
    .sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);

  // 勝率王：出賽場數至少要有最多場數的 30%（且至少 10 場）
  const maxGames = Math.max(...table.map((r) => r.games));
  const minGames = Math.max(10, Math.ceil(maxGames * 0.3));
  const rateKing = [...table].filter((r) => r.games >= minGames).sort((a, b) => b.rate - a.rate || b.games - a.games)[0];

  // 最佳搭檔：一起打 5 場以上，勝場最多（同勝場比勝率）
  const pairs = {};
  ms.forEach((m) => {
    const aWin = m.scoreA > m.scoreB;
    [[m.teamA, aWin], [m.teamB, !aWin]].forEach(([t, w]) => {
      const k = pairKey(t[0], t[1]);
      pairs[k] = pairs[k] || { ids: [...t], games: 0, wins: 0 };
      pairs[k].games++;
      if (w) pairs[k].wins++;
    });
  });
  const bestPair = Object.values(pairs).filter((p) => p.games >= 5 && !p.ids.some(isGuest))
    .sort((a, b) => b.wins - a.wins || b.wins / b.games - a.wins / a.games)[0];

  // 最佳進步獎：賽季前半 vs 後半的勝率差（兩段都至少 5 場）
  const half = Math.ceil(sessionsIn.length / 2);
  const firstIds = new Set(sessionsIn.slice(0, half).map((s) => s.id));
  const t1 = computeTable(ms.filter((m) => firstIds.has(m.sessionId)));
  const t2 = computeTable(ms.filter((m) => !firstIds.has(m.sessionId)));
  const improve = t2
    .filter(notGuest)
    .map((r2) => ({ r2, r1: t1.find((r) => r.id === r2.id) }))
    .filter(({ r1, r2 }) => r1 && r1.games >= 5 && r2.games >= 5)
    .map(({ r1, r2 }) => ({ id: r2.id, before: r1.rate, after: r2.rate, gain: r2.rate - r1.rate }))
    .sort((a, b) => b.gain - a.gain)[0];

  // 全勤獎：出席場次最多
  const attend = {};
  sessionsIn.forEach((s) => s.attendees.forEach((id) => { if (!isGuest(id)) attend[id] = (attend[id] || 0) + 1; }));
  const topAttend = Object.entries(attend).sort((a, b) => b[1] - a[1])[0];

  // 鐵人獎：出賽場數最多
  const ironman = [...table].sort((a, b) => b.games - a.games)[0];

  const pct = (x) => Math.round(x * 100) + "%";
  return {
    賽季: se ? `${se.name}（${se.startDate} ～ ${se.endDate}）` : "全部紀錄",
    場次數: sessionsIn.length,
    比賽數: ms.length,
    獎項: {
      積分王MVP: { 球員: nameOf(table[0].id), 積分: table[0].points, 戰績: `${table[0].wins}勝${table[0].losses}敗` },
      勝率王: rateKing ? { 球員: nameOf(rateKing.id), 勝率: pct(rateKing.rate), 出賽: rateKing.games, 門檻: `出賽至少 ${minGames} 場` } : "無人達到門檻",
      最佳搭檔: bestPair ? { 組合: bestPair.ids.map(nameOf).join(" ＆ "), 一起出賽: bestPair.games, 勝場: bestPair.wins, 勝率: pct(bestPair.wins / bestPair.games) } : "無組合一起打滿 5 場",
      最佳進步獎: improve && improve.gain > 0 ? { 球員: nameOf(improve.id), 前半季勝率: pct(improve.before), 後半季勝率: pct(improve.after) } : "無",
      全勤獎: topAttend ? { 球員: nameOf(topAttend[0]), 出席場次: topAttend[1], 總場次: sessionsIn.length } : "無",
      鐵人獎: { 球員: nameOf(ironman.id), 出賽場數: ironman.games }
    },
    賽季前五名: table.slice(0, 5).map((r, i) => ({ 名次: i + 1, 球員: nameOf(r.id), 積分: r.points, 勝率: pct(r.rate) }))
  };
}

function playerSeason(seasonId, name) {
  const ms = matchesInSeason(seasonId).filter(isFinished);
  const ids = [...new Set(ms.flatMap((m) => [...m.teamA, ...m.teamB]))];
  const id = idByName(name, ids);
  if (!id) return { 錯誤: `這個賽季找不到「${name}」的比賽` };
  const st = playerStats(id, ms);
  const bestP = rankPairs(st.partners)[0];
  return {
    球員: nameOf(id), 積分: st.points, 戰績: `${st.wins}勝${st.losses}敗`, 勝率: Math.round(st.rate * 100) + "%",
    平均分差: st.avgDiff.toFixed(1), 最佳搭檔: bestP ? `${nameOf(bestP.id)}（${bestP.wins}勝${bestP.games - bestP.wins}敗）` : "無"
  };
}

// --- 工具清單：告訴 AI 有哪些工具可以用（JSON Schema 格式）---
const SESSION_TOOLS = [
  { type: "function", function: { name: "get_session_overview", description: "取得本場次的基本資料：標題、日期、出席人數、比賽數、最激烈的一場、分差最大的一場", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "get_session_standings", description: "取得本場次所有球員的排名：勝敗、本場積分、得失分差、最長連勝", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "get_player_detail", description: "取得某位球員在本場次每一場比賽的搭檔、對手、比分與勝負", parameters: { type: "object", properties: { name: { type: "string", description: "球員名字" } }, required: ["name"] } } },
  { type: "function", function: { name: "get_season_context", description: "取得本場次結束後的賽季前五名，以及出席者的賽季名次變化", parameters: { type: "object", properties: {} } } }
];

const SEASON_TOOLS = [
  { type: "function", function: { name: "get_season_awards", description: "取得賽季的所有獎項得主與數據（積分王、勝率王、最佳搭檔、最佳進步獎、全勤獎、鐵人獎）以及前五名", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "get_player_season", description: "取得某位球員在這個賽季的積分、戰績、勝率、平均分差、最佳搭檔", parameters: { type: "object", properties: { name: { type: "string", description: "球員名字" } }, required: ["name"] } } }
];

// =====================================================
// 步驟 8：產生戰報（Tool Use → 撰寫 → Reflection 核對）
// =====================================================

const TONES = {
  hype: "你是台灣體育台的熱血羽球主播，語氣激昂、充滿臨場感，喜歡用「各位觀眾！」「漂亮！」這類播報用語，把業餘球賽講得像國際大賽一樣精彩。",
  roast: "你是羽球團裡最愛開玩笑的損友，用台灣年輕人的口吻善意吐槽大家的表現，幽默但不刻薄。只能拿球技和比賽結果開玩笑，不可以提到外表、身材、年齡或任何人身攻擊。"
};

const COMMON_RULES = `
寫作規則：
1. 使用繁體中文與台灣用語，篇幅 250 到 350 字，要能直接貼到 LINE 群組，可以用少量 emoji。
2. 你一開始不知道任何比賽數據，必須先呼叫工具查詢。文中所有的人名、數字、比分、勝敗、名次，都只能來自工具回傳的資料，絕對不可以自己編造或推測。
3. 誇張的語氣可以，但事實不能錯。不確定的數字就不要寫。
4. 不要使用 Markdown 標題或表格，直接輸出戰報本文。`;

state.rpType = "session";
state.rpTarget = null;
state.rpTone = "hype";
state.reports = [];
let generating = false;

onSnapshot(collection(db, "reports"), (snap) => {
  state.reports = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdMs || 0) - (a.createdMs || 0));
  renderReport();
}, () => { /* 還沒設定 reports 的規則時會讀取失敗，先忽略 */ });

document.querySelectorAll("[data-report]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.rpType = btn.dataset.report;
    state.rpTarget = null;
    document.querySelectorAll("[data-report]").forEach((b) => b.classList.toggle("active", b === btn));
    $("rpLogCard").classList.add("hidden");
    renderReport();
  });
});

document.querySelectorAll("[data-tone]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.rpTone = btn.dataset.tone;
    document.querySelectorAll("[data-tone]").forEach((b) => b.classList.toggle("on", b === btn));
  });
});

$("rpTarget").addEventListener("change", (e) => {
  state.rpTarget = e.target.value;
  $("rpLogCard").classList.add("hidden");
  renderReport();
});

// 處理過程的紀錄：每一步一行
function logStep(icon, text, cls = "") {
  const li = document.createElement("li");
  li.className = cls;
  li.innerHTML = `<i class="ti ti-${icon}"></i>`;
  const span = document.createElement("span");
  span.textContent = text;
  li.appendChild(span);
  $("rpLog").appendChild(li);
  return li;
}

const TOOL_LABELS = {
  get_session_overview: "查詢場次概況",
  get_session_standings: "查詢本場排名",
  get_player_detail: "查詢球員表現",
  get_season_context: "查詢賽季排名變化",
  get_season_awards: "查詢賽季獎項",
  get_player_season: "查詢球員賽季數據"
};

// 第一階段：Tool Use。讓 AI 自己決定要呼叫哪些工具，直到它寫出戰報
async function writeWithTools(systemPrompt, userPrompt, tools, runTool, toolLog) {
  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt }
  ];
  for (let round = 0; round < 8; round++) {
    let msg = null;
    // 模型偶爾會產生格式錯誤的工具參數，Groq 會直接回傳錯誤，所以失敗時降溫重試
    for (let attempt = 0; attempt < 3 && !msg; attempt++) {
      try {
        msg = await callGroq({
          messages,
          tools,
          tool_choice: round === 0 ? "required" : "auto",   // 第一輪強制先查資料
          parallel_tool_calls: false,                         // 一次只呼叫一個工具，比較不容易出錯
          temperature: attempt === 0 ? 0.8 : 0.3
        });
      } catch (err) {
        const isToolFormat = /tool call|tool_use_failed|parse/i.test(err.message);
        if (!isToolFormat || attempt === 2) throw err;
        logStep("refresh", `工具呼叫格式錯誤，重試第 ${attempt + 1} 次`, "warn");
      }
    }
    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      return msg.content || "";
    }
    messages.push({ role: "assistant", content: msg.content || "", tool_calls: msg.tool_calls });
    for (const call of msg.tool_calls) {
      let args = {};
      try { args = JSON.parse(call.function.arguments || "{}"); } catch { /* 參數壞掉就用空的 */ }
      const result = runTool(call.function.name, args);
      const label = TOOL_LABELS[call.function.name] || call.function.name;
      toolLog.push(call.function.name + (args.name ? `(${args.name})` : ""));
      logStep("tool", `呼叫工具：${label}${args.name ? `「${args.name}」` : ""}`);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  throw new Error("AI 呼叫工具太多次，沒有完成戰報");
}

// 第二階段：Reflection。另一個角色負責核對數字
async function checkFacts(report, facts) {
  const msg = await callGroq({
    messages: [
      { role: "system", content: "你是嚴格的數據核對員。請逐一檢查戰報中提到的每一個人名、數字、比分、勝負、名次與獎項，是否和提供的資料完全一致。誇張的語氣、比喻、形容詞不算錯誤；只有事實錯誤或資料中沒有的數字才算錯。只輸出 JSON，格式為 {\"pass\": true 或 false, \"errors\": [\"錯誤說明\", ...]}，沒有錯誤時 errors 為空陣列。" },
      { role: "user", content: `【資料】\n${JSON.stringify(facts)}\n\n【戰報】\n${report}` }
    ],
    response_format: { type: "json_object" },
    temperature: 0
  });
  try {
    const r = JSON.parse(msg.content);
    return { pass: !!r.pass && (!r.errors || r.errors.length === 0), errors: r.errors || [] };
  } catch {
    return { pass: false, errors: ["核對結果格式錯誤"] };
  }
}

async function rewrite(systemPrompt, report, errors, facts) {
  const msg = await callGroq({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: `以下是你寫的戰報，核對員發現了錯誤。請只修正錯誤的地方，保持原本的語氣與長度，直接輸出修正後的完整戰報。\n\n【錯誤】\n${errors.map((e, i) => `${i + 1}. ${e}`).join("\n")}\n\n【正確資料】\n${JSON.stringify(facts)}\n\n【原本的戰報】\n${report}` }
    ],
    temperature: 0.5
  });
  return msg.content || report;
}

$("rpGenerate").addEventListener("click", async () => {
  if (generating || !state.rpTarget || !ai.key) return;
  generating = true;
  $("rpGenerate").disabled = true;
  $("rpLog").innerHTML = "";
  $("rpLogCard").classList.remove("hidden");

  const type = state.rpType;
  const targetId = state.rpTarget;
  const tone = state.rpTone;
  const toolLog = [];

  try {
    let systemPrompt, userPrompt, tools, runTool, facts;

    if (type === "session") {
      const f = sessionFacts(targetId);
      if (f.matches.length === 0) throw new Error("這個場次還沒有完成的比賽");
      systemPrompt = TONES[tone] + COMMON_RULES;
      userPrompt = `請為羽球團的場次「${f.session.title}」寫一篇戰報。要包含本場 MVP、最精彩的一場比賽，如果有人在賽季排名上進步很多也可以提到。`;
      tools = SESSION_TOOLS;
      runTool = (name, args) => {
        if (name === "get_session_overview") return f.overview;
        if (name === "get_session_standings") return sessionStandings(f);
        if (name === "get_player_detail") return playerDetail(f, args.name);
        if (name === "get_season_context") return seasonContext(f);
        return { 錯誤: "沒有這個工具" };
      };
      // 核對用的完整資料（不管 AI 查了哪些，核對員都看得到全部）
      facts = { 概況: f.overview, 本場排名: sessionStandings(f), 賽季: seasonContext(f) };
    } else {
      const awards = seasonAwards(targetId);
      if (!awards.獎項) throw new Error("這個賽季還沒有比賽");
      systemPrompt = TONES[tone] + COMMON_RULES + "\n5. 這是賽季頒獎典禮的回顧，要逐一介紹每個獎項的得主與他的數據，篇幅可以放寬到 400 字。";
      userPrompt = `請為羽球團的「${awards.賽季}」寫一篇賽季回顧與頒獎詞。`;
      tools = SEASON_TOOLS;
      runTool = (name, args) => {
        if (name === "get_season_awards") return awards;
        if (name === "get_player_season") return playerSeason(targetId, args.name);
        return { 錯誤: "沒有這個工具" };
      };
      facts = awards;
    }

    logStep("robot", `使用模型 ${ai.model}，語氣：${tone === "hype" ? "熱血主播" : "幽默損友"}`);
    let report = await writeWithTools(systemPrompt, userPrompt, tools, runTool, toolLog);
    logStep("pencil", "AI 完成初稿");

    // Reflection：最多核對 3 次、重寫 2 次
    const checks = [];
    let result;
    for (let round = 1; round <= 3; round++) {
      result = await checkFacts(report, facts);
      checks.push(result);
      if (result.pass) {
        logStep("circle-check", `第 ${round} 次核對：數字全部正確`, "ok");
        break;
      }
      const li = logStep("alert-triangle", `第 ${round} 次核對：發現 ${result.errors.length} 處錯誤`, "warn");
      const ul = document.createElement("ul");
      result.errors.forEach((e) => { const x = document.createElement("li"); x.textContent = e; ul.appendChild(x); });
      li.appendChild(ul);
      if (round < 3) {
        report = await rewrite(systemPrompt, report, result.errors, facts);
        logStep("refresh", "AI 依照錯誤清單重寫");
      }
    }

    // 存到資料庫，所有人都看得到
    await addDoc(collection(db, "reports"), {
      type, targetId, tone,
      text: report.trim(),
      passed: result.pass,
      rounds: checks.length,
      corrections: checks.slice(0, -1).flatMap((c) => c.errors).concat(result.pass ? [] : result.errors),
      tools: toolLog,
      model: ai.model,
      createdMs: Date.now(),
      createdAt: serverTimestamp()
    });
    logStep("device-floppy", "戰報已儲存，所有團員都看得到", "ok");
  } catch (err) {
    logStep("x", "失敗：" + (err.code || err.message), "warn");
  } finally {
    generating = false;
    $("rpGenerate").disabled = false;
  }
});

$("rpDelete").addEventListener("click", async () => {
  const id = $("rpResult").dataset.reportId;
  if (!id || !confirm("確定要刪除這篇戰報嗎？刪除後會顯示前一篇（如果有的話）。")) return;
  try {
    await deleteDoc(doc(db, "reports", id));
  } catch (err) {
    alert("刪除失敗：" + err.code);
  }
});

$("rpCopy").addEventListener("click", async () => {
  const text = $("rpText").textContent;
  try {
    await navigator.clipboard.writeText(text);
    $("rpCopy").innerHTML = '<i class="ti ti-check"></i> 已複製';
  } catch {
    // 舊瀏覽器的備用做法
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    $("rpCopy").innerHTML = '<i class="ti ti-check"></i> 已複製';
  }
  setTimeout(() => { $("rpCopy").innerHTML = '<i class="ti ti-copy"></i> 複製到 LINE'; }, 1500);
});

// 畫面：戰報頁
function renderReport() {
  const isSession = state.rpType === "session";
  const sel = $("rpTarget");
  sel.innerHTML = "";
  const options = isSession
    ? state.sessions.filter((s) => matchesOf(s.id).some(isFinished)).map((s) => [s.id, s.title])
    : [...state.seasons.map((s) => [s.id, s.name]), ["all", "全部紀錄"]];
  options.forEach(([v, t]) => {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = t;
    sel.appendChild(o);
  });
  if (!state.rpTarget || !options.some(([v]) => v === state.rpTarget)) {
    const cur = !isSession && currentSeason();
    state.rpTarget = cur ? cur.id : (options[0] ? options[0][0] : null);
  }
  sel.value = state.rpTarget || "";
  $("rpTargetIcon").className = "ti " + (isSession ? "ti-list-details" : "ti-flag");

  // 管理員才看得到「產生戰報」
  $("rpControls").classList.toggle("hidden", !state.user);
  $("rpGenerate").classList.toggle("hidden", !ai.key);
  $("rpNoKey").textContent = ai.key ? "" : "這台裝置還沒設定 Groq API Key，請到後台「AI 設定」輸入";
  $("rpGenerate").innerHTML = `<i class="ti ti-sparkles"></i> 產生${isSession ? "戰報" : "賽季回顧"}`;

  // 顯示這個場次或賽季最新的一篇
  const report = state.reports.find((r) => r.type === state.rpType && r.targetId === state.rpTarget);
  $("rpResult").classList.toggle("hidden", !report);
  $("rpEmpty").classList.toggle("hidden", !!report || !state.rpTarget);
  if (!report) return;

  $("rpResult").dataset.reportId = report.id;
  $("rpDelete").classList.toggle("hidden", !state.user);
  const versions = state.reports.filter((r) => r.type === state.rpType && r.targetId === state.rpTarget).length;
  $("rpVersions").textContent = versions > 1 ? `共 ${versions} 篇，顯示最新的一篇` : "";

  const when = new Date(report.createdMs).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  $("rpMeta").textContent = `${report.tone === "hype" ? "熱血主播" : "幽默損友"} · ${report.model} · ${when}`;
  $("rpText").textContent = report.text;

  const check = $("rpCheck");
  check.innerHTML = "";
  const line = document.createElement("div");
  line.className = report.passed ? "ok" : "warn";
  line.innerHTML = `<i class="ti ti-${report.passed ? "circle-check" : "alert-triangle"}"></i>`;
  const t = document.createElement("span");
  t.textContent = report.passed
    ? `AI 已核對數字：全部正確（核對 ${report.rounds} 次${report.rounds > 1 ? `，修正 ${report.corrections.length} 處` : ""}）`
    : `AI 核對後仍有 ${report.corrections.length} 處疑慮，請自行確認`;
  line.appendChild(t);
  check.appendChild(line);
  if (report.tools && report.tools.length) {
    const tl = document.createElement("div");
    tl.className = "hint";
    tl.textContent = "AI 呼叫的工具：" + report.tools.join("、");
    check.appendChild(tl);
  }
}

// =====================================================
// 分享：把排名和比賽結果畫成圖片，存檔或分享到 LINE
// 用 canvas 自己畫，不需要額外套件，照片頭像也不會有跨網域問題
// =====================================================

const SHARE_FONT = '-apple-system, "PingFang TC", "Microsoft JhengHei", "Noto Sans TC", sans-serif';

// 名字太長就截斷，加上「…」
function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}

// 共用的畫布：深色背景、標題、頁尾網址
function shareCanvas(title, sub, rows, rowH, drawRow) {
  const W = 1080;
  const top = 250;
  const H = top + rows.length * rowH + 140;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#111827";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#C6F432";
  ctx.fillRect(0, 0, W, 12);
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#C6F432";
  ctx.font = `600 34px ${SHARE_FONT}`;
  ctx.fillText("🏸 羽球團", 60, 80);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 54px ${SHARE_FONT}`;
  ctx.fillText(fitText(ctx, title, W - 120), 60, 150);
  ctx.fillStyle = "#9CA3AF";
  ctx.font = `400 32px ${SHARE_FONT}`;
  ctx.fillText(sub, 60, 205);
  rows.forEach((r, i) => {
    const y = top + i * rowH;
    if (i % 2 === 0) {
      ctx.fillStyle = "#1F2937";
      ctx.fillRect(40, y, W - 80, rowH - 8);
    }
    drawRow(ctx, r, i, y + (rowH - 8) / 2, W);
  });
  ctx.fillStyle = "#6B7280";
  ctx.font = `400 26px ${SHARE_FONT}`;
  ctx.textAlign = "center";
  ctx.fillText("yenchen-h.github.io/badminton-season", W / 2, H - 60);
  ctx.textAlign = "left";
  return cv;
}

// 先把成員照片載入成圖片，畫頭像時才拿得到
function loadPhotos(ids) {
  const photos = {};
  return Promise.all(ids.map((id) => new Promise((resolve) => {
    const m = memberOf(id);
    if (!m || !m.photo) return resolve();
    const img = new Image();
    img.onload = () => { photos[id] = img; resolve(); };
    img.onerror = () => resolve();   // 照片壞掉就改用文字頭像
    img.src = m.photo;
  }))).then(() => photos);
}

// 在畫布上畫圓形頭像：有照片用照片，沒有就用彩色圓底＋名字第一個字
function drawAvatar(ctx, id, cx, cy, r, photos) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  if (photos[id]) {
    ctx.clip();
    ctx.drawImage(photos[id], cx - r, cy - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = colorOf(id);
    ctx.fill();
    const m = memberOf(id);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `600 ${Math.round(r * 0.9)}px ${SHARE_FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(m ? Array.from(m.name)[0].toUpperCase() : "?", cx, cy + 2);
  }
  ctx.restore();
  ctx.textAlign = "left";
}

// 排名圖：名次、頭像、名字、戰績、積分
async function rankImage(session, matches) {
  const table = computeTable(matches);
  const photos = await loadPhotos(table.map((r) => r.id));
  return shareCanvas(session.title, `${dateLabel(session.date)} · 當天排名`, table, 96, (ctx, r, i, y, W) => {
    ctx.font = `700 40px ${SHARE_FONT}`;
    ctx.fillStyle = i < 3 ? "#C6F432" : "#9CA3AF";
    ctx.textAlign = "center";
    ctx.fillText(String(i + 1), 100, y);
    ctx.textAlign = "left";
    drawAvatar(ctx, r.id, 180, y, 32, photos);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `600 40px ${SHARE_FONT}`;
    ctx.fillText(fitText(ctx, nameOf(r.id), 380), 232, y);
    ctx.fillStyle = "#E5E7EB";
    ctx.font = `400 34px ${SHARE_FONT}`;
    ctx.fillText(`${r.wins} 勝 ${r.losses} 敗`, 640, y);
    ctx.textAlign = "right";
    ctx.fillStyle = "#C6F432";
    ctx.font = `700 38px ${SHARE_FONT}`;
    ctx.fillText(`+${r.points}`, W - 80, y);
    ctx.textAlign = "left";
  });
}

// 比賽結果圖：場次、兩隊、比分，勝隊亮色加「勝」
function resultsImage(session, matches) {
  const ms = matches.filter(isFinished);
  const counter = {};
  const rows = ms.map((m) => {
    counter[m.court] = (counter[m.court] || 0) + 1;
    return { m, label: `${m.court}${counter[m.court]}` };
  });
  return shareCanvas(session.title, `${dateLabel(session.date)} · 比賽結果（${ms.length} 場）`, rows, 110, (ctx, { m, label }, i, y, W) => {
    const aWin = m.scoreA > m.scoreB;
    ctx.font = `400 28px ${SHARE_FONT}`;
    ctx.fillStyle = "#6B7280";
    ctx.fillText(label, 64, y);
    const team = (ids, x, align, win) => {
      ctx.textAlign = align;
      ctx.font = `${win ? 700 : 400} 34px ${SHARE_FONT}`;
      ctx.fillStyle = win ? "#FFFFFF" : "#9CA3AF";
      const txt = fitText(ctx, ids.map(nameOf).join("、"), 300);
      ctx.fillText(txt, x, y);
      if (win) {
        const w = ctx.measureText(txt).width;
        const bx = align === "left" ? x + w + 12 : x - w - 60;
        ctx.fillStyle = "#C6F432";
        ctx.fillRect(bx, y - 22, 48, 44);
        ctx.fillStyle = "#111827";
        ctx.font = `700 28px ${SHARE_FONT}`;
        ctx.textAlign = "center";
        ctx.fillText("勝", bx + 24, y + 1);
      }
      ctx.textAlign = "left";
    };
    team(m.teamA, 140, "left", aWin);
    team(m.teamB, W - 80, "right", !aWin);
    ctx.textAlign = "center";
    ctx.font = `700 42px ${SHARE_FONT}`;
    ctx.fillStyle = aWin ? "#C6F432" : "#6B7280";
    ctx.fillText(String(m.scoreA), W / 2 - 40, y);
    ctx.fillStyle = "#6B7280";
    ctx.fillText(":", W / 2, y);
    ctx.fillStyle = aWin ? "#6B7280" : "#C6F432";
    ctx.fillText(String(m.scoreB), W / 2 + 40, y);
    ctx.textAlign = "left";
  });
}

// 給 LINE 的純文字版本（電腦沒辦法直接分享圖片時使用）
function shareText(kind, session, matches) {
  const head = `🏸 ${session.title}（${dateLabel(session.date)}）`;
  if (kind === "rank") {
    const lines = computeTable(matches).map((r, i) => `${i + 1}. ${nameOf(r.id)}　${r.wins}勝${r.losses}敗　+${r.points}`);
    return [head, "【當天排名】", ...lines].join("\n");
  }
  const lines = matches.filter(isFinished).map((m) => {
    const aWin = m.scoreA > m.scoreB;
    const a = m.teamA.map(nameOf).join("、") + (aWin ? "（勝）" : "");
    const b = m.teamB.map(nameOf).join("、") + (aWin ? "" : "（勝）");
    return `${m.court}場　${a} ${m.scoreA}:${m.scoreB} ${b}`;
  });
  return [head, "【比賽結果】", ...lines].join("\n");
}

// 依按鈕位置找出要分享哪個場次、哪些比賽
function shareSource(where) {
  const s = where.startsWith("today") ? currentSession() : state.sessions.find((x) => x.id === state.historyId);
  if (!s) return null;
  return { session: s, matches: matchesOf(s.id).filter(isFinished), kind: where.endsWith("rank") ? "rank" : "done" };
}

function canvasToFile(cv, name) {
  return new Promise((resolve) => cv.toBlob((blob) => resolve(new File([blob], name, { type: "image/png" })), "image/png"));
}

async function saveShareImage(where) {
  const src = shareSource(where);
  if (!src || src.matches.length === 0) return alert("還沒有完成的比賽");
  const cv = src.kind === "rank" ? await rankImage(src.session, src.matches) : resultsImage(src.session, src.matches);
  const name = `${src.session.title}_${src.kind === "rank" ? "排名" : "比賽結果"}.png`.replace(/[\\/:*?"<>|]/g, "_");
  const file = await canvasToFile(cv, name);
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function shareToLine(where) {
  const src = shareSource(where);
  if (!src || src.matches.length === 0) return alert("還沒有完成的比賽");
  const cv = src.kind === "rank" ? await rankImage(src.session, src.matches) : resultsImage(src.session, src.matches);
  const name = `${src.kind === "rank" ? "排名" : "比賽結果"}.png`;
  const file = await canvasToFile(cv, name);
  // 手機、平板：叫出系統分享選單，裡面可以選 LINE，直接傳圖片
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: src.session.title });
      return;
    } catch (err) {
      if (err.name === "AbortError") return;   // 使用者自己關掉分享選單
    }
  }
  // 電腦：改用 LINE 的文字分享
  const text = shareText(src.kind, src.session, src.matches);
  window.open("https://line.me/R/share?text=" + encodeURIComponent(text), "_blank", "noopener");
}

document.querySelectorAll(".share-btns").forEach((box) => {
  const where = box.dataset.share;
  const img = document.createElement("button");
  img.className = "icon-btn";
  img.title = "存成圖片";
  img.setAttribute("aria-label", "存成圖片");
  img.innerHTML = '<i class="ti ti-photo-down"></i>';
  img.addEventListener("click", () => saveShareImage(where));
  const line = document.createElement("button");
  line.className = "icon-btn line-btn";
  line.title = "分享到 LINE";
  line.setAttribute("aria-label", "分享到 LINE");
  line.innerHTML = '<i class="ti ti-brand-line"></i>';
  line.addEventListener("click", () => shareToLine(where));
  box.append(img, line);
});

// =====================================================
// 平板、大螢幕：依螢幕大小把整個介面等比例放大
// 手機維持原樣；觸控平板放大 1.2 倍；電腦螢幕越寬放越大（最多 1.25 倍）
// =====================================================

function fitScale() {
  const w = window.innerWidth;
  const touch = window.matchMedia("(pointer: coarse)").matches;
  let z = 1;
  if (w >= 768) z = touch ? 1.2 : Math.min(1.25, Math.max(1, w / 1400));
  document.documentElement.style.zoom = z === 1 ? "" : String(z);
}
fitScale();
window.addEventListener("resize", fitScale);
