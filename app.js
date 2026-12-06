const firebaseConfig = {
  apiKey: "AIzaSyDxSnrP2IM3TnfasEzfp1ffP3FSr-GoU-w",
  authDomain: "shopping-list-b65c6.firebaseapp.com",
  projectId: "shopping-list-b65c6",
  storageBucket: "shopping-list-b65c6.firebasestorage.app",
  messagingSenderId: "962298369986",
  appId: "1:962298369986:web:116e71343d44bc2e52a85b"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

let items = [];
let historyRecords = [];
let selectedCategories = new Set();
let sortMode = "category";
let isStockExpanded = false;
let unsubscribeItems = null;
let unsubscribeHistory = null;

function showToast(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.innerText = msg;
  t.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

function loginWithGoogle() {
  const provider = new firebase.auth.GoogleAuthProvider();
  auth.signInWithPopup(provider).catch(err => {
    const errEl = document.getElementById("authErrorMsg");
    if (errEl) errEl.innerText = "ログインエラー: " + err.message;
  });
}

function logoutFirebase() {
  auth.signOut().then(() => location.href = "index.html");
}

function startRealtimeSync(pageType) {
  auth.onAuthStateChanged(async (user) => {
    const gate = document.getElementById("authGate");
    const main = document.getElementById("mainContainer");

    if (!user) {
      if (gate) gate.style.display = "flex";
      if (main) main.style.display = "none";
      if (pageType !== "main") location.href = "index.html";
      return;
    }

    if (gate) gate.style.display = "none";
    if (main) main.style.display = "flex";

    const syncEl = document.getElementById("syncStatus");
    if (syncEl) syncEl.innerText = "No shimaenaga No life";

    const emailEl = document.getElementById("userEmailDisplay");
    if (emailEl) emailEl.innerText = `ログイン中: ${user.email}`;

    if (unsubscribeItems) unsubscribeItems();
    unsubscribeItems = db.collection("items").onSnapshot(async (snapshot) => {
      if (snapshot.empty) {
        await uploadInitial125ToCloud(true);
        return;
      }
      items = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      if (pageType === "main") {
        renderCategoryChips();
        renderMain();
      } else if (pageType === "master") {
        renderMaster();
      }
    }, (error) => {
      console.error(error);
      if (gate) gate.style.display = "flex";
      if (main) main.style.display = "none";
      const errEl = document.getElementById("authErrorMsg");
      if (errEl) errEl.innerText = "アクセス権限がありません。許可されたGoogleアカウントでログインしてください。";
      auth.signOut();
    });

    if (pageType === "dashboard") {
      if (unsubscribeHistory) unsubscribeHistory();
      unsubscribeHistory = db.collection("purchase_history")
        .orderBy("created_at", "desc")
        .onSnapshot((snapshot) => {
          historyRecords = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
          populateMonthFilter();
          renderDashboard();
        });
    }
  });
}

async function uploadInitial125ToCloud(isAuto = false) {
  if (!isAuto && !confirm("初期125件の商品マスタをクラウドへ登録しますか？")) return;
  showToast("クラウドへ商品データを準備中...");
  const batch = db.batch();
  INITIAL_ITEMS.forEach(item => {
    const ref = db.collection("items").doc(String(item.id));
    batch.set(ref, {
      category: item.category,
      name: item.name,
      aisle: String(item.aisle),
      status: 0,
      qty: 1,
      price: Number(item.price) || 0,
      last_purchased_at: ""
    });
  });
  await batch.commit();
  showToast("125件の登録が完了しました！");
}

function initMainPage() {
  setupCompleteButtonHold();
  startRealtimeSync("main");
}

function toggleStockExpand() {
  isStockExpanded = !isStockExpanded;
  const container = document.getElementById("mainContainer");
  const btn = document.getElementById("expandStockBtn");
  container.classList.toggle("stock-expanded", isStockExpanded);
  btn.innerText = isStockExpanded ? "⤡ 3段表示に戻す" : "⤢ 広く見る";
}

function renderCategoryChips() {
  const container = document.getElementById("categoryChips");
  if (!container) return;
  const cats = [...new Set(items.map(i => i.category).filter(Boolean))];
  container.innerHTML = cats.map(cat => {
    const isActive = selectedCategories.has(cat);
    return `<button class="chip ${isActive ? 'active' : ''}" onclick="toggleCategoryChip('${cat}')">${cat}</button>`;
  }).join("");
}

function toggleCategoryChip(cat) {
  if (selectedCategories.has(cat)) {
    selectedCategories.delete(cat);
  } else {
    selectedCategories.add(cat);
  }
  renderCategoryChips();
  renderMain();
}

function resetFilters() {
  selectedCategories.clear();
  document.getElementById("searchInput").value = "";
  renderCategoryChips();
  renderMain();
}

function toggleSort() {
  sortMode = sortMode === "category" ? "aisle" : "category";
  document.getElementById("sortLabelCat").classList.toggle("active", sortMode === "category");
  document.getElementById("sortLabelAisle").classList.toggle("active", sortMode === "aisle");
  renderMain();
}

function sortItems(list) {
  return [...list].sort((a, b) => {
    if (sortMode === "aisle") {
      const aNum = parseInt(a.aisle) || 999;
      const bNum = parseInt(b.aisle) || 999;
      if (aNum !== bNum) return aNum - bNum;
      return a.name.localeCompare(b.name, "ja");
    } else {
      const catCmp = (a.category || "").localeCompare(b.category || "", "ja");
      if (catCmp !== 0) return catCmp;
      return (parseInt(a.aisle) || 999) - (parseInt(b.aisle) || 999);
    }
  });
}

function renderMain() {
  const keyword = document.getElementById("searchInput").value.trim().toLowerCase();

  const filtered = items.filter(item => {
    if (selectedCategories.size > 0 && !selectedCategories.has(item.category)) return false;
    if (keyword && !`${item.name} ${item.category} ${item.aisle}`.toLowerCase().includes(keyword)) return false;
    return true;
  });

  const planItems = sortItems(filtered.filter(i => Number(i.status) === 1));
  const basketItems = sortItems(filtered.filter(i => Number(i.status) === 2));
  const stockItems = sortItems(filtered.filter(i => Number(i.status) === 0));

  document.getElementById("countPlan").innerText = planItems.length;
  document.getElementById("countBasket").innerText = basketItems.length;
  document.getElementById("countStock").innerText = stockItems.length;

  renderLane("listPlan", planItems, 1, "買う予定の商品はまだありません");
  renderLane("listBasket", basketItems, 2, "カゴに入れた商品がここに並びます");
  renderLane("listStock", stockItems, 0, "該当する商品がありません");

  const totalBasketCount = items.filter(i => Number(i.status) === 2).length;
  document.getElementById("completeBtn").disabled = totalBasketCount === 0;
}

function renderLane(elementId, list, statusType, emptyText) {
  const el = document.getElementById(elementId);
  if (list.length === 0) {
    el.innerHTML = `<div class="empty-msg">${emptyText}</div>`;
    return;
  }

  el.innerHTML = list.map(item => {
    if (statusType === 1) {
      return `
        <div class="item-card" onclick="moveItem('${item.id}', 2)">
          <div>
            <div class="card-meta">
              <span class="tag-cat">${item.category}</span>
              <span class="tag-aisle">📍${item.aisle}</span>
            </div>
            <div class="card-name">${item.name}</div>
          </div>
          <div class="qty-row" onclick="event.stopPropagation()">
            <button class="qty-btn" onclick="changeQty('${item.id}', -1)">－</button>
            <span class="qty-val">${item.qty || 1}</span>
            <button class="qty-btn" onclick="changeQty('${item.id}', 1)">＋</button>
          </div>
        </div>
      `;
    } else if (statusType === 2) {
      return `
        <div class="item-card" data-hold-id="${item.id}" oncontextmenu="return false;">
          <div class="hold-overlay"></div>
          <div>
            <div class="card-meta">
              <span class="tag-cat">${item.category}</span>
              <span class="tag-aisle">📍${item.aisle}</span>
            </div>
            <div class="card-name">${item.name}</div>
          </div>
          <div class="card-footer-icon">✓ ×${item.qty || 1}</div>
        </div>
      `;
    } else {
      return `
        <div class="item-card" onclick="moveItem('${item.id}', 1)">
          <div class="card-meta">
            <span class="tag-cat">${item.category}</span>
            <span class="tag-aisle">📍${item.aisle}</span>
          </div>
          <div class="card-name">${item.name}</div>
        </div>
      `;
    }
  }).join("");

  if (statusType === 2) {
    attachCardHoldEvents();
  }
}

function moveItem(id, nextStatus) {
  const item = items.find(i => String(i.id) === String(id));
  if (!item) return;
  const nextQty = (nextStatus === 1 && !item.qty) ? 1 : (item.qty || 1);

  if (nextStatus === 1) showToast(`「${item.name}」を買う予定に入れました`);
  if (nextStatus === 2) showToast(`🧺「${item.name}」をカゴに入れました`);
  if (nextStatus === 0) showToast(`「${item.name}」を未選択に戻しました`);

  db.collection("items").doc(String(id)).update({
    status: nextStatus,
    qty: nextQty
  });
}

function changeQty(id, delta) {
  const item = items.find(i => String(i.id) === String(id));
  if (!item) return;
  const nextQty = (Number(item.qty) || 1) + delta;
  if (nextQty <= 0) {
    db.collection("items").doc(String(id)).update({ status: 0, qty: 1 });
    showToast(`「${item.name}」を未選択に戻しました`);
  } else {
    db.collection("items").doc(String(id)).update({ qty: nextQty });
  }
}

function attachCardHoldEvents() {
  document.querySelectorAll("[data-hold-id]").forEach(card => {
    const id = card.getAttribute("data-hold-id");
    const overlay = card.querySelector(".hold-overlay");
    let timer = null;
    let startX = 0;
    let startY = 0;

    const start = (x, y) => {
      startX = x;
      startY = y;
      overlay.style.transition = "width 0.6s linear";
      overlay.style.width = "100%";
      clearTimeout(timer);
      timer = setTimeout(() => {
        moveItem(id, 0);
      }, 600);
    };

    const cancel = () => {
      clearTimeout(timer);
      timer = null;
      overlay.style.transition = "none";
      overlay.style.width = "0%";
    };

    card.addEventListener("touchstart", (e) => {
      const t = e.touches[0];
      start(t.clientX, t.clientY);
    }, { passive: true });

    card.addEventListener("touchmove", (e) => {
      const t = e.touches[0];
      if (Math.abs(t.clientX - startX) > 12 || Math.abs(t.clientY - startY) > 12) {
        cancel();
      }
    }, { passive: true });

    card.addEventListener("touchend", cancel);
    card.addEventListener("touchcancel", cancel);

    card.addEventListener("mousedown", (e) => {
      if (e.button === 0) start(e.clientX, e.clientY);
    });
    card.addEventListener("mouseup", cancel);
    card.addEventListener("mouseleave", cancel);
  });
}

function setupCompleteButtonHold() {
  const btn = document.getElementById("completeBtn");
  const fill = document.getElementById("completeProgress");
  if (!btn || !fill) return;
  let timer = null;

  const start = (e) => {
    if (btn.disabled) return;
    if (e.cancelable) e.preventDefault();
    fill.style.transition = "width 0.9s linear";
    fill.style.width = "100%";
    clearTimeout(timer);
    timer = setTimeout(() => {
      completePurchase();
      cancel();
    }, 900);
  };

  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    fill.style.transition = "none";
    fill.style.width = "0%";
  };

  btn.addEventListener("touchstart", start, { passive: false });
  btn.addEventListener("touchend", cancel);
  btn.addEventListener("touchcancel", cancel);
  btn.addEventListener("mousedown", start);
  btn.addEventListener("mouseup", cancel);
  btn.addEventListener("mouseleave", cancel);
}

async function completePurchase() {
  const boughtItems = items.filter(i => Number(i.status) === 2);
  if (boughtItems.length === 0) return;

  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const dateStr = `${y}-${m}-${d}`;
  const monthStr = `${y}-${m}`;

  const batch = db.batch();
  boughtItems.forEach(item => {
    const qty = Number(item.qty) || 1;
    const unitPrice = Number(item.price) || 0;

    const histRef = db.collection("purchase_history").doc();
    batch.set(histRef, {
      purchased_at: dateStr,
      year_month: monthStr,
      category: item.category,
      name: item.name,
      qty: qty,
      unit_price: unitPrice,
      total_price: qty * unitPrice,
      created_at: firebase.firestore.FieldValue.serverTimestamp()
    });

    const itemRef = db.collection("items").doc(String(item.id));
    batch.update(itemRef, {
      status: 0,
      qty: 1,
      last_purchased_at: dateStr
    });
  });

  await batch.commit();
  showToast(`🎉 ${boughtItems.length}点の購入をクラウドに記録しました！`);
}

function initMasterPage() {
  startRealtimeSync("master");
}

function renderMaster() {
  const kw = document.getElementById("masterSearch").value.trim().toLowerCase();
  const listEl = document.getElementById("masterList");
  const filtered = items
    .filter(i => `${i.name} ${i.category} ${i.aisle}`.toLowerCase().includes(kw))
    .sort((a, b) => (a.category || "").localeCompare(b.category || "", "ja"));

  listEl.innerHTML = filtered.map(item => `
    <div class="master-row">
      <div class="master-info">
        <div style="font-size:0.72rem; color:var(--subtext);">
          <span class="tag-cat">${item.category}</span> ・ 売場 ${item.aisle}
        </div>
        <div style="font-weight:700; font-size:0.95rem;">${item.name}</div>
      </div>
      <div class="master-price">${item.price ? `約${item.price}円` : "単価未設定"}</div>
      <button class="btn-sm" onclick="openEditModal('${item.id}')">編集</button>
      <button class="btn-sm" onclick="deleteMasterItem('${item.id}')">削除</button>
    </div>
  `).join("");
}

function openEditModal(id = null) {
  document.getElementById("editModal").classList.add("open");
  if (id) {
    const item = items.find(i => String(i.id) === String(id));
    document.getElementById("modalTitle").innerText = "商品の編集";
    document.getElementById("editId").value = item.id;
    document.getElementById("editName").value = item.name;
    document.getElementById("editCategory").value = item.category;
    document.getElementById("editAisle").value = item.aisle;
    document.getElementById("editPrice").value = item.price || "";
  } else {
    document.getElementById("modalTitle").innerText = "新規商品の追加";
    document.getElementById("editId").value = "";
    document.getElementById("editName").value = "";
    document.getElementById("editCategory").value = "食料品";
    document.getElementById("editAisle").value = "1";
    document.getElementById("editPrice").value = "";
  }
}

function closeEditModal() {
  document.getElementById("editModal").classList.remove("open");
}

async function saveMasterItem() {
  const id = document.getElementById("editId").value;
  const name = document.getElementById("editName").value.trim();
  if (!name) return alert("商品名を入力してください");

  const category = document.getElementById("editCategory").value.trim() || "未分類";
  const aisle = document.getElementById("editAisle").value.trim() || "9";
  const price = Number(document.getElementById("editPrice").value) || 0;

  if (id) {
    await db.collection("items").doc(String(id)).update({ name, category, aisle, price });
  } else {
    const newId = String(Date.now());
    await db.collection("items").doc(newId).set({
      category,
      name,
      aisle,
      status: 0,
      qty: 1,
      price,
      last_purchased_at: ""
    });
  }

  closeEditModal();
  showToast("クラウドに保存しました！");
}

async function deleteMasterItem(id) {
  if (!confirm("この商品を削除しますか？")) return;
  await db.collection("items").doc(String(id)).delete();
  showToast("削除しました");
}

function initDashboardPage() {
  startRealtimeSync("dashboard");
}

function populateMonthFilter() {
  const select = document.getElementById("monthFilter");
  if (!select) return;
  const currentVal = select.value;
  const months = [...new Set(historyRecords.map(r => r.year_month).filter(Boolean))];
  select.innerHTML = `<option value="ALL">すべての期間</option>` +
    months.map(m => `<option value="${m}">${m.replace("-", "年")}月</option>`).join("");
  if ([...select.options].some(o => o.value === currentVal)) {
    select.value = currentVal;
  }
}

function getFilteredHistory() {
  const monthVal = document.getElementById("monthFilter")?.value || "ALL";
  if (monthVal === "ALL") return historyRecords;
  return historyRecords.filter(r => r.year_month === monthVal);
}

function renderDashboard() {
  const list = getFilteredHistory();

  const totalPrice = list.reduce((sum, r) => sum + (Number(r.total_price) || 0), 0);
  const totalQty = list.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  document.getElementById("statTotalPrice").innerText = `${totalPrice.toLocaleString()}円`;
  document.getElementById("statTotalQty").innerText = `${totalQty}点`;
  document.getElementById("statRecordCount").innerText = `${list.length}件`;

  const catMap = {};
  list.forEach(r => {
    const c = r.category || "未分類";
    catMap[c] = (catMap[c] || 0) + (Number(r.total_price) || 0);
  });
  const catEntries = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
  const maxCatVal = catEntries[0]?.[1] || 1;
  document.getElementById("categoryBreakdown").innerHTML = catEntries.length === 0
    ? `<div style="font-size:0.8rem; color:var(--subtext);">まだ履歴がありません</div>`
    : catEntries.map(([cat, val]) => `
        <div class="bar-row">
          <div class="bar-label-row">
            <span>${cat}</span>
            <span>${val.toLocaleString()}円</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${Math.round((val / maxCatVal) * 100)}%"></div>
          </div>
        </div>
      `).join("");

  const itemMap = {};
  list.forEach(r => {
    const key = r.name;
    if (!itemMap[key]) itemMap[key] = { count: 0, qty: 0 };
    itemMap[key].count += 1;
    itemMap[key].qty += (Number(r.qty) || 1);
  });
  const top10 = Object.entries(itemMap).sort((a, b) => b[1].qty - a[1].qty).slice(0, 10);
  document.getElementById("topItemsList").innerHTML = top10.length === 0
    ? `<div style="font-size:0.8rem; color:var(--subtext);">まだ履歴がありません</div>`
    : top10.map(([name, info], idx) => `
        <div class="rank-row">
          <span><strong>${idx + 1}位</strong> ${name}</span>
          <span style="color:var(--caramel); font-weight:700;">合計 ${info.qty}個（${info.count}回）</span>
        </div>
      `).join("");

  document.getElementById("historyLogList").innerHTML = list.length === 0
    ? `<div style="font-size:0.8rem; color:var(--subtext);">購入完了を長押しするとここに記録されます</div>`
    : list.slice(0, 50).map(r => `
        <div class="history-row">
          <div>
            <div style="font-size:0.7rem; color:var(--subtext);">${r.purchased_at} ・ ${r.category}</div>
            <div style="font-weight:700;">${r.name} ×${r.qty}</div>
          </div>
          <div style="font-weight:700; color:var(--espresso);">${(Number(r.total_price) || 0).toLocaleString()}円</div>
        </div>
      `).join("");
}

function downloadHistoryCsv() {
  const list = getFilteredHistory();
  if (list.length === 0) return showToast("出力する履歴データがまだありません");

  const header = ["購入日", "年月", "区分", "商品名", "数量", "参考単価", "参考小計"];
  const rows = list.map(r => [
    r.purchased_at,
    r.year_month,
    r.category,
    `"${String(r.name).replace(/"/g, '""')}"`,
    r.qty,
    r.unit_price,
    r.total_price
  ].join(","));

  const csvContent = "\uFEFF" + [header.join(","), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `shimako_shopping_history_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("📥 CSVをダウンロードしました！");
}

function loginWithEmail() {
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;
  if (!email || !password) {
    document.getElementById("authErrorMsg").innerText = "メールアドレスとパスワードを入力してください。";
    return;
  }
  auth.signInWithEmailAndPassword(email, password).catch(err => {
    document.getElementById("authErrorMsg").innerText = "ログイン失敗: メールアドレスまたはパスワードを確認してください。";
  });
}

// ==========================================
// 履歴の個別削除・一括削除（上書き定義）
// ==========================================
renderDashboard = function() {
  const list = getFilteredHistory();

  const totalPrice = list.reduce((sum, r) => sum + (Number(r.total_price) || 0), 0);
  const totalQty = list.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  document.getElementById("statTotalPrice").innerText = `${totalPrice.toLocaleString()}円`;
  document.getElementById("statTotalQty").innerText = `${totalQty}点`;
  document.getElementById("statRecordCount").innerText = `${list.length}件`;

  const catMap = {};
  list.forEach(r => {
    const c = r.category || "未分類";
    catMap[c] = (catMap[c] || 0) + (Number(r.total_price) || 0);
  });
  const catEntries = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
  const maxCatVal = catEntries[0]?.[1] || 1;
  document.getElementById("categoryBreakdown").innerHTML = catEntries.length === 0
    ? `<div style="font-size:0.8rem; color:var(--subtext);">まだ履歴がありません</div>`
    : catEntries.map(([cat, val]) => `
        <div class="bar-row">
          <div class="bar-label-row">
            <span>${cat}</span>
            <span>${val.toLocaleString()}円</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${Math.round((val / maxCatVal) * 100)}%"></div>
          </div>
        </div>
      `).join("");

  const itemMap = {};
  list.forEach(r => {
    const key = r.name;
    if (!itemMap[key]) itemMap[key] = { count: 0, qty: 0 };
    itemMap[key].count += 1;
    itemMap[key].qty += (Number(r.qty) || 1);
  });
  const top10 = Object.entries(itemMap).sort((a, b) => b[1].qty - a[1].qty).slice(0, 10);
  document.getElementById("topItemsList").innerHTML = top10.length === 0
    ? `<div style="font-size:0.8rem; color:var(--subtext);">まだ履歴がありません</div>`
    : top10.map(([name, info], idx) => `
        <div class="rank-row">
          <span><strong>${idx + 1}位</strong> ${name}</span>
          <span style="color:var(--caramel); font-weight:700;">合計 ${info.qty}個（${info.count}回）</span>
        </div>
      `).join("");

  document.getElementById("historyLogList").innerHTML = list.length === 0
    ? `<div style="font-size:0.8rem; color:var(--subtext);">購入完了を長押しするとここに記録されます</div>`
    : list.slice(0, 50).map(r => `
        <div class="history-row" style="gap:8px;">
          <div style="flex:1; min-width:0;">
            <div style="font-size:0.7rem; color:var(--subtext);">${r.purchased_at} ・ ${r.category}</div>
            <div style="font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${r.name} ×${r.qty}</div>
          </div>
          <div style="font-weight:700; color:var(--espresso); white-space:nowrap;">${(Number(r.total_price) || 0).toLocaleString()}円</div>
          <button class="btn-sm" style="padding:4px 8px; font-size:0.72rem; color:#C0392B; border-color:#E6B0AA;" onclick="deleteHistoryItem('${r.id}', '${String(r.name).replace(/'/g, "\\'")}')">削除</button>
        </div>
      `).join("");
};

async function deleteHistoryItem(id, name) {
  if (!confirm(`「${name}」の購入履歴を削除しますか？`)) return;
  await db.collection("purchase_history").doc(String(id)).delete();
  showToast("履歴を1件削除しました");
}

async function deleteFilteredHistory() {
  const list = getFilteredHistory();
  if (list.length === 0) return showToast("削除対象の履歴がありません");
  const monthLabel = document.getElementById("monthFilter")?.selectedOptions[0]?.text || "表示中";
  if (!confirm(`「${monthLabel}」の履歴（${list.length}件）をすべて削除しますか？\n※この操作は取り消せません。`)) return;

  for (let i = 0; i < list.length; i += 400) {
    const batch = db.batch();
    list.slice(i, i + 400).forEach(r => {
      batch.delete(db.collection("purchase_history").doc(String(r.id)));
    });
    await batch.commit();
  }
  showToast(`🗑️ ${list.length}件の履歴を一括削除しました`);
}

// ==========================================
// マスタ管理画面の区分＆売場フィルター
// ==========================================
let masterSelectedCats = new Set();
let masterSelectedAisles = new Set();

function renderMasterFilterChips() {
  const catBox = document.getElementById("masterCategoryChips");
  const aisleBox = document.getElementById("masterAisleChips");
  if (!catBox || !aisleBox) return;

  const cats = [...new Set(items.map(i => i.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja"));
  catBox.innerHTML = cats.map(cat => {
    const active = masterSelectedCats.has(cat);
    return `<button class="chip ${active ? 'active' : ''}" onclick="toggleMasterCat('${cat}')">${cat}</button>`;
  }).join("");

  const aisles = [...new Set(items.map(i => String(i.aisle)).filter(Boolean))]
    .sort((a, b) => (parseInt(a) || 999) - (parseInt(b) || 999) || a.localeCompare(b, "ja"));
  aisleBox.innerHTML = aisles.map(aisle => {
    const active = masterSelectedAisles.has(aisle);
    return `<button class="chip ${active ? 'active' : ''}" onclick="toggleMasterAisle('${aisle}')">📍${aisle}</button>`;
  }).join("");
}

function toggleMasterCat(cat) {
  if (masterSelectedCats.has(cat)) masterSelectedCats.delete(cat);
  else masterSelectedCats.add(cat);
  renderMaster();
}

function toggleMasterAisle(aisle) {
  if (masterSelectedAisles.has(aisle)) masterSelectedAisles.delete(aisle);
  else masterSelectedAisles.add(aisle);
  renderMaster();
}

function resetMasterFilters() {
  masterSelectedCats.clear();
  masterSelectedAisles.clear();
  const s = document.getElementById("masterSearch");
  if (s) s.value = "";
  renderMaster();
}

renderMaster = function() {
  renderMasterFilterChips();
  const kw = document.getElementById("masterSearch").value.trim().toLowerCase();
  const listEl = document.getElementById("masterList");
  const filtered = items
    .filter(i => {
      if (masterSelectedCats.size > 0 && !masterSelectedCats.has(i.category)) return false;
      if (masterSelectedAisles.size > 0 && !masterSelectedAisles.has(String(i.aisle))) return false;
      if (kw && !`${i.name} ${i.category} ${i.aisle}`.toLowerCase().includes(kw)) return false;
      return true;
    })
    .sort((a, b) => {
      const catCmp = (a.category || "").localeCompare(b.category || "", "ja");
      if (catCmp !== 0) return catCmp;
      return (parseInt(a.aisle) || 999) - (parseInt(b.aisle) || 999);
    });

  const countEl = document.getElementById("masterCountLabel");
  if (countEl) countEl.innerText = `${filtered.length}件表示`;

  listEl.innerHTML = filtered.length === 0
    ? `<div class="empty-msg">条件に一致する商品がありません</div>`
    : filtered.map(item => `
        <div class="master-row">
          <div class="master-info">
            <div style="font-size:0.72rem; color:var(--subtext);">
              <span class="tag-cat">${item.category}</span> ・ 売場 ${item.aisle}
            </div>
            <div style="font-weight:700; font-size:0.95rem;">${item.name}</div>
          </div>
          <div class="master-price">${item.price ? `約${item.price}円` : "単価未設定"}</div>
          <button class="btn-sm" onclick="openEditModal('${item.id}')">編集</button>
          <button class="btn-sm" onclick="deleteMasterItem('${item.id}')">削除</button>
        </div>
      `).join("");
};

async function applyDefaultPricesToCloud() {
  if (!confirm("単価が未設定（0円・空欄）の商品に、デフォルトの参考価格を一括反映しますか？\n※すでに設定済みの単価や買い物ステータスはそのまま残ります。")) return;
  showToast("参考価格を反映中...");
  const priceMap = {};
  INITIAL_ITEMS.forEach(it => {
    if (Number(it.price) > 0) priceMap[String(it.id)] = Number(it.price);
  });

  const batch = db.batch();
  let updatedCount = 0;
  items.forEach(item => {
    const defaultPrice = priceMap[String(item.id)];
    if (defaultPrice && (!item.price || Number(item.price) === 0)) {
      const ref = db.collection("items").doc(String(item.id));
      batch.update(ref, { price: defaultPrice });
      updatedCount++;
    }
  });

  if (updatedCount === 0) {
    showToast("反映対象（未設定で相場ありの商品）はありませんでした");
    return;
  }
  await batch.commit();
  showToast(`✅ ${updatedCount}件の参考価格を反映しました！`);
}

async function applyDefaultPricesToCloud() {
  if (!confirm("単価が未設定（0円・空欄）の商品に、デフォルトの参考価格を一括反映しますか？\n※すでに設定済みの単価や買い物ステータスはそのまま残ります。")) return;
  showToast("参考価格を反映中...");
  const priceMap = {};
  INITIAL_ITEMS.forEach(it => {
    if (Number(it.price) > 0) priceMap[String(it.id)] = Number(it.price);
  });

  const batch = db.batch();
  let updatedCount = 0;
  items.forEach(item => {
    const defaultPrice = priceMap[String(item.id)];
    if (defaultPrice && (!item.price || Number(item.price) === 0)) {
      const ref = db.collection("items").doc(String(item.id));
      batch.update(ref, { price: defaultPrice });
      updatedCount++;
    }
  });

  if (updatedCount === 0) {
    showToast("反映対象（未設定で相場ありの商品）はありませんでした");
    return;
  }
  await batch.commit();
  showToast(`✅ ${updatedCount}件の参考価格を反映しました！`);
}

// ==========================================
// レーン合計目安金額＆カンマ区切り表記対応
// ==========================================
const _origRenderMain = renderMain;
renderMain = function() {
  _origRenderMain();
  const planTotal = items
    .filter(i => Number(i.status) === 1)
    .reduce((sum, i) => sum + (Number(i.price) || 0) * (Number(i.qty) || 1), 0);
  const basketTotal = items
    .filter(i => Number(i.status) === 2)
    .reduce((sum, i) => sum + (Number(i.price) || 0) * (Number(i.qty) || 1), 0);

  const sumPlanEl = document.getElementById("sumPlan");
  const sumBasketEl = document.getElementById("sumBasket");
  if (sumPlanEl) sumPlanEl.innerText = planTotal > 0 ? `（約${planTotal.toLocaleString()}円）` : "";
  if (sumBasketEl) sumBasketEl.innerText = basketTotal > 0 ? `（約${basketTotal.toLocaleString()}円）` : "";
};

renderMaster = function() {
  renderMasterFilterChips();
  const kw = document.getElementById("masterSearch").value.trim().toLowerCase();
  const listEl = document.getElementById("masterList");
  const filtered = items
    .filter(i => {
      if (masterSelectedCats.size > 0 && !masterSelectedCats.has(i.category)) return false;
      if (masterSelectedAisles.size > 0 && !masterSelectedAisles.has(String(i.aisle))) return false;
      if (kw && !`${i.name} ${i.category} ${i.aisle}`.toLowerCase().includes(kw)) return false;
      return true;
    })
    .sort((a, b) => {
      const catCmp = (a.category || "").localeCompare(b.category || "", "ja");
      if (catCmp !== 0) return catCmp;
      return (parseInt(a.aisle) || 999) - (parseInt(b.aisle) || 999);
    });

  const countEl = document.getElementById("masterCountLabel");
  if (countEl) countEl.innerText = `${filtered.length}件表示`;

  listEl.innerHTML = filtered.length === 0
    ? `<div class="empty-msg">条件に一致する商品がありません</div>`
    : filtered.map(item => `
        <div class="master-row">
          <div class="master-info">
            <div style="font-size:0.72rem; color:var(--subtext);">
              <span class="tag-cat">${item.category}</span> ・ 売場 ${item.aisle}
            </div>
            <div style="font-weight:700; font-size:0.95rem;">${item.name}</div>
          </div>
          <div class="master-price">${Number(item.price) > 0 ? `約${Number(item.price).toLocaleString()}円` : "単価未設定"}</div>
          <button class="btn-sm" onclick="openEditModal('${item.id}')">編集</button>
          <button class="btn-sm" onclick="deleteMasterItem('${item.id}')">削除</button>
        </div>
      `).join("");
};

// ==========================================
// 買い物タブ売場フィルタ＆マスタタブ並び替え統一
// ==========================================
let selectedAisles = new Set();
let masterSortMode = "category";

const _prevRenderCategoryChips = renderCategoryChips;
renderCategoryChips = function() {
  _prevRenderCategoryChips();
  const aisleBox = document.getElementById("aisleChips");
  if (!aisleBox) return;
  const aisles = [...new Set(items.map(i => String(i.aisle)).filter(Boolean))]
    .sort((a, b) => (parseInt(a) || 999) - (parseInt(b) || 999) || a.localeCompare(b, "ja"));
  aisleBox.innerHTML = aisles.map(aisle => {
    const isActive = selectedAisles.has(aisle);
    return `<button class="chip ${isActive ? 'active' : ''}" onclick="toggleAisleChip('${aisle}')">📍${aisle}</button>`;
  }).join("");
};

function toggleAisleChip(aisle) {
  if (selectedAisles.has(aisle)) selectedAisles.delete(aisle);
  else selectedAisles.add(aisle);
  renderCategoryChips();
  renderMain();
}

resetFilters = function() {
  selectedCategories.clear();
  selectedAisles.clear();
  document.getElementById("searchInput").value = "";
  renderCategoryChips();
  renderMain();
};

renderMain = function() {
  const keyword = document.getElementById("searchInput").value.trim().toLowerCase();

  const filtered = items.filter(item => {
    if (selectedCategories.size > 0 && !selectedCategories.has(item.category)) return false;
    if (selectedAisles.size > 0 && !selectedAisles.has(String(item.aisle))) return false;
    if (keyword && !`${item.name} ${item.category} ${item.aisle}`.toLowerCase().includes(keyword)) return false;
    return true;
  });

  const planItems = sortItems(filtered.filter(i => Number(i.status) === 1));
  const basketItems = sortItems(filtered.filter(i => Number(i.status) === 2));
  const stockItems = sortItems(filtered.filter(i => Number(i.status) === 0));

  document.getElementById("countPlan").innerText = planItems.length;
  document.getElementById("countBasket").innerText = basketItems.length;
  document.getElementById("countStock").innerText = stockItems.length;

  renderLane("listPlan", planItems, 1, "買う予定の商品はまだありません");
  renderLane("listBasket", basketItems, 2, "カゴに入れた商品がここに並びます");
  renderLane("listStock", stockItems, 0, "該当する商品がありません");

  const totalBasketCount = items.filter(i => Number(i.status) === 2).length;
  document.getElementById("completeBtn").disabled = totalBasketCount === 0;

  const planTotal = items
    .filter(i => Number(i.status) === 1)
    .reduce((sum, i) => sum + (Number(i.price) || 0) * (Number(i.qty) || 1), 0);
  const basketTotal = items
    .filter(i => Number(i.status) === 2)
    .reduce((sum, i) => sum + (Number(i.price) || 0) * (Number(i.qty) || 1), 0);

  const sumPlanEl = document.getElementById("sumPlan");
  const sumBasketEl = document.getElementById("sumBasket");
  if (sumPlanEl) sumPlanEl.innerText = planTotal > 0 ? `（約${planTotal.toLocaleString()}円）` : "";
  if (sumBasketEl) sumBasketEl.innerText = basketTotal > 0 ? `（約${basketTotal.toLocaleString()}円）` : "";
};

function toggleMasterSort() {
  masterSortMode = masterSortMode === "category" ? "aisle" : "category";
  document.getElementById("masterSortCat").classList.toggle("active", masterSortMode === "category");
  document.getElementById("masterSortAisle").classList.toggle("active", masterSortMode === "aisle");
  renderMaster();
}

renderMaster = function() {
  renderMasterFilterChips();
  const kw = document.getElementById("masterSearch").value.trim().toLowerCase();
  const listEl = document.getElementById("masterList");
  const filtered = items
    .filter(i => {
      if (masterSelectedCats.size > 0 && !masterSelectedCats.has(i.category)) return false;
      if (masterSelectedAisles.size > 0 && !masterSelectedAisles.has(String(i.aisle))) return false;
      if (kw && !`${i.name} ${i.category} ${i.aisle}`.toLowerCase().includes(kw)) return false;
      return true;
    })
    .sort((a, b) => {
      if (masterSortMode === "aisle") {
        const aNum = parseInt(a.aisle) || 999;
        const bNum = parseInt(b.aisle) || 999;
        if (aNum !== bNum) return aNum - bNum;
        return a.name.localeCompare(b.name, "ja");
      } else {
        const catCmp = (a.category || "").localeCompare(b.category || "", "ja");
        if (catCmp !== 0) return catCmp;
        return (parseInt(a.aisle) || 999) - (parseInt(b.aisle) || 999);
      }
    });

  const countEl = document.getElementById("masterCountLabel");
  if (countEl) countEl.innerText = `${filtered.length}件表示`;

  listEl.innerHTML = filtered.length === 0
    ? `<div class="empty-msg">条件に一致する商品がありません</div>`
    : filtered.map(item => `
        <div class="master-row">
          <div class="master-info">
            <div style="font-size:0.72rem; color:var(--subtext);">
              <span class="tag-cat">${item.category}</span> ・ 売場 ${item.aisle}
            </div>
            <div style="font-weight:700; font-size:0.95rem;">${item.name}</div>
          </div>
          <div class="master-price">${Number(item.price) > 0 ? `約${Number(item.price).toLocaleString()}円` : "単価未設定"}</div>
          <button class="btn-sm" onclick="openEditModal('${item.id}')">編集</button>
          <button class="btn-sm" onclick="deleteMasterItem('${item.id}')">削除</button>
        </div>
      `).join("");
};

// 区分チップの並び順を買い物タブ・マスタタブで完全統一
renderCategoryChips = function() {
  const container = document.getElementById("categoryChips");
  if (container) {
    const cats = [...new Set(items.map(i => i.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja"));
    container.innerHTML = cats.map(cat => {
      const isActive = selectedCategories.has(cat);
      return `<button class="chip ${isActive ? 'active' : ''}" onclick="toggleCategoryChip('${cat}')">${cat}</button>`;
    }).join("");
  }
  const aisleBox = document.getElementById("aisleChips");
  if (aisleBox) {
    const aisles = [...new Set(items.map(i => String(i.aisle)).filter(Boolean))]
      .sort((a, b) => (parseInt(a) || 999) - (parseInt(b) || 999) || a.localeCompare(b, "ja"));
    aisleBox.innerHTML = aisles.map(aisle => {
      const isActive = selectedAisles.has(aisle);
      return `<button class="chip ${isActive ? 'active' : ''}" onclick="toggleAisleChip('${aisle}')">📍${aisle}</button>`;
    }).join("");
  }
};

// ==========================================
// ダッシュボード区分フィルター＆積み上げ棒グラフ
// ==========================================
let dashSelectedCats = new Set();

const CAT_COLOR_MAP = {
  "医療品": "#8FA8BE",
  "食料品": "#C88A55",
  "調味料": "#E2B86B",
  "日用品": "#7B9E87",
  "嗜好品": "#D99B82"
};

function getCategoryColor(cat, fallbackIdx = 0) {
  if (CAT_COLOR_MAP[cat]) return CAT_COLOR_MAP[cat];
  const extras = ["#B594B6", "#9C7A5B", "#A3B899"];
  return extras[fallbackIdx % extras.length];
}

function renderDashCategoryChips() {
  const box = document.getElementById("dashCategoryChips");
  if (!box) return;
  const cats = [...new Set(historyRecords.map(r => r.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "ja"));
  box.innerHTML = cats.length === 0
    ? `<span style="font-size:0.75rem; color:var(--subtext);">履歴が追加されると区分が表示されます</span>`
    : cats.map(cat => {
        const active = dashSelectedCats.has(cat);
        return `<button class="chip ${active ? 'active' : ''}" onclick="toggleDashCat('${cat}')">${cat}</button>`;
      }).join("");
}

function toggleDashCat(cat) {
  if (dashSelectedCats.has(cat)) dashSelectedCats.delete(cat);
  else dashSelectedCats.add(cat);
  renderDashboard();
}

function resetDashCategoryFilter() {
  dashSelectedCats.clear();
  renderDashboard();
}

getFilteredHistory = function() {
  const monthVal = document.getElementById("monthFilter")?.value || "ALL";
  return historyRecords.filter(r => {
    if (monthVal !== "ALL" && r.year_month !== monthVal) return false;
    if (dashSelectedCats.size > 0 && !dashSelectedCats.has(r.category)) return false;
    return true;
  });
};

renderDashboard = function() {
  renderDashCategoryChips();
  const list = getFilteredHistory();

  const totalPrice = list.reduce((sum, r) => sum + (Number(r.total_price) || 0), 0);
  const totalQty = list.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  document.getElementById("statTotalPrice").innerText = `${totalPrice.toLocaleString()}円`;
  document.getElementById("statTotalQty").innerText = `${totalQty}点`;
  document.getElementById("statRecordCount").innerText = `${list.length}件`;

  const catMap = {};
  list.forEach(r => {
    const c = r.category || "未分類";
    catMap[c] = (catMap[c] || 0) + (Number(r.total_price) || 0);
  });
  const catEntries = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
  const maxCatVal = catEntries[0]?.[1] || 1;
  document.getElementById("categoryBreakdown").innerHTML = catEntries.length === 0
    ? `<div style="font-size:0.8rem; color:var(--subtext);">該当する履歴がありません</div>`
    : catEntries.map(([cat, val]) => `
        <div class="bar-row">
          <div class="bar-label-row">
            <span>${cat}</span>
            <span>${val.toLocaleString()}円</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${Math.round((val / maxCatVal) * 100)}%; background:${getCategoryColor(cat)};"></div>
          </div>
        </div>
      `).join("");

  const itemMap = {};
  list.forEach(r => {
    const key = r.name;
    if (!itemMap[key]) itemMap[key] = { count: 0, qty: 0 };
    itemMap[key].count += 1;
    itemMap[key].qty += (Number(r.qty) || 1);
  });
  const top10 = Object.entries(itemMap).sort((a, b) => b[1].qty - a[1].qty).slice(0, 10);
  document.getElementById("topItemsList").innerHTML = top10.length === 0
    ? `<div style="font-size:0.8rem; color:var(--subtext);">該当する履歴がありません</div>`
    : top10.map(([name, info], idx) => `
        <div class="rank-row">
          <span><strong>${idx + 1}位</strong> ${name}</span>
          <span style="color:var(--caramel); font-weight:700;">合計 ${info.qty}個（${info.count}回）</span>
        </div>
      `).join("");

  document.getElementById("historyLogList").innerHTML = list.length === 0
    ? `<div style="font-size:0.8rem; color:var(--subtext);">該当する履歴がありません</div>`
    : list.slice(0, 50).map(r => `
        <div class="history-row" style="gap:8px;">
          <div style="flex:1; min-width:0;">
            <div style="font-size:0.7rem; color:var(--subtext);">${r.purchased_at} ・ ${r.category}</div>
            <div style="font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${r.name} ×${r.qty}</div>
          </div>
          <div style="font-weight:700; color:var(--espresso); white-space:nowrap;">${(Number(r.total_price) || 0).toLocaleString()}円</div>
          <button class="btn-sm" style="padding:4px 8px; font-size:0.72rem; color:#C0392B; border-color:#E6B0AA;" onclick="deleteHistoryItem('${r.id}', '${String(r.name).replace(/'/g, "\\'")}')">削除</button>
        </div>
      `).join("");

  if (typeof Chart === "undefined") return;

  // 1. 区分別ドーナツチャート（区分色固定）
  const catCtx = document.getElementById("catDoughnutChart");
  if (catCtx) {
    if (catChartInstance) catChartInstance.destroy();
    catChartInstance = new Chart(catCtx, {
      type: "doughnut",
      data: {
        labels: catEntries.length ? catEntries.map(e => e[0]) : ["データなし"],
        datasets: [{
          data: catEntries.length ? catEntries.map(e => e[1]) : [1],
          backgroundColor: catEntries.length ? catEntries.map((e, i) => getCategoryColor(e[0], i)) : ["#EDE4D8"],
          borderWidth: 2,
          borderColor: "#FFFDF9"
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: {
          legend: { position: "right", labels: { boxWidth: 12, font: { family: "Zen Maru Gothic", size: 11 } } }
        }
      }
    });
  }

  // 2. 月別×区分別の積み上げ棒グラフ（区分フィルター連動）
  const filteredByCatOnly = historyRecords.filter(r =>
    dashSelectedCats.size === 0 || dashSelectedCats.has(r.category)
  );
  const monthKeys = [...new Set(filteredByCatOnly.map(r => r.year_month).filter(Boolean))].sort().slice(-6);
  const activeCats = [...new Set(filteredByCatOnly.map(r => r.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja"));

  const datasets = activeCats.map((cat, idx) => ({
    label: cat,
    data: monthKeys.map(m =>
      filteredByCatOnly
        .filter(r => r.year_month === m && r.category === cat)
        .reduce((sum, r) => sum + (Number(r.total_price) || 0), 0)
    ),
    backgroundColor: getCategoryColor(cat, idx),
    borderRadius: 4,
    maxBarThickness: 36
  }));

  const monthCtx = document.getElementById("monthBarChart");
  if (monthCtx) {
    if (monthChartInstance) monthChartInstance.destroy();
    monthChartInstance = new Chart(monthCtx, {
      type: "bar",
      data: {
        labels: monthKeys.length ? monthKeys.map(m => m.replace("-", "/")) : ["履歴なし"],
        datasets: datasets.length ? datasets : [{ label: "データなし", data: [0], backgroundColor: "#EDE4D8" }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom", labels: { boxWidth: 11, font: { family: "Zen Maru Gothic", size: 11 } } }
        },
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: { stacked: true, beginAtZero: true, ticks: { callback: v => v.toLocaleString() + "円" } }
        }
      }
    });
  }
};

// ==========================================
// ドーナツ凡例に金額表示＆重複横棒リスト整理
// ==========================================
const _prevRenderDashV14 = renderDashboard;
renderDashboard = function() {
  _prevRenderDashV14();
  const bd = document.getElementById("categoryBreakdown");
  if (bd) bd.innerHTML = "";

  if (catChartInstance) {
    const labels = catChartInstance.data.labels || [];
    const vals = catChartInstance.data.datasets[0]?.data || [];
    if (labels[0] !== "データなし") {
      catChartInstance.data.labels = labels.map((l, i) => `${l}（${Number(vals[i] || 0).toLocaleString()}円）`);
      catChartInstance.update();
    }
  }
};

// ==========================================
// ダッシュボード：純粋SVGドーナツ＆月別積み上げ棒グラフ
// ==========================================
const _cleanRenderDash = renderDashboard;
renderDashboard = function() {
  _cleanRenderDash();

  const bd = document.getElementById("categoryBreakdown");
  if (bd) bd.innerHTML = "";

  const list = getFilteredHistory();
  const totalPrice = list.reduce((sum, r) => sum + (Number(r.total_price) || 0), 0);

  // 1. 区分別ドーナツグラフ（SVG）
  const catMap = {};
  list.forEach(r => {
    const c = r.category || "未分類";
    catMap[c] = (catMap[c] || 0) + (Number(r.total_price) || 0);
  });
  const catEntries = Object.entries(catMap).sort((a, b) => b[1] - a[1]);

  const catWrap = document.getElementById("catChartWrap");
  if (catWrap) {
    catWrap.style.height = "auto";
    if (catEntries.length === 0 || totalPrice === 0) {
      catWrap.innerHTML = `<div style="font-size:0.8rem; color:var(--subtext); padding:16px 0;">該当する履歴がありません</div>`;
    } else {
      const r = 54, cx = 70, cy = 70, strokeW = 24;
      const circ = 2 * Math.PI * r;
      let offset = 0;
      const arcs = catEntries.map(([cat, val], idx) => {
        const pct = val / totalPrice;
        const dash = pct * circ;
        const color = getCategoryColor(cat, idx);
        const el = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-dasharray="${dash} ${circ}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
        offset += dash;
        return el;
      }).join("");

      const legend = catEntries.map(([cat, val], idx) => {
        const pct = Math.round((val / totalPrice) * 100);
        const color = getCategoryColor(cat, idx);
        return `
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:0.8rem; padding:3px 0;">
            <span style="display:flex; align-items:center; gap:6px; font-weight:700;">
              <span style="width:10px; height:10px; border-radius:3px; background:${color}; display:inline-block;"></span>
              ${cat} <span style="color:var(--subtext); font-weight:500;">(${pct}%)</span>
            </span>
            <span style="font-weight:700; color:var(--espresso);">${val.toLocaleString()}円</span>
          </div>`;
      }).join("");

      catWrap.innerHTML = `
        <div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
          <svg width="140" height="140" viewBox="0 0 140 140" style="flex-shrink:0;">
            ${arcs}
            <text x="70" y="66" text-anchor="middle" font-size="10" fill="#8C7A6B" font-weight="700">合計</text>
            <text x="70" y="82" text-anchor="middle" font-size="13" fill="#4A3B32" font-weight="700">${totalPrice.toLocaleString()}円</text>
          </svg>
          <div style="flex:1; min-width:150px;">${legend}</div>
        </div>`;
    }
  }

  // 2. 月別×区分別の積み上げ棒グラフ（HTML/CSS）
  const monthWrap = document.getElementById("monthChartWrap");
  if (monthWrap) {
    monthWrap.style.height = "auto";
    const filteredByCatOnly = historyRecords.filter(r =>
      dashSelectedCats.size === 0 || dashSelectedCats.has(r.category)
    );
    const monthKeys = [...new Set(filteredByCatOnly.map(r => r.year_month).filter(Boolean))].sort().slice(-6);
    const activeCats = [...new Set(filteredByCatOnly.map(r => r.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ja"));

    if (monthKeys.length === 0) {
      monthWrap.innerHTML = `<div style="font-size:0.8rem; color:var(--subtext); padding:16px 0;">該当する履歴がありません</div>`;
    } else {
      const monthTotals = monthKeys.map(m =>
        filteredByCatOnly.filter(r => r.year_month === m).reduce((s, r) => s + (Number(r.total_price) || 0), 0)
      );
      const maxMonthTotal = Math.max(...monthTotals, 1);

      const barsHtml = monthKeys.map((m, mIdx) => {
        const mTotal = monthTotals[mIdx];
        const segments = activeCats.map((cat, cIdx) => {
          const val = filteredByCatOnly
            .filter(r => r.year_month === m && r.category === cat)
            .reduce((s, r) => s + (Number(r.total_price) || 0), 0);
          if (val <= 0) return "";
          const hPct = Math.max(4, Math.round((val / maxMonthTotal) * 120));
          return `<div title="${cat}: ${val.toLocaleString()}円" style="width:100%; height:${hPct}px; background:${getCategoryColor(cat, cIdx)};"></div>`;
        }).join("");

        return `
          <div style="flex:1; display:flex; flex-direction:column; align-items:center; gap:4px; min-width:44px;">
            <span style="font-size:0.7rem; font-weight:700; color:var(--espresso);">${mTotal.toLocaleString()}円</span>
            <div style="width:32px; height:124px; display:flex; flex-direction:column-reverse; justify-content:flex-start; background:#F5EFE6; border-radius:8px; overflow:hidden; padding:2px;">
              ${segments}
            </div>
            <span style="font-size:0.72rem; color:var(--subtext); font-weight:700;">${m.replace("-", "/")}</span>
          </div>`;
      }).join("");

      const catLegend = activeCats.map((cat, idx) => `
        <span style="display:inline-flex; align-items:center; gap:4px; font-size:0.72rem; color:var(--subtext); font-weight:700;">
          <span style="width:9px; height:9px; border-radius:2px; background:${getCategoryColor(cat, idx)}; display:inline-block;"></span>${cat}
        </span>`).join("");

      monthWrap.innerHTML = `
        <div style="display:flex; align-items:flex-end; justify-content:space-around; gap:8px; padding-top:8px;">
          ${barsHtml}
        </div>
        <div style="display:flex; flex-wrap:wrap; justify-content:center; gap:10px; margin-top:10px; padding-top:8px; border-top:1px dashed #E6DCCF;">
          ${catLegend}
        </div>`;
    }
  }
};
