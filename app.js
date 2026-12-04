import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  getDocs,
  limit,
  query,
  orderBy,
  onSnapshot,
  updateDoc,
  setDoc,
  addDoc,
  deleteDoc,
  writeBatch,
  runTransaction,
  increment,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// Firebase Yapılandırması
const firebaseConfig = {
  apiKey: "AIzaSyBx0HKLurY-xy8AX9Ie0ZDwnqUOic9nQwU",
  authDomain: "ortakstok-f7c30.firebaseapp.com",
  projectId: "ortakstok-f7c30",
  storageBucket: "ortakstok-f7c30.firebasestorage.app",
  messagingSenderId: "801281556622",
  appId: "1:801281556622:web:cd9c8888411c918a8cc9df"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// Mevcut Firestore şemasıyla birebir uyumlu koleksiyon ve alan adları
const KOLEKSIYON_STOKLAR = "stoklar";
const KOLEKSIYON_NOTLAR = "notlar";
const AUTHOR_STORAGE_KEY = "ortakStokKullaniciAdi";
const NEW_CATEGORY_SENTINEL = "__YENI_KATEGORI__";
const DEFAULT_KATEGORILER = ["Beyaz Et", "Kırmızı Et", "Balık"];

const SABIT_URUNLER = [
  // Beyaz Et
  { id: "tavuk_gogsu_bonfile", ad: "Tavuk Göğsü Bonfile", kategori: "Beyaz Et", stok: 0, sira: 0 },
  { id: "tavuk_talex", ad: "Tavuk Talex", kategori: "Beyaz Et", stok: 0, sira: 1 },
  { id: "london_julyen", ad: "London / Jülyen", kategori: "Beyaz Et", stok: 0, sira: 2 },
  { id: "finger", ad: "Finger", kategori: "Beyaz Et", stok: 0, sira: 3 },

  // Kırmızı Et
  { id: "bonfile", ad: "Bonfile", kategori: "Kırmızı Et", stok: 0, sira: 4 },
  { id: "barbeku_eti", ad: "Barbekü Eti", kategori: "Kırmızı Et", stok: 0, sira: 5 },
  { id: "hamburger_160_gr", ad: "Hamburger 160 gr", kategori: "Kırmızı Et", stok: 0, sira: 6 },
  { id: "hamburger_100_gr", ad: "Hamburger 100 gr", kategori: "Kırmızı Et", stok: 0, sira: 7 },
  { id: "izgara_kofte", ad: "Izgara Köfte", kategori: "Kırmızı Et", stok: 0, sira: 8 },

  // Balık
  { id: "somon", ad: "Somon", kategori: "Balık", stok: 0, sira: 9 },
  { id: "mezgit", ad: "Mezgit", kategori: "Balık", stok: 0, sira: 10 }
];

const state = {
  urunler: [],
  notlar: [],
  yukleniyor: true,
  secilenKategori: "Beyaz Et",
  formMode: "add", // "add" | "edit"
  editingUrunId: null,
  actionTargetUrun: null,
  silinecekUrun: null,
  isDragging: false,
  pendingRenderAfterDrag: false
};

const pendingDebounceTimers = new Map();

// DOM Referansları
const syncStatusEl = document.getElementById("syncStatus");
const syncTextEl = syncStatusEl.querySelector(".sync-text");
const loadingStateEl = document.getElementById("loadingState");
const categoriesContainerEl = document.getElementById("categoriesContainer");
const errorBannerEl = document.getElementById("errorBanner");
const errorBannerTextEl = document.getElementById("errorBannerText");
const dismissErrorBtn = document.getElementById("dismissErrorBtn");

// Ürün Ekle / Düzenle Modalı
const openAddProductBtn = document.getElementById("openAddProductBtn");
const productFormModal = document.getElementById("productFormModal");
const productFormTitle = document.getElementById("productFormTitle");
const cancelProductFormBtn = document.getElementById("cancelProductFormBtn");
const productForm = document.getElementById("productForm");
const productNameInput = document.getElementById("productNameInput");
const saveProductBtn = document.getElementById("saveProductBtn");
const categorySelector = document.getElementById("categorySelector");
const newCategoryWrap = document.getElementById("newCategoryWrap");
const newCategoryInput = document.getElementById("newCategoryInput");

// Ortak Notlar Modalı
const openNotesBtn = document.getElementById("openNotesBtn");
const notesCountBadge = document.getElementById("notesCountBadge");
const notesModal = document.getElementById("notesModal");
const closeNotesBtn = document.getElementById("closeNotesBtn");
const addNoteForm = document.getElementById("addNoteForm");
const noteAuthorInput = document.getElementById("noteAuthorInput");
const noteContentInput = document.getElementById("noteContentInput");
const sendNoteBtn = document.getElementById("sendNoteBtn");
const notesListEl = document.getElementById("notesList");

// Basılı Tutma (Long Press) İşlem Menüsü
const productActionModal = document.getElementById("productActionModal");
const productActionCategory = document.getElementById("productActionCategory");
const productActionTitle = document.getElementById("productActionTitle");
const actionEditProductBtn = document.getElementById("actionEditProductBtn");
const actionDeleteProductBtn = document.getElementById("actionDeleteProductBtn");
const actionCancelBtn = document.getElementById("actionCancelBtn");

// Silme Onay Modalı
const deleteConfirmModal = document.getElementById("deleteConfirmModal");
const deleteConfirmDesc = document.getElementById("deleteConfirmDesc");
const cancelDeleteBtn = document.getElementById("cancelDeleteBtn");
const confirmDeleteBtn = document.getElementById("confirmDeleteBtn");

const trDateFormatter = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit"
});

function setSyncStatus(mode, text) {
  syncStatusEl.classList.remove("live", "error");
  if (mode) syncStatusEl.classList.add(mode);
  syncTextEl.textContent = text;
}

function showError(message) {
  errorBannerTextEl.textContent = message;
  errorBannerEl.classList.remove("hidden");
  setSyncStatus("error", "Hata");
}

function hideError() {
  errorBannerEl.classList.add("hidden");
}

function isBarbekuProduct(ad) {
  const norm = ad.trim().toLocaleLowerCase("tr-TR");
  return norm === "barbekü" || norm === "barbekü eti";
}

function getCategoryIconType(kategori) {
  const norm = kategori.trim().toLocaleLowerCase("tr-TR");
  if (norm === "beyaz et") return "poultry";
  if (norm === "kırmızı et") return "meat";
  if (norm === "balık") return "fish";
  return "customCategory";
}

function createSvgIcon(type) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");

  if (type === "grip") {
    const coords = [
      [9, 5],
      [15, 5],
      [9, 12],
      [15, 12],
      [9, 19],
      [15, 19]
    ];
    for (const [cx, cy] of coords) {
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("cx", String(cx));
      dot.setAttribute("cy", String(cy));
      dot.setAttribute("r", "1.7");
      dot.setAttribute("fill", "currentColor");
      svg.appendChild(dot);
    }
    return svg;
  }

  const path = document.createElementNS(ns, "path");
  if (type === "minus") {
    path.setAttribute("d", "M6 12h12");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2.6");
    path.setAttribute("stroke-linecap", "round");
    svg.appendChild(path);
  } else if (type === "plus") {
    path.setAttribute("d", "M12 6v12M6 12h12");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2.6");
    path.setAttribute("stroke-linecap", "round");
    svg.appendChild(path);
  } else if (type === "trash") {
    path.setAttribute(
      "d",
      "M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"
    );
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
  } else if (type === "poultry") {
    svg.classList.add("category-icon");
    path.setAttribute(
      "d",
      "M12 3c2.5 3 5 5.6 5 9.2A5 5 0 1 1 7 12.2c0-2.1 1.1-4.1 2.4-5.7.4 1.3 1.4 2.1 2.4 2.1.2-2 .1-3.7.2-5.6z"
    );
    path.setAttribute("fill", "currentColor");
    svg.appendChild(path);
  } else if (type === "meat") {
    svg.classList.add("category-icon");
    path.setAttribute(
      "d",
      "M6 3v7a3 3 0 0 0 6 0V3M9 3v18M17 3c-1.7 0-3 1.8-3 4.2 0 1.8.8 3.3 2 3.8V21h2V3h-1z"
    );
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
  } else if (type === "fish") {
    svg.classList.add("category-icon");
    path.setAttribute(
      "d",
      "M2 12s4-5 10-5c4.2 0 7.4 2.3 9 5-1.6 2.7-4.8 5-9 5-6 0-10-5-10-5zm0 0l-1-3m1 3l-1 3"
    );
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);

    const eye = document.createElementNS(ns, "circle");
    eye.setAttribute("cx", "16.5");
    eye.setAttribute("cy", "11.5");
    eye.setAttribute("r", "1.1");
    eye.setAttribute("fill", "currentColor");
    svg.appendChild(eye);
  } else if (type === "customCategory") {
    svg.classList.add("category-icon");
    path.setAttribute(
      "d",
      "M21 8l-9-4-9 4 9 4 9-4zm-18 4l9 4 9-4m-18 4l9 4 9-4"
    );
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
  }
  return svg;
}

// Dinamik Kategori Listeleri
function getScreenCategories() {
  const map = new Map();
  for (const urun of state.urunler) {
    const existing = map.get(urun.kategori);
    const siraVal = Number.isFinite(urun.sira) ? urun.sira : Number.MAX_SAFE_INTEGER;
    if (existing === undefined || siraVal < existing) {
      map.set(urun.kategori, siraVal);
    }
  }

  const ordered = [];
  for (const def of DEFAULT_KATEGORILER) {
    if (map.has(def)) {
      ordered.push(def);
    }
  }

  const extras = Array.from(map.keys())
    .filter((cat) => !DEFAULT_KATEGORILER.includes(cat))
    .sort((a, b) => {
      const sa = map.get(a);
      const sb = map.get(b);
      if (sa !== sb) return sa - sb;
      return a.localeCompare(b, "tr");
    });

  return [...ordered, ...extras];
}

function getSelectableCategories() {
  const extras = Array.from(new Set(state.urunler.map((u) => u.kategori)))
    .filter((cat) => !DEFAULT_KATEGORILER.includes(cat))
    .sort((a, b) => a.localeCompare(b, "tr"));
  return [...DEFAULT_KATEGORILER, ...extras];
}

// Firestore İşlemleri
async function stokArtir(urun) {
  clearPendingInputTimer(urun.id);
  try {
    const belgeRef = doc(db, KOLEKSIYON_STOKLAR, urun.id);
    await updateDoc(belgeRef, {
      stok: increment(1)
    });
  } catch (err) {
    showError(`Stok artırılamadı: ${err.message}`);
  }
}

async function stokAzalt(urun) {
  clearPendingInputTimer(urun.id);
  if (urun.stok <= 0) return;

  const belgeRef = doc(db, KOLEKSIYON_STOKLAR, urun.id);
  try {
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(belgeRef);
      if (!snap.exists()) return;

      const mevcutStok = Math.max(0, Math.floor(Number(snap.data()?.stok ?? 0)));
      if (mevcutStok <= 0) return;

      transaction.update(belgeRef, {
        stok: increment(-1)
      });
    });
  } catch (err) {
    showError(`Stok azaltılamadı: ${err.message}`);
  }
}

async function stokAyarla(urun, yeniStok) {
  const guvenliStok = Math.max(0, Math.floor(Number(yeniStok) || 0));
  if (guvenliStok === urun.stok) return;

  urun.stok = guvenliStok;
  const belgeRef = doc(db, KOLEKSIYON_STOKLAR, urun.id);

  try {
    await setDoc(
      belgeRef,
      {
        ad: urun.ad,
        kategori: urun.kategori,
        stok: guvenliStok,
        sira: Number.isFinite(urun.sira) ? urun.sira : 0
      },
      { merge: true }
    );
  } catch (err) {
    showError(`Stok kaydedilemedi: ${err.message}`);
  }
}

async function urunEkle(ad, kategori) {
  const temizAd = ad.trim();
  const temizKategori = kategori.trim();
  if (!temizAd || !temizKategori) return;

  const maxSira = state.urunler.reduce(
    (maxVal, item) =>
      Number.isFinite(item.sira) && item.sira < 1e9 && item.sira > maxVal ? item.sira : maxVal,
    -1
  );
  const yeniSira = maxSira + 1;

  try {
    const yeniBelgeRef = doc(collection(db, KOLEKSIYON_STOKLAR));
    await setDoc(yeniBelgeRef, {
      ad: temizAd,
      kategori: temizKategori,
      stok: 0,
      sira: yeniSira
    });
  } catch (err) {
    showError(`Ürün eklenemedi: ${err.message}`);
  }
}

async function urunGuncelle(urunId, ad, kategori) {
  const temizAd = ad.trim();
  const temizKategori = kategori.trim();
  if (!urunId || !temizAd || !temizKategori) return;

  try {
    await updateDoc(doc(db, KOLEKSIYON_STOKLAR, urunId), {
      ad: temizAd,
      kategori: temizKategori
    });
  } catch (err) {
    showError(`Ürün güncellenemedi: ${err.message}`);
  }
}

async function urunSil(urun) {
  clearPendingInputTimer(urun.id);
  try {
    await deleteDoc(doc(db, KOLEKSIYON_STOKLAR, urun.id));
  } catch (err) {
    showError(`Ürün silinemedi: ${err.message}`);
  }
}

async function persistCategoryOrder(kategori, orderedIds) {
  const currentSorted = getSortedProductsForCategory(kategori);
  const currentIds = currentSorted.map((u) => u.id);
  if (
    currentIds.length === orderedIds.length &&
    currentIds.every((id, i) => id === orderedIds[i])
  ) {
    return;
  }

  // Mevcut sira havuzunu koruyarak kesin artan sıra değerleri üret
  const finiteSiras = currentSorted
    .map((u) => (Number.isFinite(u.sira) && u.sira < 1e9 ? u.sira : null))
    .filter((v) => v !== null)
    .sort((a, b) => a - b);

  const slots = [];
  for (let i = 0; i < orderedIds.length; i++) {
    const candidate = finiteSiras[i];
    if (i === 0) {
      slots.push(candidate !== undefined ? candidate : 0);
    } else {
      const prev = slots[i - 1];
      slots.push(candidate !== undefined && candidate > prev ? candidate : prev + 1);
    }
  }

  const batch = writeBatch(db);
  let hasChanges = false;

  orderedIds.forEach((id, idx) => {
    const urun = state.urunler.find((u) => u.id === id);
    const yeniSira = slots[idx];
    if (urun && urun.sira !== yeniSira) {
      urun.sira = yeniSira;
      batch.update(doc(db, KOLEKSIYON_STOKLAR, id), { sira: yeniSira });
      hasChanges = true;
    }
  });

  if (!hasChanges) return;

  try {
    await batch.commit();
  } catch (err) {
    showError(`Sıralama kaydedilemedi: ${err.message}`);
  }
}

async function notEkle(yazar, icerik) {
  const temizYazar = yazar.trim();
  const temizIcerik = icerik.trim();
  if (!temizYazar || !temizIcerik) return;

  try {
    await addDoc(collection(db, KOLEKSIYON_NOTLAR), {
      yazar: temizYazar,
      icerik: temizIcerik,
      tarih: serverTimestamp()
    });
  } catch (err) {
    showError(`Not gönderilemedi: ${err.message}`);
  }
}

async function notSil(notId) {
  try {
    await deleteDoc(doc(db, KOLEKSIYON_NOTLAR, notId));
  } catch (err) {
    showError(`Not silinemedi: ${err.message}`);
  }
}

function clearPendingInputTimer(urunId) {
  const timer = pendingDebounceTimers.get(urunId);
  if (timer) {
    clearTimeout(timer);
    pendingDebounceTimers.delete(urunId);
  }
}

function getSortedProductsForCategory(kategoriId) {
  return state.urunler
    .filter((u) => u.kategori === kategoriId)
    .sort((a, b) => {
      if (a.sira === b.sira) {
        return a.ad.localeCompare(b.ad, "tr");
      }
      return a.sira - b.sira;
    });
}

function updateRowNameDisplay(infoEl, urunAd) {
  const nameEl = infoEl.querySelector(".product-name");
  if (nameEl.textContent !== urunAd) {
    nameEl.textContent = urunAd;
  }

  const needsBarbekuTag = isBarbekuProduct(urunAd);
  let tagEl = infoEl.querySelector(".product-note-tag");

  if (needsBarbekuTag && !tagEl) {
    tagEl = document.createElement("span");
    tagEl.className = "product-note-tag";
    tagEl.textContent = "(Paketlenmiş / Paketlenecek)";
    infoEl.appendChild(tagEl);
  } else if (!needsBarbekuTag && tagEl) {
    tagEl.remove();
  }
}

// Akıllı DOM güncelleme
function renderProducts() {
  if (state.isDragging) {
    state.pendingRenderAfterDrag = true;
    return;
  }

  if (state.yukleniyor) {
    loadingStateEl.classList.remove("hidden");
    categoriesContainerEl.classList.add("hidden");
    return;
  }

  loadingStateEl.classList.add("hidden");
  categoriesContainerEl.classList.remove("hidden");

  const screenCategories = getScreenCategories();

  const activeEl = document.activeElement;
  const activeRow = activeEl?.classList?.contains("stock-input")
    ? activeEl.closest(".product-row")
    : null;
  const activeUrunId = activeRow?.dataset?.id ?? null;

  const renderedCategories = Array.from(
    categoriesContainerEl.querySelectorAll(".category-section")
  ).map((el) => el.dataset.category);
  const renderedIds = Array.from(categoriesContainerEl.querySelectorAll(".product-row")).map(
    (el) => el.dataset.id
  );
  const nextIds = screenCategories.flatMap((kat) =>
    getSortedProductsForCategory(kat).map((u) => u.id)
  );

  const sameStructure =
    renderedCategories.length === screenCategories.length &&
    renderedCategories.every((cat, idx) => cat === screenCategories[idx]) &&
    renderedIds.length === nextIds.length &&
    renderedIds.every((id, idx) => id === nextIds[idx]);

  if (sameStructure && screenCategories.length > 0) {
    for (const urun of state.urunler) {
      const row = categoriesContainerEl.querySelector(
        `.product-row[data-id="${CSS.escape(urun.id)}"]`
      );
      if (!row) continue;

      updateRowNameDisplay(row.querySelector(".product-info"), urun.ad);

      const minusBtn = row.querySelector(".step-btn.minus");
      minusBtn.disabled = urun.stok <= 0;

      const inputEl = row.querySelector(".stock-input");
      if (urun.id !== activeUrunId || Number(inputEl.value) === urun.stok) {
        if (document.activeElement !== inputEl) {
          inputEl.value = String(urun.stok);
        }
      }
    }
    return;
  }

  const fragment = document.createDocumentFragment();

  if (screenCategories.length === 0) {
    const emptyBox = document.createElement("div");
    emptyBox.className = "product-card-list";
    const emptyMsg = document.createElement("div");
    emptyMsg.className = "empty-category";
    emptyMsg.textContent = "Henüz ürün yok. Sağ üstteki + butonuyla ürün ekleyin.";
    emptyBox.appendChild(emptyMsg);
    fragment.appendChild(emptyBox);
    categoriesContainerEl.replaceChildren(fragment);
    return;
  }

  for (const kat of screenCategories) {
    const urunler = getSortedProductsForCategory(kat);

    const section = document.createElement("section");
    section.className = "category-section";
    section.dataset.category = kat;

    const header = document.createElement("div");
    header.className = "category-header";

    const titleWrap = document.createElement("div");
    titleWrap.className = "category-title-wrap";
    titleWrap.appendChild(createSvgIcon(getCategoryIconType(kat)));

    const h2 = document.createElement("h2");
    h2.className = "category-title";
    h2.textContent = `${kat}`;
    titleWrap.appendChild(h2);

    const countSpan = document.createElement("span");
    countSpan.className = "category-count";
    countSpan.textContent = `${urunler.length} ürün`;

    header.appendChild(titleWrap);
    header.appendChild(countSpan);
    section.appendChild(header);

    const cardList = document.createElement("div");
    cardList.className = "product-card-list";

    for (const urun of urunler) {
      cardList.appendChild(createProductRow(urun, cardList));
    }

    section.appendChild(cardList);
    fragment.appendChild(section);
  }

  categoriesContainerEl.replaceChildren(fragment);
}

function attachLongPressHandlers(row, urunId) {
  let pressTimer = null;
  let startX = 0;
  let startY = 0;
  let didTriggerLongPress = false;

  const getCurrentUrun = () => state.urunler.find((item) => item.id === urunId);

  const cancelPress = () => {
    if (pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
    row.classList.remove("pressing");
  };

  row.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (
      e.target.closest(".drag-handle") ||
      e.target.closest(".product-controls") ||
      e.target.closest("input") ||
      e.target.closest("button")
    ) {
      return;
    }

    cancelPress();
    didTriggerLongPress = false;
    startX = e.clientX;
    startY = e.clientY;
    row.classList.add("pressing");

    pressTimer = setTimeout(() => {
      pressTimer = null;
      didTriggerLongPress = true;
      row.classList.remove("pressing");
      if (typeof navigator.vibrate === "function") {
        navigator.vibrate(18);
      }
      const guncel = getCurrentUrun();
      if (guncel) {
        openProductActionModal(guncel);
      }
    }, 460);
  });

  row.addEventListener("pointermove", (e) => {
    if (!pressTimer) return;
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
      cancelPress();
    }
  });

  row.addEventListener("pointerup", cancelPress);
  row.addEventListener("pointercancel", cancelPress);
  row.addEventListener("pointerleave", cancelPress);

  row.addEventListener("click", (e) => {
    if (didTriggerLongPress) {
      e.preventDefault();
      e.stopPropagation();
      didTriggerLongPress = false;
    }
  });

  row.addEventListener("contextmenu", (e) => {
    if (e.target.closest(".stock-input")) return;
    e.preventDefault();
    cancelPress();
    const guncel = getCurrentUrun();
    if (guncel) {
      openProductActionModal(guncel);
    }
  });
}

function attachDragHandlers(dragHandle, row, cardList, urunId, kategori) {
  dragHandle.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }

    const rowRect = row.getBoundingClientRect();
    const startY = e.clientY;

    state.isDragging = true;
    state.pendingRenderAfterDrag = false;

    const floating = row.cloneNode(true);
    floating.classList.add("drag-floating");
    floating.style.left = `${rowRect.left}px`;
    floating.style.top = `${rowRect.top}px`;
    floating.style.width = `${rowRect.width}px`;
    floating.style.height = `${rowRect.height}px`;
    document.body.appendChild(floating);

    row.style.height = `${rowRect.height}px`;
    row.classList.add("drag-placeholder");

    const pointerId = e.pointerId;
    try {
      dragHandle.setPointerCapture(pointerId);
    } catch {
      // Bazı tarayıcılarda opsiyonel
    }

    const onPointerMove = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();

      const dy = moveEvent.clientY - startY;
      floating.style.transform = `translate3d(0, ${dy}px, 0)`;

      const siblings = Array.from(cardList.querySelectorAll(".product-row")).filter(
        (el) => el !== row
      );

      let insertBeforeEl = null;
      for (const sib of siblings) {
        const rect = sib.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        if (moveEvent.clientY < mid) {
          insertBeforeEl = sib;
          break;
        }
      }

      if (insertBeforeEl) {
        if (row.nextElementSibling !== insertBeforeEl) {
          cardList.insertBefore(row, insertBeforeEl);
        }
      } else {
        if (cardList.lastElementChild !== row) {
          cardList.appendChild(row);
        }
      }
    };

    const finishDrag = async (endEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      dragHandle.removeEventListener("pointermove", onPointerMove);
      dragHandle.removeEventListener("pointerup", finishDrag);
      dragHandle.removeEventListener("pointercancel", finishDrag);

      try {
        dragHandle.releasePointerCapture(pointerId);
      } catch {
        // Yoksay
      }

      floating.remove();
      row.classList.remove("drag-placeholder");
      row.style.height = "";
      state.isDragging = false;

      const orderedIds = Array.from(cardList.querySelectorAll(".product-row")).map(
        (el) => el.dataset.id
      );

      await persistCategoryOrder(kategori, orderedIds);

      if (state.pendingRenderAfterDrag) {
        state.pendingRenderAfterDrag = false;
        renderProducts();
      }
    };

    dragHandle.addEventListener("pointermove", onPointerMove);
    dragHandle.addEventListener("pointerup", finishDrag);
    dragHandle.addEventListener("pointercancel", finishDrag);
  });
}

function createProductRow(urun, cardList) {
  const row = document.createElement("div");
  row.className = "product-row";
  row.dataset.id = urun.id;

  const dragHandle = document.createElement("button");
  dragHandle.type = "button";
  dragHandle.className = "drag-handle";
  dragHandle.setAttribute("aria-label", `${urun.ad} sırasını değiştir`);
  dragHandle.title = "Sıralamak için sürükleyin";
  dragHandle.appendChild(createSvgIcon("grip"));

  const infoWrap = document.createElement("div");
  infoWrap.className = "product-info";
  const nameSpan = document.createElement("span");
  nameSpan.className = "product-name";
  infoWrap.appendChild(nameSpan);
  updateRowNameDisplay(infoWrap, urun.ad);

  const controls = document.createElement("div");
  controls.className = "product-controls";

  const minusBtn = document.createElement("button");
  minusBtn.type = "button";
  minusBtn.className = "step-btn minus";
  minusBtn.setAttribute("aria-label", `${urun.ad} stok azalt`);
  minusBtn.disabled = urun.stok <= 0;
  minusBtn.appendChild(createSvgIcon("minus"));

  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "numeric";
  input.pattern = "[0-9]*";
  input.className = "stock-input";
  input.value = String(urun.stok);
  input.setAttribute("aria-label", `${urun.ad} stok miktarı`);

  const plusBtn = document.createElement("button");
  plusBtn.type = "button";
  plusBtn.className = "step-btn plus";
  plusBtn.setAttribute("aria-label", `${urun.ad} stok artır`);
  plusBtn.appendChild(createSvgIcon("plus"));

  const getCurrentUrun = () => state.urunler.find((item) => item.id === urun.id) ?? urun;

  minusBtn.addEventListener("click", () => {
    input.blur();
    stokAzalt(getCurrentUrun());
  });

  plusBtn.addEventListener("click", () => {
    input.blur();
    stokArtir(getCurrentUrun());
  });

  input.addEventListener("focus", () => {
    requestAnimationFrame(() => {
      input.select();
    });
  });

  input.addEventListener("input", () => {
    const sadeceRakam = input.value.replace(/\D/g, "");
    if (sadeceRakam !== input.value) {
      input.value = sadeceRakam;
    }

    if (sadeceRakam === "") {
      clearPendingInputTimer(urun.id);
      return;
    }

    const girilen = Math.max(0, parseInt(sadeceRakam, 10));
    minusBtn.disabled = girilen <= 0;

    clearPendingInputTimer(urun.id);
    const timer = setTimeout(() => {
      pendingDebounceTimers.delete(urun.id);
      stokAyarla(getCurrentUrun(), girilen);
    }, 300);
    pendingDebounceTimers.set(urun.id, timer);
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      input.blur();
    }
  });

  input.addEventListener("blur", () => {
    clearPendingInputTimer(urun.id);
    const guncel = getCurrentUrun();
    const sadeceRakam = input.value.replace(/\D/g, "");
    if (sadeceRakam === "") {
      input.value = String(guncel.stok);
      minusBtn.disabled = guncel.stok <= 0;
      return;
    }
    const girilen = Math.max(0, parseInt(sadeceRakam, 10));
    input.value = String(girilen);
    minusBtn.disabled = girilen <= 0;
    if (girilen !== guncel.stok) {
      stokAyarla(guncel, girilen);
    }
  });

  attachLongPressHandlers(row, urun.id);
  attachDragHandlers(dragHandle, row, cardList, urun.id, urun.kategori);

  controls.append(minusBtn, input, plusBtn);
  row.append(dragHandle, infoWrap, controls);
  return row;
}

function renderNotes() {
  if (state.notlar.length > 0) {
    notesCountBadge.textContent = String(state.notlar.length);
    notesCountBadge.classList.remove("hidden");
  } else {
    notesCountBadge.classList.add("hidden");
  }

  const fragment = document.createDocumentFragment();
  if (state.notlar.length === 0) {
    const empty = document.createElement("div");
    empty.className = "notes-empty";
    empty.textContent = "Henüz ortak not eklenmedi.";
    fragment.appendChild(empty);
  } else {
    for (const notItem of state.notlar) {
      const card = document.createElement("article");
      card.className = "note-card";

      const top = document.createElement("div");
      top.className = "note-card-top";

      const authorEl = document.createElement("span");
      authorEl.className = "note-author";
      authorEl.textContent = notItem.yazar;

      const metaRight = document.createElement("div");
      metaRight.className = "note-meta-right";

      const dateEl = document.createElement("span");
      dateEl.className = "note-date";
      dateEl.textContent = trDateFormatter.format(notItem.tarih);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "note-delete-btn";
      delBtn.setAttribute("aria-label", `${notItem.yazar} notunu sil`);
      delBtn.appendChild(createSvgIcon("trash"));
      delBtn.addEventListener("click", () => {
        notSil(notItem.id);
      });

      metaRight.append(dateEl, delBtn);
      top.append(authorEl, metaRight);

      const textEl = document.createElement("p");
      textEl.className = "note-text";
      textEl.textContent = notItem.icerik;

      card.append(top, textEl);
      fragment.appendChild(card);
    }
  }

  notesListEl.replaceChildren(fragment);
}

// Ürün Ekle / Düzenle Modalı & Dinamik Kategori Seçici
function renderCategorySelector(selectedCategory) {
  const categories = getSelectableCategories();
  const fragment = document.createDocumentFragment();

  for (const cat of categories) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "category-pill";
    btn.dataset.category = cat;
    btn.setAttribute("role", "radio");
    btn.textContent = cat;
    fragment.appendChild(btn);
  }

  const newBtn = document.createElement("button");
  newBtn.type = "button";
  newBtn.className = "category-pill new-cat-pill";
  newBtn.dataset.category = NEW_CATEGORY_SENTINEL;
  newBtn.setAttribute("role", "radio");
  newBtn.textContent = "+ Yeni Kategori Oluştur";
  fragment.appendChild(newBtn);

  categorySelector.replaceChildren(fragment);
  selectCategory(selectedCategory || categories[0] || "Beyaz Et");
}

function selectCategory(kategori) {
  state.secilenKategori = kategori;
  const isNew = kategori === NEW_CATEGORY_SENTINEL;

  for (const pill of categorySelector.querySelectorAll(".category-pill")) {
    const isMatch = pill.dataset.category === kategori;
    pill.classList.toggle("active", isMatch);
    pill.setAttribute("aria-checked", isMatch ? "true" : "false");
  }

  newCategoryWrap.classList.toggle("hidden", !isNew);
  if (isNew) {
    requestAnimationFrame(() => newCategoryInput.focus());
  }
  updateSaveProductBtnState();
}

function updateSaveProductBtnState() {
  const nameValid = productNameInput.value.trim().length > 0;
  const categoryValid =
    state.secilenKategori === NEW_CATEGORY_SENTINEL
      ? newCategoryInput.value.trim().length > 0
      : state.secilenKategori.trim().length > 0;
  saveProductBtn.disabled = !(nameValid && categoryValid);
}

function openProductFormModal(mode = "add", urun = null) {
  state.formMode = mode;
  state.editingUrunId = mode === "edit" && urun ? urun.id : null;
  productFormTitle.textContent = mode === "edit" ? "Ürünü Düzenle" : "Yeni Ürün Ekle";

  productNameInput.value = mode === "edit" && urun ? urun.ad : "";
  newCategoryInput.value = "";

  const initialCat = mode === "edit" && urun ? urun.kategori : "Beyaz Et";
  renderCategorySelector(initialCat);

  productFormModal.classList.remove("hidden");
  updateSaveProductBtnState();
  requestAnimationFrame(() => productNameInput.focus());
}

function closeProductFormModal() {
  productFormModal.classList.add("hidden");
  state.editingUrunId = null;
}

// Long-Press İşlem Menüsü
function openProductActionModal(urun) {
  state.actionTargetUrun = urun;
  productActionCategory.textContent = `${urun.kategori} (Tezgah)`;
  productActionTitle.textContent = urun.ad;
  productActionModal.classList.remove("hidden");
}

function closeProductActionModal() {
  state.actionTargetUrun = null;
  productActionModal.classList.add("hidden");
}

function openNotesModal() {
  notesModal.classList.remove("hidden");
  updateSendNoteBtnState();
}

function closeNotesModal() {
  notesModal.classList.add("hidden");
}

function openDeleteConfirm(urun) {
  state.silinecekUrun = urun;
  deleteConfirmDesc.textContent = `"${urun.ad}" ürününü stok listesinden kalıcı olarak silmek istiyor musunuz?`;
  deleteConfirmModal.classList.remove("hidden");
}

function closeDeleteConfirm() {
  state.silinecekUrun = null;
  deleteConfirmModal.classList.add("hidden");
}

function updateSendNoteBtnState() {
  const valid =
    noteAuthorInput.value.trim().length > 0 && noteContentInput.value.trim().length > 0;
  sendNoteBtn.disabled = !valid;
}

// Olay Dinleyicileri
dismissErrorBtn.addEventListener("click", hideError);

openAddProductBtn.addEventListener("click", () => openProductFormModal("add"));
cancelProductFormBtn.addEventListener("click", closeProductFormModal);
productFormModal.addEventListener("click", (e) => {
  if (e.target === productFormModal) closeProductFormModal();
});

productNameInput.addEventListener("input", updateSaveProductBtnState);
newCategoryInput.addEventListener("input", updateSaveProductBtnState);

categorySelector.addEventListener("click", (e) => {
  const pill = e.target.closest(".category-pill");
  if (!pill) return;
  selectCategory(pill.dataset.category);
});

productForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const ad = productNameInput.value.trim();
  const kategori =
    state.secilenKategori === NEW_CATEGORY_SENTINEL
      ? newCategoryInput.value.trim()
      : state.secilenKategori.trim();

  if (!ad || !kategori) return;

  const mode = state.formMode;
  const editId = state.editingUrunId;
  closeProductFormModal();

  if (mode === "edit" && editId) {
    await urunGuncelle(editId, ad, kategori);
  } else {
    await urunEkle(ad, kategori);
  }
});

// Basılı Tutma Menü Olayları
actionCancelBtn.addEventListener("click", closeProductActionModal);
productActionModal.addEventListener("click", (e) => {
  if (e.target === productActionModal) closeProductActionModal();
});

actionEditProductBtn.addEventListener("click", () => {
  const target = state.actionTargetUrun;
  closeProductActionModal();
  if (target) {
    openProductFormModal("edit", target);
  }
});

actionDeleteProductBtn.addEventListener("click", () => {
  const target = state.actionTargetUrun;
  closeProductActionModal();
  if (target) {
    openDeleteConfirm(target);
  }
});

openNotesBtn.addEventListener("click", openNotesModal);
closeNotesBtn.addEventListener("click", closeNotesModal);
notesModal.addEventListener("click", (e) => {
  if (e.target === notesModal) closeNotesModal();
});

// Kayıtlı kullanıcı adını yükle ve kaydet
const savedAuthor = localStorage.getItem(AUTHOR_STORAGE_KEY);
if (savedAuthor) {
  noteAuthorInput.value = savedAuthor;
}

noteAuthorInput.addEventListener("input", () => {
  localStorage.setItem(AUTHOR_STORAGE_KEY, noteAuthorInput.value);
  updateSendNoteBtnState();
});

noteContentInput.addEventListener("input", updateSendNoteBtnState);

addNoteForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const yazar = noteAuthorInput.value.trim();
  const icerik = noteContentInput.value.trim();
  if (!yazar || !icerik) return;

  localStorage.setItem(AUTHOR_STORAGE_KEY, yazar);
  noteContentInput.value = "";
  updateSendNoteBtnState();
  await notEkle(yazar, icerik);
});

cancelDeleteBtn.addEventListener("click", closeDeleteConfirm);
deleteConfirmModal.addEventListener("click", (e) => {
  if (e.target === deleteConfirmModal) closeDeleteConfirm();
});
confirmDeleteBtn.addEventListener("click", async () => {
  const target = state.silinecekUrun;
  closeDeleteConfirm();
  if (target) {
    await urunSil(target);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!deleteConfirmModal.classList.contains("hidden")) {
    closeDeleteConfirm();
  } else if (!productActionModal.classList.contains("hidden")) {
    closeProductActionModal();
  } else if (!productFormModal.classList.contains("hidden")) {
    closeProductFormModal();
  } else if (!notesModal.classList.contains("hidden")) {
    closeNotesModal();
  }
});

// Başlangıç Verisi ve Canlı Dinleme
async function baslangicVerisiniHazirlaVeDinle() {
  try {
    const ilkSorgu = query(collection(db, KOLEKSIYON_STOKLAR), limit(1));
    const ilkSnapshot = await getDocs(ilkSorgu);

    if (ilkSnapshot.empty) {
      const batch = writeBatch(db);
      for (const urun of SABIT_URUNLER) {
        const belgeRef = doc(db, KOLEKSIYON_STOKLAR, urun.id);
        batch.set(belgeRef, {
          ad: urun.ad,
          kategori: urun.kategori,
          stok: urun.stok,
          sira: urun.sira
        });
      }
      await batch.commit();
    }
  } catch (err) {
    state.yukleniyor = false;
    renderProducts();
    showError(`Veritabanına bağlanılamadı: ${err.message}`);
    return;
  }

  onSnapshot(
    collection(db, KOLEKSIYON_STOKLAR),
    (snapshot) => {
      state.yukleniyor = false;
      setSyncStatus("live", "Canlı");

      const list = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (
          typeof data.ad !== "string" ||
          typeof data.kategori !== "string" ||
          !data.ad.trim() ||
          !data.kategori.trim()
        ) {
          return;
        }

        const stok = Math.max(0, Math.floor(Number(data.stok ?? 0)));
        const sira =
          typeof data.sira === "number" && Number.isFinite(data.sira)
            ? data.sira
            : Number.MAX_SAFE_INTEGER;

        list.push({
          id: docSnap.id,
          ad: data.ad,
          kategori: data.kategori.trim(),
          stok,
          sira
        });
      });

      state.urunler = list;
      renderProducts();
    },
    (err) => {
      state.yukleniyor = false;
      renderProducts();
      showError(`Stok dinleme hatası: ${err.message}`);
    }
  );
}

function notlariCanliDinle() {
  const notlarSorgu = query(collection(db, KOLEKSIYON_NOTLAR), orderBy("tarih", "desc"));

  onSnapshot(
    notlarSorgu,
    (snapshot) => {
      const list = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (typeof data.yazar !== "string" || typeof data.icerik !== "string") {
          return;
        }
        const tarih =
          data.tarih && typeof data.tarih.toDate === "function"
            ? data.tarih.toDate()
            : new Date();

        list.push({
          id: docSnap.id,
          yazar: data.yazar,
          icerik: data.icerik,
          tarih
        });
      });

      state.notlar = list;
      renderNotes();
    },
    (err) => {
      showError(`Notlar yüklenemedi: ${err.message}`);
    }
  );
}

baslangicVerisiniHazirlaVeDinle();
notlariCanliDinle();
