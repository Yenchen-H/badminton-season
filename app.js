// =====================================================
// 羽球團賽季管理系統 app.js
// 步驟 4：畫面框架、分頁切換、管理員登入、成員管理
// 步驟 5：場次（標題、日期）、出席勾選、智慧分組、各場地分開排賽、輸入比分
//        頭像（上傳照片或文字頭像）、今日上場次數徽章、響應式版面
// 步驟 6：賽季管理、排行榜、歷史紀錄、管理員修改／刪除比分
// 步驟 7：個人分析（數字卡片、積分走勢、最近戰績、最佳搭檔、對手分析）
// =====================================================

// ---------- 1. 載入 Firebase ----------
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, writeBatch,
  onSnapshot, query, orderBy, where, serverTimestamp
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
document.querySelectorAll(".seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const name = btn.dataset.admin;
    document.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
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

function renderAdminMembers() {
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

    const actions = document.createElement("div");
    actions.className = "actions";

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

  $("memberCount").textContent = members.length;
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
  const s = currentSession();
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
        date, title, attendees, updatedAt: serverTimestamp()
      });
      // 日期改了的話，這個場次的比賽日期也要一起改
      if (date !== currentSession().date) {
        state.matches.forEach((m) => batch.update(doc(db, "matches", m.id), { date }));
      }
      await batch.commit();
      state.mode = "view";
      renderToday();
    } else {
      const ref = await addDoc(collection(db, "sessions"), {
        date, title, attendees,
        seq: Date.now(),
        createdAt: serverTimestamp()
      });
      state.mode = "view";
      selectSession(ref.id, true);
      // 新場次：所有場地各排第一場
      const courts = COURT_NAMES.slice(0, courtCount(attendees.length));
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

// 統計目前場次每個人的上場次數、搭檔次數、勝場
function sessionStats() {
  const plays = {};
  const partners = {};
  const wins = {};
  state.matches.forEach((m) => {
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

  const { plays, partners } = sessionStats();
  let available = session.attendees.filter((id) => !busy.has(id));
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
  }
}

// 管理員可以取消還沒打的比賽（例如分錯組）
async function cancelMatch(matchId) {
  if (!confirm("確定要取消這場比賽嗎？")) return;
  try {
    await deleteDoc(doc(db, "matches", matchId));
  } catch (err) {
    alert("取消失敗：" + err.code);
  }
}

// =====================================================
// 畫面：今日頁
// =====================================================

function todaySub() {
  const s = currentSession();
  if (state.mode !== "view" || !s) return dateLabel(todayStr());
  const c = courtCount(s.attendees.length);
  return `${dateLabel(s.date)} · 出席 ${s.attendees.length} 人 · ${c} 個場地`;
}

function renderToday() {
  renderSessionSelect();
  const showForm = state.mode !== "view" || !currentSession();
  $("todaySetup").classList.toggle("hidden", !showForm);
  $("todayLive").classList.toggle("hidden", showForm);
  if (showForm) renderSetup();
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
  sel.value = state.mode === "new" || !state.currentId ? "__new" : state.currentId;
}

// 出席勾選表單
function renderSetup() {
  const editing = state.mode === "edit";
  $("formTitle").textContent = editing ? "編輯場次" : "新增場次";
  $("startBtn").textContent = editing ? "儲存" : "開始比賽";
  $("cancelEditBtn").classList.toggle("hidden", !(editing || state.sessions.length));

  const box = $("attendChips");
  box.innerHTML = "";
  activeMembers().forEach((m) => {
    const item = document.createElement("button");
    item.className = "pick" + (state.selected.has(m.id) ? " on" : "");
    const name = document.createElement("span");
    name.className = "pick-name";
    name.textContent = m.name;
    item.append(avatarEl(m.id, 46), name);
    item.addEventListener("click", () => {
      if (state.selected.has(m.id)) state.selected.delete(m.id);
      else state.selected.add(m.id);
      renderSetup();
    });
    box.appendChild(item);
  });

  const n = state.selected.size;
  const c = courtCount(n);
  $("selCount").textContent = n;
  $("courtInfo").textContent = c === 0 ? "至少需要 4 人" : `使用 ${c} 個場地`;
}

// 一位球員：頭像（含上場次數）＋名字
function playerEl(id, plays, alignRight = false) {
  const row = document.createElement("div");
  row.className = "player" + (alignRight ? " right" : "");
  const name = document.createElement("span");
  name.textContent = nameOf(id);
  row.append(avatarEl(id, 34, plays[id] || 0), name);
  return row;
}

function renderLive() {
  const s = currentSession();
  const courts = COURT_NAMES.slice(0, courtCount(s.attendees.length));
  const { plays, wins } = sessionStats();
  const unfinished = state.matches.filter((m) => !isFinished(m));
  const busy = new Set(unfinished.flatMap((m) => [...m.teamA, ...m.teamB]));

  // --- 場地卡片 ---
  const courtsBox = $("courts");
  courtsBox.innerHTML = "";
  courtsBox.classList.toggle("two", courts.length === 2);

  courts.forEach((court) => {
    const courtMatches = state.matches.filter((m) => m.court === court);
    const current = courtMatches.find((m) => !isFinished(m));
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
      btn.innerHTML = `<i class="ti ti-player-play"></i> 排 ${court} 場下一場`;
      btn.addEventListener("click", () => scheduleNext([court]));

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
        <button class="btn small cancel hidden">取消</button>
        <button class="btn primary small save">完成</button>
      </div>`;

    const [teamAEl, teamBEl] = card.querySelectorAll(".team");
    current.teamA.forEach((id) => teamAEl.appendChild(playerEl(id, plays)));
    current.teamB.forEach((id) => teamBEl.appendChild(playerEl(id, plays, true)));

    const [inA, inB] = card.querySelectorAll("input");
    const msg = card.querySelector(".error");
    card.querySelector(".save").addEventListener("click", () => saveScore(current.id, inA, inB, msg));
    [inA, inB].forEach((el) => el.addEventListener("input", () => { msg.textContent = ""; }));

    if (state.user) {
      const cancelBtn = card.querySelector(".cancel");
      cancelBtn.classList.remove("hidden");
      cancelBtn.addEventListener("click", () => cancelMatch(current.id));
    }
    courtsBox.appendChild(card);
  });

  // --- 休息中 ---
  const restBox = $("restList");
  restBox.innerHTML = "";
  const resting = s.attendees
    .filter((id) => !busy.has(id))
    .sort((a, b) => (plays[a] || 0) - (plays[b] || 0));
  $("restCard").classList.toggle("hidden", resting.length === 0);
  resting.forEach((id) => {
    const item = document.createElement("div");
    item.className = "rest-item";
    const name = document.createElement("span");
    name.textContent = nameOf(id);
    item.append(avatarEl(id, 40, plays[id] || 0), name);
    restBox.appendChild(item);
  });

  // --- 上場次數摘要 ---
  const counts = s.attendees.map((id) => plays[id] || 0);
  $("playSummary").textContent = state.matches.length
    ? `上場次數：最少 ${Math.min(...counts)} 場、最多 ${Math.max(...counts)} 場`
    : "";

  // --- 即時排行 ---
  const rankBox = $("tonightRank");
  rankBox.innerHTML = "";
  const ranked = [...s.attendees].sort((a, b) =>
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
    const aWin = m.scoreA > m.scoreB;
    const row = document.createElement("div");
    row.className = "done-row";
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = `${m.court} 場`;
    const ta = document.createElement("span");
    ta.textContent = m.teamA.map(nameOf).join("、");
    if (aWin) ta.classList.add("win");
    const sc = document.createElement("span");
    sc.className = "sc mono";
    sc.textContent = `${m.scoreA}:${m.scoreB}`;
    const tb = document.createElement("span");
    tb.className = "r";
    tb.textContent = m.teamB.map(nameOf).join("、");
    if (!aWin) tb.classList.add("win");
    row.append(tag, ta, sc, tb);
    doneBox.appendChild(row);
  });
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
  const table = computeTable(matches);
  if (table.length === 0) {
    list.innerHTML = '<p class="hint" style="padding:12px 0">這段期間還沒有比賽紀錄</p>';
    return;
  }

  table.forEach((r, i) => {
    const row = document.createElement("div");
    row.className = "rank-line" + (i === 0 ? " first" : "");

    const rk = document.createElement("span");
    rk.className = "rk mono";
    rk.textContent = i + 1;

    const who = document.createElement("span");
    who.className = "who";
    const nm = document.createElement("span");
    nm.textContent = nameOf(r.id);
    who.append(avatarEl(r.id, 32), nm);

    const pts = document.createElement("span");
    pts.className = "pts mono r";
    pts.textContent = r.points;

    const rate = document.createElement("span");
    rate.className = "rate r";
    const pct = Math.round(r.rate * 100);
    rate.innerHTML = `<span class="mono">${pct}%</span><span class="rec">${r.wins}勝${r.losses}敗</span><span class="bar"><span style="width:${pct}%"></span></span>`;

    row.append(rk, who, pts, rate);
    list.appendChild(row);
  });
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
  const aWin = fin && m.scoreA > m.scoreB;
  const ta = document.createElement("span");
  ta.textContent = m.teamA.map(nameOf).join("、");
  if (fin && aWin) ta.classList.add("win");
  const sc = document.createElement("span");
  sc.className = "sc mono";
  sc.textContent = fin ? `${m.scoreA}:${m.scoreB}` : "未完成";
  const tb = document.createElement("span");
  tb.className = "r";
  tb.textContent = m.teamB.map(nameOf).join("、");
  if (fin && !aWin) tb.classList.add("win");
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
function rankPairs(obj, highFirst = true) {
  return Object.entries(obj)
    .filter(([, v]) => v.games >= MIN_TOGETHER)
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

  const matches = matchesInSeason(state.anaSeason);

  // --- 球員選單：這段期間有出賽的人，依積分排 ---
  const table = computeTable(matches);
  const ps = $("anaPlayer");
  ps.innerHTML = "";
  const ids = table.map((r) => r.id);
  activeMembers().forEach((m) => { if (!ids.includes(m.id)) ids.push(m.id); });
  ids.forEach((id) => {
    const o = document.createElement("option");
    o.value = id;
    o.textContent = nameOf(id);
    ps.appendChild(o);
  });
  if (!state.anaPlayer || !ids.includes(state.anaPlayer)) state.anaPlayer = ids[0] || null;
  ps.value = state.anaPlayer || "";

  const st = state.anaPlayer ? playerStats(state.anaPlayer, matches) : null;
  const empty = !st || st.games === 0;
  $("anaEmpty").classList.toggle("hidden", !empty);
  $("anaBody").classList.toggle("hidden", empty);
  if (empty) return;

  // --- 數字卡片 ---
  $("stPts").textContent = st.points;
  $("stRate").textContent = Math.round(st.rate * 100) + "%";
  $("stGames").textContent = `${st.wins}勝${st.losses}敗`;
  $("stDiff").textContent = (st.avgDiff > 0 ? "+" : "") + st.avgDiff.toFixed(1);

  renderTrendChart(st, matches);

  // --- 最近 10 場 ---
  const formBox = $("anaForm");
  formBox.innerHTML = "";
  st.results.slice(-10).forEach((w) => {
    const dot = document.createElement("span");
    dot.className = "dot " + (w ? "w" : "l");
    dot.textContent = w ? "勝" : "敗";
    formBox.appendChild(dot);
  });
  // 目前的連勝或連敗
  let streak = 0;
  const last = st.results[st.results.length - 1];
  for (let i = st.results.length - 1; i >= 0 && st.results[i] === last; i--) streak++;
  $("anaStreak").textContent = `目前 ${streak} 連${last ? "勝" : "敗"}`;

  // --- 搭檔、對手 ---
  renderPairList($("anaPartners"), rankPairs(st.partners).slice(0, 5), "搭檔");
  const opp = rankPairs(st.opponents);
  const oppBox = $("anaOpponents");
  oppBox.innerHTML = "";
  if (opp.length === 0) {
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
    <p class="hint">共 ${points.length} 個場次，累積 ${lastP.value} 分</p>`;
}
