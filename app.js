// =====================================================
// 羽球團賽季管理系統 app.js
// 步驟 4：畫面框架、分頁切換、管理員登入、成員管理
// 步驟 5：出席勾選、智慧分組、輸入比分、響應式版面
// =====================================================

// ---------- 1. 載入 Firebase ----------
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getFirestore, collection, addDoc, updateDoc, setDoc, deleteDoc, doc,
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

// ---------- 3. 全站共用的資料 ----------
const state = {
  members: [],          // 所有成員（包含已刪除的）
  user: null,           // 目前登入的管理員，沒登入就是 null
  session: null,        // 今天的打球日資料（出席名單）
  matches: [],          // 今天的所有比賽
  selected: new Set(),  // 出席勾選畫面中，目前被選取的人
  editingAttendance: false
};

// 今天的日期字串，例如 "2026-12-11"（用台灣當地時間）
const TODAY = new Date().toLocaleDateString("sv-SE");
const COURT_NAMES = ["A", "B"];

// ---------- 4. 前台：下方分頁切換 ----------
const viewTitles = { today: "今日", rank: "排行榜", analysis: "個人分析", report: "AI 戰報" };

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const name = btn.dataset.view;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("hidden", v.id !== "view-" + name));
    $("pageTitle").textContent = viewTitles[name];
  });
});

// 標題下方顯示今天日期，例如「12/11 週四」
const weekday = ["日", "一", "二", "三", "四", "五", "六"];
const now = new Date();
$("pageSub").textContent = `${now.getMonth() + 1}/${now.getDate()} 週${weekday[now.getDay()]}`;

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
// 在密碼框按 Enter 也能登入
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
});

// ---------- 8. 成員：即時監聽 ----------
const membersQuery = query(collection(db, "members"), orderBy("createdAt"));

onSnapshot(membersQuery, (snapshot) => {
  state.members = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  renderAdminMembers();
  renderToday();
});

// 只取「還在團裡」的成員
function activeMembers() {
  return state.members.filter((m) => m.active);
}

// ---------- 9. 成員：新增 ----------
async function addMember() {
  const input = $("newName");
  const name = input.value.trim();
  if (name === "") return;

  // 檢查是否重複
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

// ---------- 10. 成員：編輯名字 ----------
async function renameMember(id, newName) {
  newName = newName.trim();
  if (newName === "") return;
  try {
    await updateDoc(doc(db, "members", id), { name: newName });
  } catch (err) {
    alert("修改失敗：" + err.code);
  }
}

// ---------- 11. 成員：刪除（其實是標記為不活躍） ----------
async function removeMember(id, name) {
  if (!confirm(`確定要刪除「${name}」嗎？\n（過去的比賽紀錄會保留）`)) return;
  try {
    await updateDoc(doc(db, "members", id), { active: false });
  } catch (err) {
    alert("刪除失敗：" + err.code);
  }
}

// ---------- 12. 畫面：後台成員清單 ----------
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

    const nameSpan = document.createElement("span");
    nameSpan.textContent = m.name;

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
    row.append(nameSpan, actions);
    list.appendChild(row);
  });

  $("memberCount").textContent = members.length;
}

// 按下編輯：把名字換成輸入框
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
// 步驟 5：今日頁
// =====================================================

// ---------- 13. 小工具 ----------
// 用成員 ID 查名字
function nameOf(id) {
  const m = state.members.find((x) => x.id === id);
  return m ? m.name : "（已刪除）";
}

// 依出席人數決定場地數：4～9 人 1 個場地，10 人以上 2 個場地
function courtCount(n) {
  if (n < 4) return 0;
  return n >= 10 ? 2 : 1;
}

// 把兩個人的 ID 排序後接起來，當作「這對搭檔」的代號
// 例如 A 和 B、B 和 A 都會變成同一個代號 "A|B"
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

// 比賽是否已經有比分
function isFinished(m) {
  return m.scoreA !== null && m.scoreA !== undefined;
}

// ---------- 14. 即時監聽：今天的打球日、今天的比賽 ----------
onSnapshot(doc(db, "sessions", TODAY), (snap) => {
  state.session = snap.exists() ? snap.data() : null;
  if (state.session && !state.editingAttendance) {
    state.selected = new Set(state.session.attendees);
  }
  renderToday();
});

onSnapshot(query(collection(db, "matches"), where("date", "==", TODAY)), (snap) => {
  state.matches = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => a.seq - b.seq);
  renderToday();
});

// ---------- 15. 統計今天每個人的上場次數、搭檔次數、勝場 ----------
function todayStats() {
  const plays = {};    // 上場次數
  const partners = {}; // 搭檔次數
  const wins = {};     // 勝場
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

// ---------- 16. 智慧分組的核心 ----------
// 從可上場的人裡面挑 4 個：上場次數少的優先，次數一樣就隨機
function pickFour(available, plays) {
  return shuffle(available)
    .sort((a, b) => (plays[a] || 0) - (plays[b] || 0))
    .slice(0, 4);
}

// 4 個人有 3 種分隊方式，選「今天搭檔過最少次」的那一種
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

// 按下「排下一場」
async function scheduleNext() {
  const attendees = state.session.attendees;
  const courts = COURT_NAMES.slice(0, courtCount(attendees.length));
  const unfinished = state.matches.filter((m) => !isFinished(m));

  // 正在場上的人
  const busy = new Set(unfinished.flatMap((m) => [...m.teamA, ...m.teamB]));
  // 空著的場地
  const freeCourts = courts.filter((c) => !unfinished.some((m) => m.court === c));

  if (freeCourts.length === 0) {
    alert("所有場地都還在比賽中，請先輸入比分");
    return;
  }

  const { plays, partners } = todayStats();
  let available = attendees.filter((id) => !busy.has(id));
  const newMatches = [];

  for (const court of freeCourts) {
    if (available.length < 4) break;
    const four = pickFour(available, plays);
    const [teamA, teamB] = bestPairing(four, partners);

    newMatches.push({ court, teamA, teamB });

    // 更新暫存的統計，讓第二個場地的分組也考慮到第一個場地
    four.forEach((id) => { plays[id] = (plays[id] || 0) + 1; });
    partners[pairKey(...teamA)] = (partners[pairKey(...teamA)] || 0) + 1;
    partners[pairKey(...teamB)] = (partners[pairKey(...teamB)] || 0) + 1;
    available = available.filter((id) => !four.includes(id));
  }

  if (newMatches.length === 0) {
    alert("可上場的人數不足 4 人");
    return;
  }

  try {
    for (let i = 0; i < newMatches.length; i++) {
      await addDoc(collection(db, "matches"), {
        date: TODAY,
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

$("nextBtn").addEventListener("click", scheduleNext);

// ---------- 17. 出席勾選 ----------
$("startBtn").addEventListener("click", async () => {
  const attendees = [...state.selected];
  if (attendees.length < 4) {
    alert("至少需要 4 人才能開始");
    return;
  }
  const isFirstTime = !state.session;
  try {
    await setDoc(doc(db, "sessions", TODAY), {
      date: TODAY,
      attendees: attendees,
      updatedAt: serverTimestamp()
    }, { merge: true });
    state.editingAttendance = false;
    // 第一次開始時，自動排第一場
    if (isFirstTime && state.matches.length === 0) {
      state.session = { date: TODAY, attendees };
      await scheduleNext();
    }
    renderToday();
  } catch (err) {
    alert("儲存失敗：" + err.code);
  }
});

$("editAttendBtn").addEventListener("click", () => {
  state.editingAttendance = true;
  state.selected = new Set(state.session.attendees);
  renderToday();
});

$("cancelEditBtn").addEventListener("click", () => {
  state.editingAttendance = false;
  state.selected = new Set(state.session.attendees);
  renderToday();
});

// ---------- 18. 輸入比分 ----------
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

// ---------- 19. 畫面：今日頁 ----------
function renderToday() {
  const showSetup = !state.session || state.editingAttendance;
  $("todaySetup").classList.toggle("hidden", !showSetup);
  $("todayLive").classList.toggle("hidden", showSetup);

  if (showSetup) {
    renderSetup();
  } else {
    renderLive();
  }
}

function renderSetup() {
  const box = $("attendChips");
  box.innerHTML = "";
  activeMembers().forEach((m) => {
    const chip = document.createElement("button");
    chip.className = "chip" + (state.selected.has(m.id) ? " on" : "");
    chip.textContent = m.name;
    chip.addEventListener("click", () => {
      if (state.selected.has(m.id)) state.selected.delete(m.id);
      else state.selected.add(m.id);
      renderSetup();
    });
    box.appendChild(chip);
  });

  const n = state.selected.size;
  const c = courtCount(n);
  $("selCount").textContent = n;
  $("courtInfo").textContent = c === 0 ? "至少需要 4 人" : `使用 ${c} 個場地`;

  const editing = state.editingAttendance;
  $("startBtn").textContent = editing ? "儲存出席" : "開始分組";
  $("cancelEditBtn").classList.toggle("hidden", !editing);
  $("pageSub").textContent = `${todayLabel()} · 尚未開始`;
}

function renderLive() {
  const attendees = state.session.attendees;
  const courts = COURT_NAMES.slice(0, courtCount(attendees.length));
  const { plays, wins } = todayStats();

  $("pageSub").textContent = `${todayLabel()} · 出席 ${attendees.length} 人 · ${courts.length} 個場地`;

  // --- 場地卡片 ---
  const courtsBox = $("courts");
  courtsBox.innerHTML = "";
  courtsBox.classList.toggle("two", courts.length === 2);

  courts.forEach((court) => {
    const courtMatches = state.matches.filter((m) => m.court === court);
    const current = courtMatches.find((m) => !isFinished(m));
    const card = document.createElement("div");
    card.className = "court-card";

    if (!current) {
      card.innerHTML = `<div class="court-head"><span>${court} 場</span></div>
        <div class="court-empty">場地空著，按「排下一場」</div>`;
      courtsBox.appendChild(card);
      return;
    }

    const no = courtMatches.indexOf(current) + 1;
    card.innerHTML = `
      <div class="court-head"><span>${court} 場 · 第 ${no} 場</span><span class="live-dot">● LIVE</span></div>
      <div class="court-body">
        <div class="team"></div>
        <div class="score-box">
          <input type="number" inputmode="numeric" min="0" max="99" placeholder="0">
          <span>:</span>
          <input type="number" inputmode="numeric" min="0" max="99" placeholder="0">
        </div>
        <div class="team right"></div>
      </div>
      <div class="court-foot">
        <p class="error"></p>
        <button class="btn small cancel hidden">取消</button>
        <button class="btn primary small save">完成</button>
      </div>`;

    const [teamAEl, teamBEl] = card.querySelectorAll(".team");
    teamAEl.textContent = current.teamA.map(nameOf).join("\n");
    teamBEl.textContent = current.teamB.map(nameOf).join("\n");
    teamAEl.style.whiteSpace = teamBEl.style.whiteSpace = "pre-line";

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

  // --- 今晚即時排行 ---
  const rankBox = $("tonightRank");
  rankBox.innerHTML = "";
  const ranked = [...attendees].sort((a, b) =>
    (wins[b] || 0) - (wins[a] || 0) || (plays[a] || 0) - (plays[b] || 0)
  );
  ranked.forEach((id, i) => {
    const row = document.createElement("div");
    row.className = "rank-row";
    const left = document.createElement("span");
    left.innerHTML = `<span class="rk mono">${i + 1}</span>`;
    left.append(nameOf(id));
    const right = document.createElement("span");
    right.className = "mono muted";
    right.textContent = `${wins[id] || 0} 勝 / ${plays[id] || 0} 場`;
    row.append(left, right);
    rankBox.appendChild(row);
  });

  // --- 休息中 ---
  const busy = new Set(state.matches.filter((m) => !isFinished(m)).flatMap((m) => [...m.teamA, ...m.teamB]));
  const resting = attendees.filter((id) => !busy.has(id)).map(nameOf);
  $("restInfo").textContent = resting.length ? `休息中：${resting.join("、")}` : "";

  // --- 今晚已完成 ---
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

// 例如「12/11 週四」
function todayLabel() {
  const d = new Date();
  return `${d.getMonth() + 1}/${d.getDate()} 週${weekday[d.getDay()]}`;
}
