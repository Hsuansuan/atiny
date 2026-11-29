
import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    collection,
    doc,
    addDoc,
    updateDoc,
    deleteDoc,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";


// ==========================================
// 基礎設定
// ==========================================

const $ = id => document.getElementById(id);

const MAX_IMAGES = 3;

const MAX_IMAGE_LENGTH = 220000;

const currencies = [
    "TWD", "KRW", "JPY", "USD",
    "HKD", "EUR", "CNY"
];

const expenseCategories = [
    "演唱會",
    "專輯",
    "官方周邊",
    "小卡",
    "應援物",
    "交通",
    "住宿",
    "餐飲",
    "運費",
    "手續費",
    "代購",
    "其他"
];

const incomeCategories = [
    "出售小卡",
    "出售周邊",
    "退款",
    "其他收入"
];

const categoryIcons = {
    "演唱會": "♫",
    "專輯": "◎",
    "官方周邊": "▣",
    "小卡": "♡",
    "應援物": "☆",
    "交通": "↗",
    "住宿": "⌂",
    "餐飲": "♨",
    "運費": "□",
    "手續費": "$",
    "代購": "▣",
    "出售小卡": "♡",
    "出售周邊": "▣",
    "退款": "↶"
};


// ==========================================
// 頁面及資料狀態
// ==========================================

let records = [];

let activeUid = null;

let unsubscribeExpenses = null;

let dataStatus = "loading";

let dataError = "";

let currentTab = "records";

let expenseType = "expense";

let editingId = null;

let detailId = null;

let draftImages = [];

let formUid = null;

let busy = false;

let imageBusy = false;

let imageVersion = 0;

let initialized = false;

let getMode = () => "personal";


// ==========================================
// 共用工具
// ==========================================

function makeElement(tag, className, text) {

    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text !== undefined) {
        element.textContent = text;
    }

    return element;

}

function localDate(date = new Date()) {

    const year = date.getFullYear();

    const month = String(
        date.getMonth() + 1
    ).padStart(2, "0");

    const day = String(
        date.getDate()
    ).padStart(2, "0");

    return `${year}-${month}-${day}`;

}

function formatMoney(cents) {

    return "NT$ " + (
        cents / 100
    ).toLocaleString("zh-TW", {

        maximumFractionDigits: 2

    });

}

function formatSignedMoney(cents) {

    if (cents === 0) {
        return "$0";
    }

    return (
        cents > 0 ? "+$" : "−$"
    ) + (
        Math.abs(cents) / 100
    ).toLocaleString("zh-TW", {

        maximumFractionDigits: 2

    });

}

function formatOriginalMoney(record) {

    return record.currency + " " +
        Number(record.amount).toLocaleString(
            "zh-TW",
            { maximumFractionDigits: 2 }
        );

}

function validImage(data) {

    return typeof data === "string" &&
        /^data:image\/jpeg;base64,/.test(data) &&
        data.length <= MAX_IMAGE_LENGTH;

}

function showFormMessage(message = "", error = false) {

    const element = $("expenseFormMessage");

    element.textContent = message;

    element.className =
        "auth-message" + (error ? " error" : "");

}

function showDetailMessage(message = "", error = false) {

    const element = $("expenseDetailMessage");

    element.textContent = message;

    element.className =
        "auth-message" + (error ? " error" : "");

}


// ==========================================
// 資料路徑
// ==========================================

function expensesCollection(uid) {

    return collection(
        db,
        "users",
        uid,
        "expenses"
    );

}

function expenseDocument(uid, id) {

    return doc(
        db,
        "users",
        uid,
        "expenses",
        id
    );

}


// ==========================================
// 整理 Firebase 帳目資料
// ==========================================

function normalizeRecord(snapshot) {

    const data = snapshot.data();

    if (
        !["expense", "income"].includes(data.type) ||
        !Number.isSafeInteger(data.amountTwdCents) ||
        data.amountTwdCents <= 0
    ) {
        return null;
    }

    return {

        id: snapshot.id,
        icon: allowedExpenseIcons.includes(data.icon)
            ? data.icon
            : "",

        type: data.type,

        name: String(data.name || "未命名帳目"),

        date: String(data.date || ""),

        category: String(data.category || "其他"),

        amount: Number(data.amount || 0),

        currency: currencies.includes(data.currency)
            ? data.currency
            : "TWD",

        exchangeRate: Number(data.exchangeRate || 1),

        amountTwdCents: data.amountTwdCents,

        note: String(data.note || ""),

        images: Array.isArray(data.images)
            ? data.images
                .filter(validImage)
                .slice(0, MAX_IMAGES)
            : [],

        createdAt: data.createdAt || null

    };

}


// ==========================================
// 日期篩選
// ==========================================

function getPeriodRecords() {

    const period = $("expensePeriod").value;

    const now = new Date();

    const thisMonth = localDate(now).slice(0, 7);

    const lastMonth = localDate(
        new Date(
            now.getFullYear(),
            now.getMonth() - 1,
            1
        )
    ).slice(0, 7);

    return records.filter(record => {

        switch (period) {

            case "month":

                return record.date.startsWith(
                    thisMonth + "-"
                );

            case "lastMonth":

                return record.date.startsWith(
                    lastMonth + "-"
                );

            case "year":

                return record.date.startsWith(
                    now.getFullYear() + "-"
                );

            case "custom":

                return record.date.startsWith(
                    $("expenseCustomMonth").value + "-"
                );

            default:

                return true;

        }

    });

}


// ==========================================
// 收支統計
// ==========================================

function calculateTotals(list) {

    let expense = 0;
    let income = 0;

    list.forEach(record => {

        if (record.type === "expense") {

            expense += record.amountTwdCents;

        } else {

            income += record.amountTwdCents;

        }

    });

    return {

        expense,

        income,

        net: income - expense

    };

}


// 匯出首頁所需的本月個人支出

export function getPersonalAccountingSummary() {

    if (
        dataStatus !== "ready" ||
        activeUid !== auth.currentUser?.uid
    ) {

        return null;

    }

    const month = localDate().slice(0, 7);

    const monthlyRecords = records.filter(
        record => record.date.startsWith(month + "-")
    );

    return calculateTotals(monthlyRecords);

}

// ==========================================
// 收支總覽
// ==========================================

function renderSummary() {

    if (dataStatus !== "ready") {

        $("expenseTotal").textContent = "—";

        $("incomeTotal").textContent = "—";

        $("netTotal").textContent = "—";

        return;

    }


    // 依照選擇的日期範圍計算

    const totals = calculateTotals(
        getPeriodRecords()
    );


    // 金額格式

    const format = cents => {

        return "$" + (Math.abs(cents) / 100)
            .toLocaleString("zh-TW", {

                maximumFractionDigits: 2

            });

    };


    // 總收入

    $("incomeTotal").textContent =
        format(totals.income);

    $("incomeTotal").className =
        "amount-income";


    // 總支出

    $("expenseTotal").textContent =
        format(totals.expense);

    $("expenseTotal").className =
        "amount-expense";


    // 收支差額

    $("netTotal").textContent =

        totals.net < 0

            ? "-" + format(totals.net)

            : format(totals.net);


    // 收支差額顏色

    $("netTotal").className =

        totals.net < 0

            ? "amount-expense"

            : totals.net > 0

                ? "amount-income"

                : "";

}

// ==========================================
// 建立單筆帳目卡片
// ==========================================

function createExpenseItem(record) {

    const button = makeElement(
        "button",
        "expense-item"
    );

    button.type = "button";

    const icon = makeElement(
        "div",
        "expense-item-icon",
        record.icon || categoryIcons[record.category] || "💰"
    );

    const info = makeElement(
        "div",
        "expense-item-info"
    );

    const name = makeElement(
        "div",
        "expense-item-name",
        record.name
    );

    const metaText = [

        record.category,

        record.images.length
            ? `▧ ${record.images.length} 張圖片`
            : ""

    ].filter(Boolean).join(" · ");

    const meta = makeElement(
        "div",
        "expense-item-meta",
        metaText
    );

    info.append(name, meta);

    if (record.note) {

        info.appendChild(
            makeElement(
                "div",
                "expense-item-note",
                record.note
            )
        );

    }

    const money = makeElement(
        "div",
        "expense-item-money"
    );

    const signedAmount =
        record.type === "expense"

            ? -record.amountTwdCents

            : record.amountTwdCents;

    const amount = makeElement(

        "strong",

        record.type === "expense"

            ? "amount-expense"

            : "amount-income",

        "$" + (Math.abs(signedAmount) / 100)
            .toLocaleString("zh-TW", {
                maximumFractionDigits: 2
            })

    );

    money.appendChild(amount);

    button.append(icon, info, money);

    button.addEventListener("click", () => {

        openExpenseDetail(record.id);

    });

    return button;

}


// ==========================================
// 顯示帳目清單
// ==========================================

function renderRecords() {

    const container = $("expenseList");

    const message = $("expenseListMessage");

    container.replaceChildren();

    message.className = "auth-message";

    if (dataStatus === "loading") {

        message.textContent = "正在讀取帳目...";

        return;

    }

    if (dataStatus === "error") {

        message.textContent = dataError;

        message.classList.add("error");

        return;

    }

    const keyword = $("expenseSearch")
        .value.trim().toLowerCase();

    const type = $("expenseTypeFilter").value;

    const filtered = getPeriodRecords()

        .filter(record => {

            if (
                type !== "all" &&
                record.type !== type
            ) {
                return false;
            }

            const searchable = [
                record.name,
                record.category,
                record.note
            ].join(" ").toLowerCase();

            return searchable.includes(keyword);

        })

        .sort((a, b) =>

            b.date.localeCompare(a.date) ||

            (b.createdAt?.seconds || 0) -
            (a.createdAt?.seconds || 0)

        );

    if (!filtered.length) {

        message.textContent =
            "目前沒有符合條件的帳目";

        return;

    }

    message.textContent =
        `共 ${filtered.length} 筆帳目`;

    let previousDate = "";

    filtered.forEach(record => {

        if (previousDate !== record.date) {

            container.appendChild(

                makeElement(
                    "h4",
                    "expense-day-heading",
                    record.date
                )

            );

            previousDate = record.date;

        }

        container.appendChild(
            createExpenseItem(record)
        );

    });

}


// ==========================================
// 分類統計
// ==========================================

function renderStatistics() {

    const container = $("expenseStatistics");

    const message = $("expenseListMessage");

    container.replaceChildren();

    message.textContent = "";

    message.className = "auth-message";

    if (dataStatus !== "ready") {

        message.textContent =
            dataStatus === "error"

                ? dataError

                : "正在讀取統計資料...";

        if (dataStatus === "error") {
            message.classList.add("error");
        }

        return;

    }

    const expenses = getPeriodRecords().filter(
        record => record.type === "expense"
    );

    const totals = calculateTotals(expenses);

    container.appendChild(

        makeElement(
            "h3",
            "",
            "消費分類統計"
        )

    );

    if (!expenses.length) {

        container.appendChild(

            makeElement(
                "p",
                "auth-message",
                "目前沒有支出資料"
            )

        );

        return;

    }

    const categories = new Map();

    expenses.forEach(record => {

        categories.set(

            record.category,

            (categories.get(record.category) || 0) +
            record.amountTwdCents

        );

    });

    const sorted = [...categories.entries()]

        .sort((a, b) => b[1] - a[1]);

    sorted.forEach(([category, amount]) => {

        const percent = totals.expense

            ? amount / totals.expense * 100

            : 0;

        const row = makeElement(
            "div",
            "stat-row"
        );

        const label = makeElement(
            "div",
            "stat-label"
        );

        label.append(

            makeElement("span", "", category),

            makeElement(
                "strong",
                "",
                formatMoney(amount)
            )

        );

        const track = makeElement(
            "div",
            "stat-track"
        );

        const bar = makeElement(
            "div",
            "stat-bar"
        );

        bar.style.width = `${percent}%`;

        track.appendChild(bar);

        const percentage = makeElement(

            "p",

            "stat-percent",

            `${percent.toFixed(1)}%`

        );

        row.append(label, track, percentage);

        container.appendChild(row);

    });

}


// ==========================================
// 更新個人記帳頁面
// ==========================================

export function renderPersonalAccounting(tab = "records") {

    if (getMode() !== "personal") return;

    currentTab = tab === "statistics"

        ? "statistics"

        : "records";

    $("personalAccountingSummary").hidden = false;

    $("personalAccountingContent").hidden = false;

    $("addExpenseButton").hidden = false;

    $("addExpenseButton").disabled =
        dataStatus !== "ready";

    $("accountingPlaceholder").hidden = true;

    const isRecords = currentTab === "records";

    $("expenseList").hidden = !isRecords;

    $("expenseSearchArea").hidden = !isRecords;

    $("expenseStatistics").hidden = isRecords;

    renderSummary();

    if (isRecords) {

        renderRecords();

    } else {

        renderStatistics();

    }

}


// ==========================================
// 更新分類選單
// ==========================================

function renderCategories(selected = "") {

    const select = $("expenseCategory");

    const defaults = expenseType === "expense"

        ? expenseCategories

        : incomeCategories;

    const savedCategories = records

        .filter(record => record.type === expenseType)

        .map(record => record.category);

    const categories = [

        ...new Set([
            ...defaults,
            ...savedCategories,
            ...(selected ? [selected] : [])
        ])

    ];

    select.replaceChildren();

    categories.forEach(category => {

        const option = document.createElement("option");

        option.value = category;

        option.textContent = category;

        select.appendChild(option);

    });

    const custom = document.createElement("option");

    custom.value = "__custom__";

    custom.textContent = "＋ 自訂分類";

    select.appendChild(custom);

    select.value = selected && categories.includes(selected)

        ? selected

        : categories[0];

    updateCustomCategory();

}

function updateCustomCategory() {

    const isCustom =
        $("expenseCategory").value === "__custom__";

    $("customCategoryGroup").hidden = !isCustom;

    $("customExpenseCategory").required = isCustom;

}


// ==========================================
// 支出及收入切換
// ==========================================

function setExpenseType(type, category = "") {

    expenseType = type;

    document
        .querySelectorAll("[data-expense-type]")
        .forEach(button => {

            const active =
                button.dataset.expenseType === type;

            button.classList.toggle("active", active);

            button.setAttribute(
                "aria-pressed",
                String(active)
            );

        });

    renderCategories(category);

}


// ==========================================
// 金額及匯率換算
// ==========================================

function updateConvertedAmount() {

    const amount = Number(
        $("expenseAmount").value
    );

    const currency = $("expenseCurrency").value;

    const rate = currency === "TWD"

        ? 1

        : Number($("expenseExchangeRate").value);

    const cents = Math.round(amount * rate * 100);

    $("convertedAmount").textContent =

        Number.isSafeInteger(cents) &&
        cents >= 0

            ? formatMoney(cents)

            : "—";

}

function updateCurrency() {

    const isTwd =
        $("expenseCurrency").value === "TWD";

    $("exchangeRateGroup").hidden = isTwd;

    $("expenseExchangeRate").required = !isTwd;

    if (isTwd) {

        $("expenseExchangeRate").value = "1";

    } else if (
        $("expenseExchangeRate").value === "1"
    ) {

        $("expenseExchangeRate").value = "";

    }

    updateConvertedAmount();

}


// ==========================================
// 圖片壓縮
// ==========================================

async function compressExpenseImage(file) {

    if (
        ![
            "image/jpeg",
            "image/png",
            "image/webp"
        ].includes(file.type)
    ) {

        throw new Error(
            "請選擇 JPG、PNG 或 WebP 圖片"
        );

    }

    if (file.size > 10 * 1024 * 1024) {

        throw new Error("單張原始圖片不可超過 10MB");

    }

    const url = URL.createObjectURL(file);

    try {

        const image = new Image();

        await new Promise((resolve, reject) => {

            image.onload = resolve;

            image.onerror = () =>
                reject(new Error("圖片讀取失敗"));

            image.src = url;

        });

        if (!image.width || !image.height) {

            throw new Error("無法讀取圖片尺寸");

        }

        const canvas = document.createElement("canvas");

        const context = canvas.getContext("2d");

        let maxSide = 1600;

        while (maxSide >= 320) {

            const scale = Math.min(

                1,

                maxSide / Math.max(
                    image.width,
                    image.height
                )

            );

            canvas.width = Math.max(
                1,
                Math.round(image.width * scale)
            );

            canvas.height = Math.max(
                1,
                Math.round(image.height * scale)
            );

            context.fillStyle = "#FFFFFF";

            context.fillRect(
                0,
                0,
                canvas.width,
                canvas.height
            );

            context.drawImage(

                image,

                0,

                0,

                canvas.width,

                canvas.height

            );

            for (const quality of [
                0.85, 0.7, 0.55, 0.4
            ]) {

                const result = canvas.toDataURL(
                    "image/jpeg",
                    quality
                );

                if (validImage(result)) {

                    return result;

                }

            }

            maxSide = Math.floor(
                maxSide * 0.75
            );

        }

        throw new Error(
            "圖片壓縮失敗，請更換較小的圖片"
        );

    } finally {

        URL.revokeObjectURL(url);

    }

}


// ==========================================
// 圖片預覽
// ==========================================

function renderImagePreviews() {

    const container = $("expenseImagePreview");

    container.replaceChildren();

    draftImages.forEach((data, index) => {

        const item = makeElement(
            "div",
            "expense-image-item"
        );

        const image = document.createElement("img");

        image.src = data;

        image.alt = `附件 ${index + 1}`;

        const remove = makeElement(
            "button",
            "remove-expense-image",
            "×"
        );

        remove.type = "button";

        remove.setAttribute(
            "aria-label",
            `移除附件 ${index + 1}`
        );

        remove.disabled = busy || imageBusy;

        remove.addEventListener("click", () => {

            if (busy || imageBusy) return;

            draftImages.splice(index, 1);

            renderImagePreviews();

        });

        item.append(image, remove);

        container.appendChild(item);

    });

    $("expenseImageCount").textContent =
        `已選擇 ${draftImages.length} / ${MAX_IMAGES} 張圖片`;

    $("expenseImageInput").disabled =

        busy ||

        imageBusy ||

        draftImages.length >= MAX_IMAGES;

    $("saveExpenseButton").disabled =
        busy || imageBusy;

}


// ==========================================
// 選擇圖片
// ==========================================

async function handleImageUpload(event) {

    const files = Array.from(event.target.files);

    event.target.value = "";

    if (
        busy ||
        imageBusy ||
        !files.length
    ) {
        return;
    }

    const remaining =
        MAX_IMAGES - draftImages.length;

    if (files.length > remaining) {

        showFormMessage(
            `目前還可以上傳 ${remaining} 張圖片`,
            true
        );

        return;

    }

    const version = ++imageVersion;

    imageBusy = true;

    renderImagePreviews();

    showFormMessage("正在壓縮圖片...");

    try {

        for (const file of files) {

            const data = await compressExpenseImage(file);

            if (
                version !== imageVersion ||
                !$("expenseDialog").open ||
                formUid !== auth.currentUser?.uid
            ) {
                return;
            }

            draftImages.push(data);

            renderImagePreviews();

        }

        showFormMessage();

    } catch (error) {

        if (version === imageVersion) {

            showFormMessage(
                error.message,
                true
            );

        }

    } finally {

        if (version === imageVersion) {

            imageBusy = false;

            renderImagePreviews();

        }

    }

}


// ==========================================
// 開啟新增／編輯表單
// ==========================================

export function openPersonalExpenseEditor(record = null) {

    if (
        getMode() !== "personal" ||
        !auth.currentUser ||
        activeUid !== auth.currentUser.uid ||
        dataStatus !== "ready" ||
        busy ||
        $("expenseDialog").open
    ) {
        return;
    }

    imageVersion++;

    imageBusy = false;

    formUid = auth.currentUser.uid;

    editingId = record?.id || null;

    draftImages = record
        ? [...record.images]
        : [];

    $("expenseForm").reset();

    // 初始化帳目圖示

    currentIconGroup = "追星相關";

    setSelectedExpenseIcon(
        record?.icon || "💰"
    );

    $("expenseIconPicker").hidden = true;

    $("expenseIconButton").setAttribute(
        "aria-expanded",
        "false"
    );

    $("expenseDialogTitle").textContent =

        record

            ? "編輯帳目"

            : "新增帳目";

    setExpenseType(
        record?.type || "expense",
        record?.category || ""
    );

    $("expenseName").value =
        record?.name || "";

    $("expenseDate").value =
        record?.date || localDate();

    $("expenseCurrency").value = "TWD";

    $("expenseAmount").value =
        record
            ? record.amountTwdCents / 100
            : "";

    $("expenseExchangeRate").value = "1";

    $("expenseNote").value =
        record?.note || "";

    updateCurrency();

    updateConvertedAmount();

    renderImagePreviews();

    showFormMessage();

    $("expenseDialog").showModal();

}


// ==========================================
// 取消新增／編輯
// ==========================================

function closeExpenseEditor() {

    if (busy) return;

    $("expenseDialog").close();

}

function resetExpenseEditor() {

    imageVersion++;

    imageBusy = false;

    draftImages = [];

    editingId = null;

    formUid = null;

    $("expenseImageInput").value = "";

    renderImagePreviews();

}


// ==========================================
// 檢查並整理表單資料
// ==========================================

function getFormData() {

    const name = $("expenseName").value.trim();

    const date = $("expenseDate").value;

    const amount = Number(
        $("expenseAmount").value
    );

    const currency =
        $("expenseCurrency").value;

    const exchangeRate =

        currency === "TWD"

            ? 1

            : Number($("expenseExchangeRate").value);

    const category =

        $("expenseCategory").value === "__custom__"

            ? $("customExpenseCategory").value.trim()

            : $("expenseCategory").value;

    if (!name || name.length > 100) {

        throw new Error("請輸入有效的帳目名稱");

    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {

        throw new Error("請選擇日期");

    }

    if (
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > 1000000000
    ) {

        throw new Error("請輸入正確的金額");

    }

    if (!currencies.includes(currency)) {

        throw new Error("請選擇有效幣別");

    }

    if (
        !Number.isFinite(exchangeRate) ||
        exchangeRate <= 0 ||
        exchangeRate > 100000
    ) {

        throw new Error("請輸入正確的匯率");

    }

    if (
        !category ||
        category.length > 30 ||
        category === "__custom__"
    ) {

        throw new Error("請輸入有效的分類名稱");

    }

    const amountTwdCents =
        Math.round(amount * exchangeRate * 100);

    if (
        !Number.isSafeInteger(amountTwdCents) ||
        amountTwdCents <= 0
    ) {

        throw new Error("換算金額超出有效範圍");

    }

    const note = $("expenseNote").value.trim();

    if (note.length > 2000) {

        throw new Error("備註不可超過 2000 字元");

    }

    if (
        draftImages.length > MAX_IMAGES ||
        !draftImages.every(validImage)
    ) {

        throw new Error("圖片附件格式有誤");

    }

    return {
        icon: selectedExpenseIcon,

        type: expenseType,

        name,

        date,

        category,

        currency,

        amount,

        exchangeRate,

        amountTwdCents,

        note,

        images: [...draftImages],

        updatedAt: serverTimestamp()

    };

}


// ==========================================
// 儲存帳目
// ==========================================

async function saveExpense(event) {

    event.preventDefault();

    if (
        busy ||
        imageBusy ||
        !formUid ||
        auth.currentUser?.uid !== formUid
    ) {
        return;
    }

    const uid = formUid;

    const id = editingId;

    const controls = [
        ...$("expenseDialog").querySelectorAll(
            "button, input, select, textarea"
        )
    ];

    const previousStates = controls.map(
        control => control.disabled
    );

    busy = true;

    controls.forEach(
        control => control.disabled = true
    );

    try {

        const data = getFormData();

        showFormMessage("正在儲存帳目...");

        if (id) {

            await updateDoc(

                expenseDocument(uid, id),

                data

            );

        } else {

            await addDoc(

                expensesCollection(uid),

                {

                    ...data,

                    createdAt: serverTimestamp()

                }

            );

        }

        $("expenseDialog").close();

    } catch (error) {

        console.error(error);

        showFormMessage(

            error.code === "permission-denied"

                ? "資料庫權限不足，請檢查安全規則"

                : error.message || "帳目儲存失敗",

            true

        );

    } finally {

        busy = false;

        controls.forEach((control, index) => {

            control.disabled = previousStates[index];

        });

        renderImagePreviews();

    }

}


// ==========================================
// 帳目詳細資訊
// ==========================================

function appendDetailRow(container, label, value) {

    const row = makeElement(
        "div",
        "expense-detail-row"
    );

    row.append(

        makeElement("span", "", label),

        makeElement("span", "", value)

    );

    container.appendChild(row);

}

function openExpenseDetail(id) {

    const record = records.find(
        item => item.id === id
    );

    if (
        !record ||
        activeUid !== auth.currentUser?.uid
    ) {
        return;
    }

    detailId = id;

    const container = $("expenseDetailContent");

    container.replaceChildren();

    showDetailMessage();

    const name = makeElement(

        "h3",

        "expense-detail-title",

        record.name

    );

    const amount = makeElement(

        "div",

        "expense-detail-amount " +
        (
            record.type === "expense"
                ? "amount-expense"
                : "amount-income"
        ),

        formatSignedMoney(

            record.type === "expense"

                ? -record.amountTwdCents

                : record.amountTwdCents

        )

    );

    const detailIcon = makeElement(

        "div",

        "expense-detail-emoji",

        record.icon ||
        categoryIcons[record.category] ||
        "💰"

    );

    amount.textContent =
        "$" + (record.amountTwdCents / 100)
            .toLocaleString("zh-TW", {
                maximumFractionDigits: 2
            });

    container.append(detailIcon, name, amount);

    appendDetailRow(
        container,
        "類型",
        record.type === "expense" ? "支出" : "收入"
    );

    appendDetailRow(
        container,
        "日期",
        record.date
    );

    appendDetailRow(
        container,
        "分類",
        record.category
    );

    container.appendChild(
        makeElement("h4", "", "備註")
    );

    container.appendChild(

        makeElement(

            "p",

            "expense-detail-note",

            record.note || "無備註"

        )

    );

    if (record.images.length) {

        container.appendChild(
            makeElement("h4", "", "圖片附件")
        );

        const images = makeElement(

            "div",

            "expense-detail-images"

        );

        record.images.forEach((data, index) => {

            const image = document.createElement("img");

            image.src = data;

            image.alt = `帳目附件 ${index + 1}`;

            images.appendChild(image);

        });

        container.appendChild(images);

    }

    $("expenseDetailDialog").showModal();

}


// ==========================================
// 編輯既有帳目
// ==========================================

function editExpense() {

    const record = records.find(
        item => item.id === detailId
    );

    if (!record || busy) return;

    $("expenseDetailDialog").close();

    openPersonalExpenseEditor(record);

}


// ==========================================
// 刪除帳目
// ==========================================

async function removeExpense() {

    const uid = activeUid;

    const record = records.find(
        item => item.id === detailId
    );

    if (
        busy ||
        !record ||
        !uid ||
        auth.currentUser?.uid !== uid
    ) {
        return;
    }

    const confirmed = window.confirm(

        `確定刪除「${record.name}」嗎？\n` +
        "刪除後將無法復原。"

    );

    if (!confirmed) return;

    busy = true;

    const controls = [
        ...$("expenseDetailDialog").querySelectorAll("button")
    ];

    controls.forEach(
        control => control.disabled = true
    );

    try {

        showDetailMessage("正在刪除帳目...");

        await deleteDoc(
            expenseDocument(uid, record.id)
        );

        $("expenseDetailDialog").close();

    } catch (error) {

        console.error(error);

        showDetailMessage(
            "刪除失敗：" + error.message,
            true
        );

    } finally {

        busy = false;

        controls.forEach(
            control => control.disabled = false
        );

    }

}


// ==========================================
// 通知首頁資料已更新
// ==========================================

function notifyAccountingUpdated() {

    document.dispatchEvent(

        new CustomEvent(

            "atiny:accounting-updated"

        )

    );

}


// ==========================================
// 即時監聽個人帳目
// ==========================================

function startAccountingListener(uid) {

    if (unsubscribeExpenses) {

        unsubscribeExpenses();

        unsubscribeExpenses = null;

    }

    activeUid = uid || null;

    records = [];

    dataStatus = "loading";

    dataError = "";

    if ($("expenseDialog").open) {
        $("expenseDialog").close();
    }

    if ($("expenseDetailDialog").open) {
        $("expenseDetailDialog").close();
    }

    if (getMode() === "personal") {

        renderPersonalAccounting(currentTab);

    }

    notifyAccountingUpdated();

    if (!uid) return;

    unsubscribeExpenses = onSnapshot(

        expensesCollection(uid),

        snapshot => {

            if (
                activeUid !== uid ||
                auth.currentUser?.uid !== uid
            ) {
                return;
            }

            records = snapshot.docs

                .map(normalizeRecord)

                .filter(Boolean);

            dataStatus = "ready";

            if (getMode() === "personal") {

                renderPersonalAccounting(currentTab);

            }

            notifyAccountingUpdated();

        },

        error => {

            if (activeUid !== uid) return;

            console.error(
                "個人帳目讀取失敗：",
                error
            );

            dataStatus = "error";

            dataError =

                error.code === "permission-denied"

                    ? "無法讀取個人帳目，請檢查安全規則"

                    : "帳目讀取失敗，請重新整理網頁";

            if (getMode() === "personal") {

                renderPersonalAccounting(currentTab);

            }

            notifyAccountingUpdated();

        }

    );

}


// ==========================================
// 初始化記帳功能
// ==========================================

export function initAccounting(options = {}) {

    if (initialized) return;

    initialized = true;
    initExpenseIconPicker();

    getMode = options.getMode || getMode;

    $("expenseCustomMonth").value =
        localDate().slice(0, 7);

    $("addExpenseButton").addEventListener(
        "click",
        () => openPersonalExpenseEditor()
    );

    $("expensePeriod").addEventListener(
        "change",
        () => {

            $("expenseCustomMonth").hidden =

                $("expensePeriod").value !== "custom";

            renderPersonalAccounting(currentTab);

        }
    );

    $("expenseCustomMonth").addEventListener(
        "change",
        () => renderPersonalAccounting(currentTab)
    );

    $("expenseSearch").addEventListener(
        "input",
        renderRecords
    );

    $("expenseTypeFilter").addEventListener(
        "change",
        renderRecords
    );

    document.querySelectorAll(
        "[data-expense-type]"
    ).forEach(button => {

        button.addEventListener("click", () => {

            if (!busy) {

                setExpenseType(
                    button.dataset.expenseType
                );

            }

        });

    });

    $("expenseCategory").addEventListener(
        "change",
        updateCustomCategory
    );

    $("expenseCurrency").addEventListener(
        "change",
        () => {

            $("expenseExchangeRate").value = "";

            updateCurrency();

        }
    );

    [
        "expenseAmount",
        "expenseExchangeRate"
    ].forEach(id => {

        $(id).addEventListener(
            "input",
            updateConvertedAmount
        );

    });

    $("expenseImageInput").addEventListener(
        "change",
        handleImageUpload
    );

    $("expenseForm").addEventListener(
        "submit",
        saveExpense
    );

    $("closeExpenseDialog").addEventListener(
        "click",
        closeExpenseEditor
    );

    $("cancelExpenseButton").addEventListener(
        "click",
        closeExpenseEditor
    );

    $("expenseDialog").addEventListener(
        "cancel",
        event => {

            if (busy) {
                event.preventDefault();
            }

        }
    );

    $("expenseDialog").addEventListener(
        "close",
        resetExpenseEditor
    );

    $("closeExpenseDetail").addEventListener(
        "click",
        () => {

            if (!busy) {

                $("expenseDetailDialog").close();

            }

        }
    );

    $("expenseDetailDialog").addEventListener(
        "cancel",
        event => {

            if (busy) {
                event.preventDefault();
            }

        }
    );

    $("editExpenseButton").addEventListener(
        "click",
        editExpense
    );

    $("deleteExpenseButton").addEventListener(
        "click",
        removeExpense
    );

    onAuthStateChanged(auth, user => {

        startAccountingListener(user?.uid || null);

    });

}


// ==========================================
// 帳目自訂 Emoji 圖示
// ==========================================

const expenseIconGroups = {

    "追星相關": [
        "🐿️", "🐰", "🐕", "🐩",
        "🐈", "🐥", "🐈‍⬛", "🐻",
        "💿", "🎵", "🎤", "🎧",
        "🎫", "📸", "🔔", "💌",
        "💎", "⭐", "❤️", "🏴‍☠️",
        "🎶", "🎼", "🎬", "📷"  
    ],

    "購物消費": [
        "🛍️", "🛒", "📦", "🎁",
        "💳", "💸", "💰", "🧾",
        "👕", "👖", "👟", "👜",
        "💄", "📚", "🎮", "📱",
        "🎀", "💍", "🧢", "🧥",
        "🧴", "⌚", "💻", "🖥️"
    ],

    "交通旅遊": [
        "✈️", "🚆", "🚇", "🚌",
        "🚕", "🚗", "🏨", "🧳",
        "🗺️", "🎡", "🚢", "🏖️",
        "🚲", "🛵", "🚄", "🚉",
        "🏠", "⛺", "⛽", "🌍"
    ],

    "飲食日常": [
        "🍚", "🍜", "🍔", "🍟",
        "🍕", "🍰", "🍦", "☕",
        "🧋", "🍺", "🍓", "🍙",
        "🥐", "🍗", "🍱", "🍬",
        "🍣", "🥩", "🥤", "🍵",
        "🍫", "🍩", "🥪", "🥞",
        "🍝", "🥟", "🍿", "🧃"
    ],

    "動物": [
        "🐰", "🐶", "🐱", "🐻",
        "🐼", "🐨", "🐯", "🦁",
        "🐮", "🐷", "🐸", "🐵",
        "🐔", "🐧", "🐣", "🐥",
        "🐿️", "🦊", "🐺", "🦋",
        "🐹", "🐈", "🐈‍⬛", "🐢",
        "🐕", "🐩"
    ],

    "愛心及其他": [
        "❤️", "🩷", "🧡", "💛",
        "💚", "🩵", "💙", "💜",
        "🤎", "🖤", "🩶", "🤍",
        "🌸", "🌷", "🌙", "☀️",
        "☁️", "🌈", "🍀", "✨",
        "🔥", "🎉", "🎂", "👑",
        "💐", "🪐", "🎈", "❔"
    ]

};

const allowedExpenseIcons =
    Object.values(expenseIconGroups).flat();

let selectedExpenseIcon = "💰";

let currentIconGroup = "追星相關";


// ==========================================
// 設定目前選擇的圖示
// ==========================================

function setSelectedExpenseIcon(icon) {

    selectedExpenseIcon =
        allowedExpenseIcons.includes(icon)

            ? icon

            : "💰";

    $("selectedExpenseIcon").textContent =
        selectedExpenseIcon;

    renderExpenseIconPicker();

}


// ==========================================
// 顯示圖示分類及圖示
// ==========================================

function renderExpenseIconPicker() {

    const tabs = $("expenseIconTabs");

    const grid = $("expenseIconGrid");

    tabs.replaceChildren();

    grid.replaceChildren();

    Object.keys(expenseIconGroups)
        .forEach(group => {

            const button =
                document.createElement("button");

            button.type = "button";

            button.className =
                "expense-icon-tab";

            button.textContent = group;

            button.classList.toggle(
                "active",
                currentIconGroup === group
            );

            button.addEventListener("click", () => {

                currentIconGroup = group;

                renderExpenseIconPicker();

            });

            tabs.appendChild(button);

        });


    expenseIconGroups[currentIconGroup]
        .forEach(icon => {

            const button =
                document.createElement("button");

            button.type = "button";

            button.className =
                "expense-emoji-button";

            button.textContent = icon;

            button.setAttribute(
                "aria-label",
                `選擇圖示 ${icon}`
            );

            button.classList.toggle(
                "selected",
                icon === selectedExpenseIcon
            );

            button.setAttribute(
                "aria-pressed",
                String(icon === selectedExpenseIcon)
            );

            button.addEventListener("click", () => {

                setSelectedExpenseIcon(icon);

                $("expenseIconPicker").hidden = true;

                $("expenseIconButton").setAttribute(
                    "aria-expanded",
                    "false"
                );

            });

            grid.appendChild(button);

        });

}


// ==========================================
// 初始化圖示選擇器
// ==========================================

function initExpenseIconPicker() {

    $("expenseIconButton").addEventListener(

        "click",

        () => {

            const picker = $("expenseIconPicker");

            picker.hidden = !picker.hidden;

            $("expenseIconButton").setAttribute(
                "aria-expanded",
                String(!picker.hidden)
            );

        }

    );

    renderExpenseIconPicker();

}
