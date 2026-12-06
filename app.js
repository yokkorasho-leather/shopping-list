const STORAGE_KEY = "shima_shopping_items_v1";
const HISTORY_KEY = "shima_shopping_history_v1";

let items = [];
let selectedCategories = new Set();
let sortMode = "category";
let isStockExpanded = false;

function loadItems() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    items = JSON.parse(saved);
  } else {
    items = JSON.parse(JSON.stringify(INITIAL_ITEMS));
    saveItems();
  }
}

function saveItems() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

function showToast(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.innerText = msg;
  t.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

function initMainPage() {
  loadItems();
  renderCategoryChips();
  renderMain();
  setupCompleteButtonHold();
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
  item.status = nextStatus;
  if (nextStatus === 1 && !item.qty) item.qty = 1;
  saveItems();
  renderMain();

  if (nextStatus === 1) showToast(`「${item.name}」を買う予定に入れました`);
  if (nextStatus === 2) showToast(`🧺「${item.name}」をカゴに入れました`);
  if (nextStatus === 0) showToast(`「${item.name}」を未選択に戻しました`);
}

function changeQty(id, delta) {
  const item = items.find(i => String(i.id) === String(id));
  if (!item) return;
  const nextQty = (Number(item.qty) || 1) + delta;
  if (nextQty <= 0) {
    item.qty = 1;
    moveItem(id, 0);
  } else {
    item.qty = nextQty;
    saveItems();
    renderMain();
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

function completePurchase() {
  const boughtItems = items.filter(i => Number(i.status) === 2);
  if (boughtItems.length === 0) return;

  const today = new Date().toLocaleDateString("ja-JP");
  const history = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");

  boughtItems.forEach(item => {
    const qty = Number(item.qty) || 1;
    const unitPrice = Number(item.price) || 0;
    history.push({
      purchased_at: today,
      category: item.category,
      name: item.name,
      qty: qty,
      unit_price: unitPrice,
      total_price: qty * unitPrice
    });
    item.status = 0;
    item.qty = 1;
    item.last_purchased_at = today;
  });

  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  saveItems();
  renderMain();
  showToast(`🎉 ${boughtItems.length}点の購入を記録しました！`);
}

function initMasterPage() {
  loadItems();
  document.getElementById("gasUrlInput").value = localStorage.getItem("shima_gas_url") || "";
  document.getElementById("gasTokenInput").value = localStorage.getItem("shima_gas_token") || "";
  renderMaster();
}

function renderMaster() {
  const kw = document.getElementById("masterSearch").value.trim().toLowerCase();
  const listEl = document.getElementById("masterList");
  const filtered = items.filter(i => `${i.name} ${i.category} ${i.aisle}`.toLowerCase().includes(kw));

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
    document.getElementById("editPrice").value = item.price;
  } else {
    document.getElementById("modalTitle").innerText = "新規商品の追加";
    document.getElementById("editId").value = "";
    document.getElementById("editName").value = "";
    document.getElementById("editCategory").value = "食料品";
    document.getElementById("editAisle").value = "8";
    document.getElementById("editPrice").value = "";
  }
}

function closeEditModal() {
  document.getElementById("editModal").classList.remove("open");
}

function saveMasterItem() {
  const id = document.getElementById("editId").value;
  const name = document.getElementById("editName").value.trim();
  if (!name) return alert("商品名を入力してください");

  const category = document.getElementById("editCategory").value.trim() || "未分類";
  const aisle = document.getElementById("editAisle").value.trim() || "9";
  const price = document.getElementById("editPrice").value;

  if (id) {
    const item = items.find(i => String(i.id) === String(id));
    item.name = name;
    item.category = category;
    item.aisle = aisle;
    item.price = price;
  } else {
    items.unshift({
      id: String(Date.now()),
      category,
      name,
      aisle,
      status: 0,
      qty: 1,
      price,
      last_purchased_at: ""
    });
  }

  saveItems();
  closeEditModal();
  renderMaster();
  showToast("保存しました！");
}

function deleteMasterItem(id) {
  if (!confirm("この商品を削除しますか？")) return;
  items = items.filter(i => String(i.id) !== String(id));
  saveItems();
  renderMaster();
  showToast("削除しました");
}

function saveGasSettings() {
  localStorage.setItem("shima_gas_url", document.getElementById("gasUrlInput").value.trim());
  localStorage.setItem("shima_gas_token", document.getElementById("gasTokenInput").value.trim());
  showToast("連携設定を保存しました");
}

function resetToInitial125() {
  if (!confirm("現在の編集内容をリセットして、Notionの初期125件に戻しますか？")) return;
  items = JSON.parse(JSON.stringify(INITIAL_ITEMS));
  saveItems();
  renderMaster();
  showToast("初期125件に戻しました");
}
