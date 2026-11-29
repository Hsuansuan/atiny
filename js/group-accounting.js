
import { auth, db } from "./firebase-config.js";

import { getFriends } from "./friends.js";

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

const groupRef = collection(db, "groupExpenses");

const categories = [
    "演唱會", "專輯", "官方周邊",
    "小卡", "應援物", "交通",
    "住宿", "餐飲", "運費",
    "手續費", "代購", "退款", "其他"
];

const iconGroups = {

    "追星相關": [
        "🐿️", "🐰", "🐶", "🐕",
        "🐱", "🐥", "🐈‍⬛", "🐻",
        "💿", "🎵", "🎤", "🎧",
        "🎫", "📸", "🧸", "💌",
        "💎", "⭐", "❤️", "🏴‍☠️",
        "🐹", "🐣", "🐯", "🦊",
        "🐺", "🎶", "🎼", "🎬", "📷"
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
        "🍫", "🍩", "🥪", "🥞"
    ],

    "動物": [
        "🐰", "🐶", "🐕", "🐱",
        "🐈‍⬛", "🐻", "🐼", "🐨",
        "🐯", "🦊", "🦁", "🐮",
        "🐷", "🐸", "🐵", "🐔",
        "🐧", "🐣", "🐥", "🐿️",
        "🐺", "🦋", "🐹", "🦄"
    ],

    "愛心及其他": [
        "❤️", "🩷", "🧡", "💛",
        "💚", "🩵", "💙", "💜",
        "🤎", "🖤", "🩶", "🤍",
        "🌸", "🌷", "🌙", "☀️",
        "☁️", "🌈", "🍀", "✨",
        "🔥", "🎉", "🎂", "👑"
    ]

};

const allowedIcons =
    Object.values(iconGroups).flat();


// ==========================================
// 狀態
// ==========================================

let groupRecords = [];

let unsubscribe = null;

let activeUid = null;

let dataStatus = "loading";

let currentTab = "records";

let period = "month";

let customMonth = "";

let keyword = "";

let getMode = () => "personal";

let initialized = false;

let draft = null;

let editingId = null;

let detailId = null;

let busy = false;

let imageBusy = false;

let imageVersion = 0;

let iconGroup = "追星相關";

let iconPickerOpen = false;


// ==========================================
// 共用工具
// ==========================================

function element(tag, className, text) {

    const node = document.createElement(tag);

    if (className) {
        node.className = className;
    }

    if (text !== undefined) {
        node.textContent = text;
    }

    return node;

}

function today() {

    const date = new Date();

    const year = date.getFullYear();

    const month = String(
        date.getMonth() + 1
    ).padStart(2, "0");

    const day = String(
        date.getDate()
    ).padStart(2, "0");

    return `${year}-${month}-${day}`;

}

function money(cents) {

    return "$" + (
        Math.abs(cents) / 100
    ).toLocaleString("zh-TW", {
        maximumFractionDigits: 2
    });

}

function signedMoney(cents) {

    if (!cents) return "$0";

    return (
        cents > 0 ? "+" : "-"
    ) + money(cents);

}

function toCents(value) {

    const text = String(value).trim();

    if (!/^\d+(\.\d{1,2})?$/.test(text)) {
        return NaN;
    }

    const [whole, decimal = ""] =
        text.split(".");

    const cents =
        Number(whole) * 100 +
        Number(decimal.padEnd(2, "0"));

    return Number.isSafeInteger(cents) &&
        cents <= 100000000000

        ? cents

        : NaN;

}

function sum(values) {

    return values.reduce(
        (total, value) => total + value,
        0
    );

}

function memberName(uid) {

    return getFriends().find(
        friend => friend.uid === uid
    )?.nickname || "未知成員";

}

function memberAvatar(uid) {

    const friend = getFriends().find(
        item => item.uid === uid
    );

    const avatar = element(
        "div",
        "group-member-avatar"
    );

    avatar.style.backgroundColor =
        (friend?.color || "#A58BC5") + "50";

    const fallback = Array.from(
        friend?.nickname || "?"
    )[0];

    if (
        friend?.avatar &&
        /^data:image\/(jpeg|png|webp);base64,/.test(
            friend.avatar
        )
    ) {

        const image = document.createElement("img");

        image.src = friend.avatar;

        image.alt = memberName(uid);

        image.onerror = () => {

            avatar.replaceChildren();

            avatar.textContent = fallback;

        };

        avatar.appendChild(image);

    } else {

        avatar.textContent = fallback;

    }

    return avatar;

}

function formMessage(message = "", error = false) {

    const target = $("groupFormMessage");

    target.textContent = message;

    target.className =
        "auth-message" + (error ? " error" : "");

}


// ==========================================
// 精確分配整數分
// 依份數分配，再分配剩餘尾數
// ==========================================

function allocateWeighted(total, ids, weights) {

    const totalWeight = sum(
        ids.map(uid => weights[uid])
    );

    if (
        !Number.isSafeInteger(total) ||
        total < 0 ||
        !totalWeight ||
        !ids.every(uid =>
            Number.isInteger(weights[uid]) &&
            weights[uid] > 0 &&
            weights[uid] <= 1000
        )
    ) {

        throw new Error("請輸入有效的分帳份數");

    }

    const denominator = BigInt(totalWeight);

    const portions = ids.map(uid => {

        const product =
            BigInt(total) *
            BigInt(weights[uid]);

        return {

            uid,

            cents: Number(
                product / denominator
            ),

            remainder:
                product % denominator

        };

    });

    let remaining =
        total - sum(portions.map(p => p.cents));

    portions.sort((a, b) => {

        if (a.remainder === b.remainder) {

            return a.uid.localeCompare(b.uid);

        }

        return a.remainder > b.remainder
            ? -1
            : 1;

    });

    for (let i = 0; i < remaining; i++) {

        portions[i].cents++;

    }

    return Object.fromEntries(

        portions.map(p => [
            p.uid,
            p.cents
        ])

    );

}


// ==========================================
// 計算分帳結果
// ==========================================

function calculateShares() {

    const total = toCents(draft.amount);

    if (!Number.isSafeInteger(total) || total <= 0) {

        throw new Error("請輸入正確的總金額");

    }

    const ids = [...draft.participants];

    if (!ids.length) {

        throw new Error("至少選擇一位分帳成員");

    }

    if (draft.method === "equal") {

        const weights = Object.fromEntries(
            ids.map(uid => [uid, 1])
        );

        return allocateWeighted(
            total,
            ids,
            weights
        );

    }

    if (draft.method === "weight") {

        const weights = Object.fromEntries(
            ids.map(uid => [
                uid,
                Number(draft.weights[uid] || 1)
            ])
        );

        return allocateWeighted(
            total,
            ids,
            weights
        );

    }

    const fixed = Object.fromEntries(

        ids.map(uid => [

            uid,

            toCents(
                draft.fixed[uid] ?? "0"
            )

        ])

    );

    if (
        !Object.values(fixed).every(
            value => Number.isSafeInteger(value) &&
                value >= 0
        )
    ) {

        throw new Error("請輸入有效的指定金額");

    }

    const fixedTotal = sum(
        Object.values(fixed)
    );

    if (draft.method === "fixed") {

        if (fixedTotal !== total) {

            throw new Error(

                "指定金額合計必須等於總金額，目前為 " +

                money(fixedTotal)

            );

        }

        return fixed;

    }

    // 混合分帳：
    // 先扣除固定金額，再依份數分配剩餘金額

    if (fixedTotal > total) {

        throw new Error("固定金額合計超過總金額");

    }

    const weights = Object.fromEntries(

        ids.map(uid => [

            uid,

            Number(draft.weights[uid] || 1)

        ])

    );

    const remainderShares = allocateWeighted(

        total - fixedTotal,

        ids,

        weights

    );

    return Object.fromEntries(

        ids.map(uid => [

            uid,

            fixed[uid] + remainderShares[uid]

        ])

    );

}


// ==========================================
// 檢查付款金額
// ==========================================

function calculatePayers() {

    const total = toCents(draft.amount);

    if (!draft.payers.length) {

        throw new Error("至少選擇一位付款或收款人");

    }

    // 只有一個付款人時，自動帶入全部金額

    if (draft.payers.length === 1) {

        return {

            [draft.payers[0]]: total

        };

    }

    const result = Object.fromEntries(

        draft.payers.map(uid => [

            uid,

            toCents(
                draft.paid[uid] ?? "0"
            )

        ])

    );

    if (
        !Object.values(result).every(value =>
            Number.isSafeInteger(value) &&
            value > 0
        )
    ) {

        throw new Error("請輸入每位付款人的實際金額");

    }

    const paidTotal = sum(
        Object.values(result)
    );

    if (paidTotal !== total) {

        throw new Error(

            "付款金額合計必須等於總金額，目前為 " +

            money(paidTotal)

        );

    }

    return result;

}


// ==========================================
// 驗證資料庫中的帳目
// ==========================================

function normalizeRecord(snapshot) {

    const data = snapshot.data();

    const total = data.amountTwdCents;

    if (
        !["expense", "income"].includes(data.type) ||
        !Number.isSafeInteger(total) ||
        total <= 0 ||
        !data.payers ||
        !data.shares ||
        typeof data.payers !== "object" ||
        typeof data.shares !== "object" ||
        Array.isArray(data.payers) ||
        Array.isArray(data.shares)
    ) {

        return null;

    }

    for (const map of [data.payers, data.shares]) {

        const values = Object.values(map);

        if (
            !values.length ||
            !values.every(value =>
                Number.isSafeInteger(value) &&
                value >= 0
            ) ||
            sum(values) !== total
        ) {

            return null;

        }

    }

    return {

        ...data,

        id: snapshot.id,

        images: Array.isArray(data.images)

            ? data.images.filter(validImage).slice(0, 3)

            : []

    };

}


// ==========================================
// 日期篩選及收支統計
// ==========================================

function filteredRecords() {

    const now = new Date();

    const month = today().slice(0, 7);

    const lastDate = new Date(

        now.getFullYear(),

        now.getMonth() - 1,

        1

    );

    const lastMonth =
        lastDate.getFullYear() + "-" +
        String(lastDate.getMonth() + 1)
            .padStart(2, "0");

    return groupRecords.filter(record => {

        if (period === "month") {

            return record.date.startsWith(month + "-");

        }

        if (period === "lastMonth") {

            return record.date.startsWith(
                lastMonth + "-"
            );

        }

        if (period === "year") {

            return record.date.startsWith(
                now.getFullYear() + "-"
            );

        }

        if (period === "custom") {

            return record.date.startsWith(
                customMonth + "-"
            );

        }

        return true;

    });

}

function totalsFor(list) {

    let income = 0;
    let expense = 0;

    list.forEach(record => {

        if (record.type === "expense") {

            expense += record.amountTwdCents;

        } else {

            income += record.amountTwdCents;

        }

    });

    return {

        income,

        expense,

        net: income - expense

    };

}


// ==========================================
// 計算團體成員結餘
// ==========================================

export function getGroupBalances() {

    const balances = new Map();

    getFriends().forEach(friend => {

        balances.set(friend.uid, 0);

    });

    groupRecords.forEach(record => {

        // 支出：實際付款 - 應分攤金額
        // 收入：應分配收入 - 實際收到收入

        const direction = record.type === "expense"
            ? 1
            : -1;

        Object.entries(record.payers)
            .forEach(([uid, cents]) => {

                balances.set(

                    uid,

                    (balances.get(uid) || 0) +
                    cents * direction

                );

            });

        Object.entries(record.shares)
            .forEach(([uid, cents]) => {

                balances.set(

                    uid,

                    (balances.get(uid) || 0) -
                    cents * direction

                );

            });

    });

    return Object.fromEntries(balances);

}


// ==========================================
// 首頁資料連動
// ==========================================

export function getGroupAccountingSummary() {

    if (
        dataStatus !== "ready" ||
        activeUid !== auth.currentUser?.uid
    ) {

        return null;

    }

    const monthly = groupRecords.filter(

        record => record.date.startsWith(
            today().slice(0, 7) + "-"
        )

    );

    const totals = totalsFor(monthly);

    const balances = getGroupBalances();

    return {

        ...totals,

        unsettled: sum(

            Object.values(balances)

                .filter(value => value > 0)

        ),

        myBalance: balances[activeUid] || 0

    };

}


// ==========================================
// 團體記帳頁面
// ==========================================

export function renderGroupAccounting(
    tab = "records"
) {

    if (getMode() !== "group") return;

    currentTab = tab;

    $("personalAccountingSummary").hidden = true;

    $("personalAccountingContent").hidden = true;

    $("addExpenseButton").hidden = true;

    const root = $("accountingPlaceholder");

    root.hidden = false;

    root.replaceChildren();

    const toolbar = element(
        "div",
        "group-toolbar"
    );

    const filter = element(
        "select"
    );

    const options = {

        month: "本月",

        lastMonth: "上個月",

        year: "今年",

        all: "全部紀錄",

        custom: "指定月份"

    };

    Object.entries(options)
        .forEach(([value, label]) => {

            const option = element(
                "option", "", label
            );

            option.value = value;

            filter.appendChild(option);

        });

    filter.value = period;

    filter.setAttribute(
        "aria-label",
        "團體帳目日期範圍"
    );

    filter.addEventListener("change", () => {

        period = filter.value;

        renderGroupAccounting(currentTab);

    });

    const monthInput = element("input");

    monthInput.type = "month";

    monthInput.value = customMonth;

    monthInput.hidden = period !== "custom";

    monthInput.addEventListener("change", () => {

        customMonth = monthInput.value;

        renderGroupAccounting(currentTab);

    });

    const add = element(

        "button",

        "primary-button accounting-add",

        "＋ 新增帳目"

    );

    add.type = "button";

    add.disabled = dataStatus !== "ready" ||
        !getFriends().length;

    add.addEventListener("click", () => {

        openGroupExpenseEditor();

    });

    toolbar.append(filter, monthInput, add);

    root.appendChild(toolbar);

    const summary = element(
        "div",
        "accounting-summary"
    );

    const grid = element(
        "div",
        "accounting-summary-grid"
    );

    const totals = totalsFor(
        filteredRecords()
    );

    [

        ["總收入", totals.income, "amount-income"],

        ["總支出", totals.expense, "amount-expense"],

        [
            "收支差額",
            totals.net,
            totals.net < 0
                ? "amount-expense"
                : totals.net > 0
                    ? "amount-income"
                    : ""
        ]

    ].forEach(([label, cents, className]) => {

        const item = element(
            "div",
            "accounting-summary-item"
        );

        const text = dataStatus === "ready"

            ? (cents < 0 ? "-" : "") + money(cents)

            : "—";

        item.append(

            element("p", "", label),

            element("strong", className, text)

        );

        grid.appendChild(item);

    });

    summary.appendChild(grid);

    root.appendChild(summary);

    if (dataStatus !== "ready") {

        root.appendChild(

            element(

                "p",

                "auth-message",

                dataStatus === "error"

                    ? "團體帳目讀取失敗，請確認 Firebase 安全規則。"

                    : "正在讀取團體帳目..."

            )

        );

        return;

    }

    if (tab === "balance") {

        renderBalances(root);

    } else if (tab === "statistics") {

        renderStatistics(root);

    } else {

        renderGroupRecords(root);

    }

}


// ==========================================
// 帳目清單
// ==========================================

function renderGroupRecords(root) {

    const searchArea = element(
        "div",
        "accounting-filter"
    );

    const search = element("input");

    search.type = "search";

    search.placeholder = "搜尋帳目、分類或備註";

    search.value = keyword;

    searchArea.appendChild(search);

    root.appendChild(searchArea);

    const list = element(
        "div",
        "group-list"
    );

    root.appendChild(list);

    function updateList() {

        list.replaceChildren();

        const key = keyword.trim().toLowerCase();

        const records = filteredRecords()

            .filter(record => [

                record.name,

                record.category,

                record.note,

                ...Object.keys(record.payers)
                    .map(memberName)

            ].join(" ").toLowerCase().includes(key))

            .sort((a, b) =>

                b.date.localeCompare(a.date) ||

                (b.createdAt?.seconds || 0) -
                (a.createdAt?.seconds || 0)

            );

        if (!records.length) {

            list.appendChild(

                element(
                    "p",
                    "auth-message",
                    "目前沒有符合條件的團體帳目"
                )

            );

            return;

        }

        let lastDate = "";

        records.forEach(record => {

            if (lastDate !== record.date) {

                list.appendChild(

                    element(
                        "h4",
                        "expense-day-heading",
                        record.date
                    )

                );

                lastDate = record.date;

            }

            const button = element(

                "button",

                "expense-item"

            );

            button.type = "button";

            const icon = element(

                "div",

                "expense-item-icon",

                record.icon || "💰"

            );

            const info = element(
                "div",
                "expense-item-info"
            );

            const names = Object.keys(
                record.payers
            ).map(memberName).join("、");

            info.append(

                element(
                    "div",
                    "expense-item-name",
                    record.name
                ),

                element(
                    "div",
                    "expense-item-meta",
                    names +
                    (
                        record.type === "income"
                            ? " 收款"
                            : " 付款"
                    ) +
                    ` · ${Object.keys(record.shares).length} 人分配`
                )

            );

            if (record.note) {

                info.appendChild(

                    element(
                        "div",
                        "expense-item-note",
                        record.note
                    )

                );

            }

            if (record.images.length) {

                info.appendChild(

                    element(

                        "div",

                        "expense-item-meta",

                        `▧ ${record.images.length} 張圖片`

                    )

                );

            }

            const amount = element(

                "strong",

                "expense-item-money " +

                (
                    record.type === "expense"
                        ? "amount-expense"
                        : "amount-income"
                ),

                money(record.amountTwdCents)

            );

            button.append(icon, info, amount);

            button.addEventListener(
                "click",
                () => openGroupDetail(record.id)
            );

            list.appendChild(button);

        });

    }

    search.addEventListener("input", () => {

        keyword = search.value;

        updateList();

    });

    updateList();

}


// ==========================================
// 成員結餘
// ==========================================

function renderBalances(root) {

    const card = element(
        "div",
        "group-balance-card"
    );

    card.append(

        element("h3", "", "成員結餘"),

        element(

            "p",

            "group-payment-message",

            "結餘包含所有歷史帳目，不受月份篩選影響。"

        )

    );

    const balances = getGroupBalances();

    Object.entries(balances)
        .forEach(([uid, cents]) => {

            const row = element(
                "div",
                "group-balance-row"
            );

            const name = element(

                "span",

                "group-member-name",

                memberName(uid)

            );

            const amount = element(

                "strong",

                cents > 0

                    ? "amount-income"

                    : cents < 0

                        ? "amount-expense"

                        : "",

                signedMoney(cents)

            );

            row.append(
                memberAvatar(uid),
                name,
                amount
            );

            card.appendChild(row);

        });

    root.appendChild(card);

    const settlement = element(
        "div",
        "group-balance-card"
    );

    settlement.append(

        element(
            "h3",
            "",
            "建議轉帳方式"
        ),

        element(

            "p",

            "group-payment-message",

            "最少轉帳次數及還款確認功能將於 STEP 18 加入。"

        )

    );

    root.appendChild(settlement);

}


// ==========================================
// 分類統計
// ==========================================

function renderStatistics(root) {

    const card = element(
        "div",
        "group-balance-card"
    );

    card.appendChild(

        element("h3", "", "團體消費分類")

    );

    const list = filteredRecords().filter(

        record => record.type === "expense"

    );

    const categories = new Map();

    list.forEach(record => {

        categories.set(

            record.category,

            (categories.get(record.category) || 0) +
            record.amountTwdCents

        );

    });

    const total = totalsFor(list).expense;

    if (!total) {

        card.appendChild(

            element(
                "p",
                "auth-message",
                "目前沒有支出資料"
            )

        );

    }

    [...categories.entries()]

        .sort((a, b) => b[1] - a[1])

        .forEach(([category, cents]) => {

            const percent = cents / total * 100;

            const row = element("div", "stat-row");

            const label = element(
                "div",
                "stat-label"
            );

            label.append(

                element("span", "", category),

                element("strong", "", money(cents))

            );

            const track = element(
                "div",
                "stat-track"
            );

            const bar = element(
                "div",
                "stat-bar"
            );

            bar.style.width = percent + "%";

            track.appendChild(bar);

            row.append(

                label,

                track,

                element(
                    "p",
                    "stat-percent",
                    percent.toFixed(1) + "%"
                )

            );

            card.appendChild(row);

        });

    root.appendChild(card);

}


// ==========================================
// 建立新增／編輯表單
// ==========================================

function createDialogs() {

    const dialog = element(
        "dialog",
        "profile-dialog group-dialog"
    );

    dialog.id = "groupExpenseDialog";

    dialog.innerHTML = `
        <div class="dialog-heading">

            <h2 id="groupDialogTitle">新增團體帳目</h2>

            <button type="button"
                    id="groupCloseButton"
                    class="dialog-close"
                    aria-label="關閉">×</button>

        </div>

        <form id="groupExpenseForm"
              class="group-form">

            <div class="group-field">
                <label for="groupType">收支類型</label>
                <select id="groupType">
                    <option value="expense">支出</option>
                    <option value="income">收入</option>
                </select>
            </div>

            <div class="group-field">

                <label>帳目圖示</label>

                <button type="button"
                        id="groupIconButton"
                        class="expense-icon-selector">
                </button>

                <div id="groupIconPicker" hidden>
                    <div id="groupIconTabs"
                         class="expense-icon-tabs">
                    </div>

                    <div id="groupIconGrid"
                         class="group-emoji-grid">
                    </div>
                </div>

            </div>

            <div class="group-field">
                <label for="groupName">帳目名稱</label>
                <input id="groupName"
                       maxlength="100"
                       required>
            </div>

            <div class="group-field">
                <label for="groupAmount">總金額</label>
                <input id="groupAmount"
                       type="number"
                       min="0.01"
                       max="1000000000"
                       step="0.01"
                       placeholder="0"
                       required>
            </div>

            <div class="group-field">
                <label for="groupDate">日期</label>
                <input id="groupDate"
                       type="date"
                       required>
            </div>

            <div class="group-field">
                <label for="groupCategory">分類</label>
                <select id="groupCategory"></select>

                <input id="groupCustomCategory"
                       maxlength="30"
                       placeholder="輸入自訂分類"
                       hidden>
            </div>

            <section class="group-form-section">

                <h3 id="groupPayerTitle">誰付款？</h3>

                <small>可以選擇多人並指定實際金額。</small>

                <div id="groupPayerList"></div>

                <p id="groupPayerMessage"
                   class="group-payment-message">
                </p>

            </section>

            <section class="group-form-section">

                <h3 id="groupParticipantTitle">
                    哪些人要分帳？
                </h3>

                <button type="button"
                        id="groupSelectAll"
                        class="secondary-button">
                    全選／取消全選
                </button>

                <div id="groupParticipantList"></div>

            </section>

            <section class="group-form-section">

                <h3>分帳方式</h3>

                <select id="groupSplitMethod">
                    <option value="equal">平均分帳</option>
                    <option value="weight">依份數分帳</option>
                    <option value="fixed">指定金額</option>
                    <option value="mixed">固定金額＋份數分攤</option>
                </select>

                <div id="groupSplitFields"></div>

                <div id="groupSplitResult"
                     class="group-result">
                </div>

            </section>

            <div class="group-field">

                <label>圖片附件（選填）</label>

                <label for="groupImageInput"
                       class="expense-upload-area">

                    <span class="upload-plus">＋</span>

                    <strong>上傳圖片</strong>

                    <small>最多三張圖片</small>

                </label>

                <input type="file"
                       id="groupImageInput"
                       accept="image/jpeg,image/png,image/webp"
                       multiple
                       hidden>

                <div id="groupImagePreview"
                     class="expense-image-grid">
                </div>

            </div>

            <div class="group-field">

                <label for="groupNote">備註（選填）</label>

                <textarea id="groupNote"
                          maxlength="2000"
                          rows="4"
                          placeholder="輸入備註…"></textarea>

            </div>

            <p id="groupFormMessage"
               class="auth-message"
               role="status">
            </p>

            <div class="dialog-actions">

                <button type="button"
                        id="groupCancelButton"
                        class="secondary-button">
                    取消
                </button>

                <button type="submit"
                        id="groupSaveButton"
                        class="primary-button">
                    儲存帳目
                </button>

            </div>

        </form>
    `;

    document.body.appendChild(dialog);

    const detail = element(

        "dialog",

        "profile-dialog group-dialog"

    );

    detail.id = "groupDetailDialog";

    detail.innerHTML = `
        <div class="dialog-heading">

            <h2>帳目詳細資訊</h2>

            <button id="groupCloseDetail"
                    type="button"
                    class="dialog-close"
                    aria-label="關閉">×</button>

        </div>

        <div id="groupDetailContent"></div>

        <p id="groupDetailMessage"
           class="auth-message"></p>

        <div class="dialog-actions">

            <button id="groupDeleteButton"
                    type="button"
                    class="secondary-button delete-expense">
                刪除帳目
            </button>

            <button id="groupEditButton"
                    type="button"
                    class="primary-button">
                編輯帳目
            </button>

        </div>
    `;

    document.body.appendChild(detail);

}


// ==========================================
// 開啟團體帳目編輯
// ==========================================

export function openGroupExpenseEditor(record = null) {

    if (
        getMode() !== "group" ||
        dataStatus !== "ready" ||
        busy ||
        !activeUid ||
        activeUid !== auth.currentUser?.uid ||
        !getFriends().length ||
        $("groupExpenseDialog").open
    ) {

        return;

    }

    editingId = record?.id || null;

    imageBusy = false;

    imageVersion++;

    iconGroup = "追星相關";

    iconPickerOpen = false;

    const friends = getFriends();

    draft = {

        uid: activeUid,

        amount: record
            ? String(record.amountTwdCents / 100)
            : "",

        icon: allowedIcons.includes(record?.icon)

            ? record.icon

            : "💰",

        method: record?.splitMethod || "equal",

        payers: record

            ? Object.keys(record.payers)

            : [activeUid],

        participants: record

            ? Object.keys(record.shares)

            : friends.map(friend => friend.uid),

        paid: record

            ? Object.fromEntries(

                Object.entries(record.payers)
                    .map(([uid, cents]) => [
                        uid,
                        String(cents / 100)
                    ])

            )

            : {},

        fixed: record?.splitSettings?.fixed

            ? { ...record.splitSettings.fixed }

            : record?.splitMethod === "fixed"

                ? Object.fromEntries(

                    Object.entries(record.shares)
                        .map(([uid, cents]) => [
                            uid,
                            String(cents / 100)
                        ])

                )

                : {},

        weights: {
            ...(record?.splitSettings?.weights || {})
        },

        images: [...(record?.images || [])]

    };

    $("groupExpenseForm").reset();

    $("groupDialogTitle").textContent =

        record ? "編輯團體帳目" : "新增團體帳目";

    $("groupType").value =
        record?.type || "expense";

    $("groupName").value =
        record?.name || "";

    $("groupAmount").value = draft.amount;

    $("groupDate").value =
        record?.date || today();

    $("groupNote").value =
        record?.note || "";

    $("groupSplitMethod").value =
        draft.method;

    renderCategoryOptions(
        record?.category || ""
    );

    updateTypeLabels();

    renderIconPicker();

    renderMembers();

    renderSplitFields();

    renderImages();

    updatePreview();

    formMessage();

    $("groupExpenseDialog").showModal();

}


// ==========================================
// 分類選項
// ==========================================

function renderCategoryOptions(selected = "") {

    const select = $("groupCategory");

    select.replaceChildren();

    const values = [...new Set([

        ...categories,

        ...groupRecords.map(record => record.category),

        ...(selected ? [selected] : [])

    ])].filter(value => value !== "__custom__");

    values.forEach(value => {

        const option = element("option", "", value);

        option.value = value;

        select.appendChild(option);

    });

    const custom = element(
        "option",
        "",
        "＋ 自訂分類"
    );

    custom.value = "__custom__";

    select.appendChild(custom);

    select.value = selected || values[0];

    updateCustomCategory();

}

function updateCustomCategory() {

    const custom =
        $("groupCategory").value === "__custom__";

    $("groupCustomCategory").hidden = !custom;

    $("groupCustomCategory").required = custom;

}

function updateTypeLabels() {

    const income =
        $("groupType").value === "income";

    $("groupPayerTitle").textContent =
        income ? "誰收到款項？" : "誰付款？";

    $("groupParticipantTitle").textContent =
        income ? "哪些人要分配收入？" : "哪些人要分帳？";

}


// ==========================================
// Emoji 選擇器
// ==========================================

function renderIconPicker() {

    $("groupIconButton").textContent =
        draft.icon + "　選擇圖示　⌄";

    $("groupIconButton").setAttribute(

        "aria-expanded",

        String(iconPickerOpen)

    );

    $("groupIconPicker").hidden = !iconPickerOpen;

    const tabs = $("groupIconTabs");

    const grid = $("groupIconGrid");

    tabs.replaceChildren();

    grid.replaceChildren();

    Object.keys(iconGroups).forEach(group => {

        const button = element(

            "button",

            "expense-icon-tab" +

            (group === iconGroup ? " active" : ""),

            group

        );

        button.type = "button";

        button.onclick = () => {

            iconGroup = group;

            renderIconPicker();

        };

        tabs.appendChild(button);

    });

    iconGroups[iconGroup].forEach(icon => {

        const button = element(

            "button",

            "expense-emoji-button" +

            (draft.icon === icon ? " selected" : ""),

            icon

        );

        button.type = "button";

        button.onclick = () => {

            draft.icon = icon;

            iconPickerOpen = false;

            renderIconPicker();

        };

        grid.appendChild(button);

    });

}


// ==========================================
// 顯示付款人與分帳成員
// ==========================================

function availableIds() {

    return [...new Set([

        ...getFriends().map(friend => friend.uid),

        ...draft.payers,

        ...draft.participants

    ])];

}

function renderMembers() {

    const payerList = $("groupPayerList");

    const participantList =
        $("groupParticipantList");

    payerList.replaceChildren();

    participantList.replaceChildren();

    availableIds().forEach(uid => {

        // 付款人

        const payerRow = element(
            "div",
            "group-member-row"
        );

        const payerCheck = element("input");

        payerCheck.type = "checkbox";

        payerCheck.checked =
            draft.payers.includes(uid);

        payerCheck.setAttribute(
            "aria-label",
            memberName(uid) + " 付款或收款"
        );

        payerCheck.onchange = () => {

            draft.payers = payerCheck.checked

                ? [...draft.payers, uid]

                : draft.payers.filter(id => id !== uid);

            renderMembers();

            updatePreview();

        };

        payerRow.append(

            payerCheck,

            memberAvatar(uid),

            element(
                "span",
                "group-member-name",
                memberName(uid)
            )

        );

        if (
            draft.payers.includes(uid) &&
            draft.payers.length > 1
        ) {

            const paid = element(
                "input",
                "group-small-input"
            );

            paid.type = "number";

            paid.min = "0.01";

            paid.step = "0.01";

            paid.placeholder = "金額";

            paid.setAttribute(
                "aria-label",
                memberName(uid) + " 實際金額"
            );

            paid.value = draft.paid[uid] || "";

            paid.oninput = () => {

                draft.paid[uid] = paid.value;

                updatePreview();

            };

            payerRow.appendChild(paid);

        }

        payerList.appendChild(payerRow);


        // 分帳對象

        const participantRow = element(
            "label",
            "group-member-row"
        );

        const check = element("input");

        check.type = "checkbox";

        check.checked =
            draft.participants.includes(uid);

        check.onchange = () => {

            draft.participants = check.checked

                ? [...draft.participants, uid]

                : draft.participants.filter(
                    id => id !== uid
                );

            renderSplitFields();

            updatePreview();

        };

        participantRow.append(

            check,

            memberAvatar(uid),

            element(

                "span",

                "group-member-name",

                memberName(uid)

            )

        );

        participantList.appendChild(participantRow);

    });

}


// ==========================================
// 分帳設定輸入欄位
// ==========================================

function renderSplitFields() {

    const root = $("groupSplitFields");

    root.replaceChildren();

    if (draft.method === "equal") return;

    if (draft.method === "mixed") {

        root.appendChild(

            element(

                "p",

                "group-payment-message",

                "先輸入各自固定金額，剩餘金額再依右側份數分配。"

            )

        );

    }

    draft.participants.forEach(uid => {

        const row = element(

            "div",

            "group-split-row" +

            (
                draft.method === "mixed"
                    ? " mixed"
                    : ""
            )

        );

        row.appendChild(

            element("span", "", memberName(uid))

        );

        if (

            draft.method === "fixed" ||

            draft.method === "mixed"

        ) {

            const input = element("input");

            input.type = "number";

            input.min = "0";

            input.step = "0.01";

            input.placeholder = "金額";

            input.setAttribute(
                "aria-label",
                memberName(uid) + " 指定金額"
            );

            input.value = draft.fixed[uid] ?? "0";

            input.oninput = () => {

                draft.fixed[uid] = input.value;

                updatePreview();

            };

            row.appendChild(input);

        }

        if (

            draft.method === "weight" ||

            draft.method === "mixed"

        ) {

            const input = element("input");

            input.type = "number";

            input.min = "1";

            input.max = "1000";

            input.step = "1";

            input.setAttribute(
                "aria-label",
                memberName(uid) + " 分帳份數"
            );

            input.value = draft.weights[uid] || "1";

            input.oninput = () => {

                draft.weights[uid] = input.value;

                updatePreview();

            };

            row.appendChild(input);

        }

        root.appendChild(row);

    });

}


// ==========================================
// 即時分帳預覽
// ==========================================

function updatePreview() {

    if (!draft) return;

    const payerMessage = $("groupPayerMessage");

    try {

        const total = toCents(draft.amount);

        if (!Number.isSafeInteger(total) || total <= 0) {

            throw new Error("請先輸入總金額");

        }

        const payers = calculatePayers();

        payerMessage.textContent =
            "已分配金額：" + money(
                sum(Object.values(payers))
            );

        payerMessage.className =
            "group-payment-message";

    } catch (error) {

        payerMessage.textContent = error.message;

        payerMessage.className =
            "group-payment-message error";

    }

    const root = $("groupSplitResult");

    root.replaceChildren();

    try {

        const shares = calculateShares();

        Object.entries(shares)
            .forEach(([uid, cents]) => {

                const row = element(

                    "div",

                    "group-result-row"

                );

                row.append(

                    element("span", "", memberName(uid)),

                    element("strong", "", money(cents))

                );

                root.appendChild(row);

            });

    } catch (error) {

        root.appendChild(

            element(

                "p",

                "group-payment-message error",

                error.message

            )

        );

    }

}


// ==========================================
// 圖片附件
// ==========================================

function validImage(data) {

    return typeof data === "string" &&
        /^data:image\/jpeg;base64,/.test(data) &&
        data.length <= 220000;

}

async function compressImage(file) {

    if (
        ![
            "image/jpeg",
            "image/png",
            "image/webp"
        ].includes(file.type)
    ) {

        throw new Error("請使用 JPG、PNG 或 WebP 圖片");

    }

    if (file.size > 10 * 1024 * 1024) {

        throw new Error("單張圖片不可超過 10MB");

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

        const canvas = document.createElement(
            "canvas"
        );

        const ctx = canvas.getContext("2d");

        let maxSide = 1600;

        while (maxSide >= 320) {

            const ratio = Math.min(

                1,

                maxSide / Math.max(

                    image.width,

                    image.height

                )

            );

            canvas.width = Math.max(
                1,
                Math.round(image.width * ratio)
            );

            canvas.height = Math.max(
                1,
                Math.round(image.height * ratio)
            );

            ctx.fillStyle = "#FFFFFF";

            ctx.fillRect(
                0, 0,
                canvas.width,
                canvas.height
            );

            ctx.drawImage(
                image,
                0, 0,
                canvas.width,
                canvas.height
            );

            for (const quality of [
                0.85, 0.7, 0.55, 0.4
            ]) {

                const data = canvas.toDataURL(

                    "image/jpeg",

                    quality

                );

                if (validImage(data)) return data;

            }

            maxSide = Math.floor(maxSide * 0.75);

        }

        throw new Error("圖片壓縮失敗");

    } finally {

        URL.revokeObjectURL(url);

    }

}

function renderImages() {

    const root = $("groupImagePreview");

    root.replaceChildren();

    if (!draft) return;

    draft.images.forEach((data, index) => {

        const item = element(
            "div",
            "expense-image-item"
        );

        const image = element("img");

        image.src = data;

        image.alt = `附件 ${index + 1}`;

        const remove = element(

            "button",

            "remove-expense-image",

            "×"

        );

        remove.type = "button";

        remove.disabled = busy || imageBusy;

        remove.onclick = () => {

            if (!draft || busy || imageBusy) return;

            draft.images.splice(index, 1);

            renderImages();

        };

        item.append(image, remove);

        root.appendChild(item);

    });

    $("groupImageInput").disabled =

        busy ||
        imageBusy ||
        draft.images.length >= 3;

    $("groupSaveButton").disabled =

        busy || imageBusy;

}

async function uploadImages(event) {

    const files = Array.from(event.target.files);

    event.target.value = "";

    if (!draft || imageBusy || busy) return;

    if (files.length + draft.images.length > 3) {

        formMessage("每筆帳目最多三張圖片", true);

        return;

    }

    imageBusy = true;

    const version = ++imageVersion;

    renderImages();

    formMessage("正在壓縮圖片...");

    try {

        for (const file of files) {

            const data = await compressImage(file);

            if (
                !draft ||
                version !== imageVersion
            ) {

                return;

            }

            draft.images.push(data);

        }

        formMessage();

    } catch (error) {

        if (version === imageVersion) {

            formMessage(error.message, true);

        }

    } finally {

        if (version === imageVersion) {

            imageBusy = false;

            renderImages();

        }

    }

}


// ==========================================
// 儲存團體帳目
// ==========================================

async function saveGroupExpense(event) {

    event.preventDefault();

    if (
        busy ||
        imageBusy ||
        !draft ||
        auth.currentUser?.uid !== draft.uid
    ) {

        return;

    }

    const controls = [

        ...$("groupExpenseForm").querySelectorAll(
            "input, button, select, textarea"
        ),

        $("groupCloseButton")

    ];

    const previousStates = controls.map(
        control => control.disabled
    );

    busy = true;

    controls.forEach(control => {

        control.disabled = true;

    });

    try {

        const total = toCents(draft.amount);

        const name = $("groupName").value.trim();

        const date = $("groupDate").value;

        const category =

            $("groupCategory").value === "__custom__"

                ? $("groupCustomCategory").value.trim()

                : $("groupCategory").value;

        if (!name || name.length > 100) {

            throw new Error("請輸入帳目名稱");

        }

        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {

            throw new Error("請選擇正確的日期");

        }

        if (!category || category.length > 30) {

            throw new Error("請輸入有效的分類");

        }

        if (
            !Number.isSafeInteger(total) ||
            total <= 0
        ) {

            throw new Error("請輸入正確的金額");

        }

        const payers = calculatePayers();

        const shares = calculateShares();

        const data = {

            type: $("groupType").value,

            name,

            date,

            category,

            icon: draft.icon,

            amountTwdCents: total,

            payers,

            shares,

            splitMethod: draft.method,

            splitSettings: {

                fixed: Object.fromEntries(

                    draft.participants.map(uid => [

                        uid,

                        String(draft.fixed[uid] ?? "0")

                    ])

                ),

                weights: Object.fromEntries(

                    draft.participants.map(uid => [

                        uid,

                        String(draft.weights[uid] ?? "1")

                    ])

                )

            },

            note: $("groupNote").value.trim(),

            images: [...draft.images],

            updatedAt: serverTimestamp()

        };

        formMessage("正在儲存團體帳目...");

        if (editingId) {

            await updateDoc(

                doc(groupRef, editingId),

                data

            );

        } else {

            await addDoc(

                groupRef,

                {

                    ...data,

                    createdBy: draft.uid,

                    createdAt: serverTimestamp()

                }

            );

        }

        $("groupExpenseDialog").close();

    } catch (error) {

        console.error(error);

        formMessage(

            error.code === "permission-denied"

                ? "資料庫權限不足，請確認安全規則。"

                : error.message,

            true

        );

    } finally {

        busy = false;

        controls.forEach((control, index) => {

            control.disabled = previousStates[index];

        });

        renderImages();

    }

}


// ==========================================
// 帳目詳細資訊
// ==========================================

function openGroupDetail(id) {

    const record = groupRecords.find(
        item => item.id === id
    );

    if (!record) return;

    detailId = id;

    const root = $("groupDetailContent");

    root.replaceChildren();

    $("groupDetailMessage").textContent = "";

    root.append(

        element(
            "div",
            "expense-detail-emoji",
            record.icon || "💰"
        ),

        element(
            "h3",
            "expense-detail-title",
            record.name
        ),

        element(

            "div",

            "expense-detail-amount " +

            (

                record.type === "income"

                    ? "amount-income"

                    : "amount-expense"

            ),

            money(record.amountTwdCents)

        )

    );

    function detailRow(label, text) {

        const row = element(

            "div",

            "expense-detail-row"

        );

        row.append(

            element("span", "", label),

            element("span", "", text)

        );

        root.appendChild(row);

    }

    detailRow("日期", record.date);

    detailRow("分類", record.category);

    detailRow(

        "建立者",

        memberName(record.createdBy)

    );

    detailRow(

        "分帳方式",

        {

            equal: "平均分帳",

            weight: "依份數分帳",

            fixed: "指定金額",

            mixed: "混合分帳"

        }[record.splitMethod] || "平均分帳"

    );

    root.appendChild(

        element(

            "h4",

            "",

            record.type === "income"
                ? "實際收款人"
                : "實際付款人"

        )

    );

    Object.entries(record.payers)
        .forEach(([uid, cents]) => {

            detailRow(
                memberName(uid),
                money(cents)
            );

        });

    root.appendChild(

        element("h4", "", "分帳明細")

    );

    Object.entries(record.shares)
        .forEach(([uid, cents]) => {

            detailRow(
                memberName(uid),
                money(cents)
            );

        });

    root.append(

        element("h4", "", "備註"),

        element(

            "p",

            "expense-detail-note",

            record.note || "無備註"

        )

    );

    const images = element(
        "div",
        "expense-detail-images"
    );

    record.images.forEach((data, index) => {

        const image = element("img");

        image.src = data;

        image.alt = `附件 ${index + 1}`;

        images.appendChild(image);

    });

    root.appendChild(images);

    $("groupDeleteButton").hidden = false;
    $("groupEditButton").hidden = false;

}


// ==========================================
// 刪除團體帳目
// ==========================================

async function deleteGroupExpense() {

    const record = groupRecords.find(
        item => item.id === detailId
    );

    if (
        busy ||
        !record ||
        !auth.currentUser ||
        activeUid !== auth.currentUser.uid
    ) {

        return;

    }

    if (!confirm(

        `確定刪除「${record.name}」？`

    )) return;

    busy = true;

    const buttons = [
        ...$("groupDetailDialog")
            .querySelectorAll("button")
    ];

    buttons.forEach(button => {

        button.disabled = true;

    });

    try {

        await deleteDoc(
            doc(groupRef, record.id)
        );

        $("groupDetailDialog").close();

    } catch (error) {

        $("groupDetailMessage").textContent =
            "刪除失敗：" + error.message;

    } finally {

        busy = false;

        buttons.forEach(button => {

            button.disabled = false;

        });

    }

}


// ==========================================
// 即時資料監聽
// ==========================================

function notifyUpdated() {

    document.dispatchEvent(

        new CustomEvent("atiny:group-updated")

    );

}

export function startGroupAccounting(uid) {

    if (
        !uid ||
        uid !== auth.currentUser?.uid
    ) {

        return;

    }

    if (activeUid === uid && unsubscribe) return;

    stopGroupAccounting();

    activeUid = uid;

    dataStatus = "loading";

    renderGroupAccounting(currentTab);

    unsubscribe = onSnapshot(

        groupRef,

        snapshot => {

            if (
                activeUid !== uid ||
                auth.currentUser?.uid !== uid
            ) {

                return;

            }

            groupRecords = snapshot.docs

                .map(normalizeRecord)

                .filter(Boolean);

            dataStatus = "ready";

            renderGroupAccounting(currentTab);

            notifyUpdated();

        },

        error => {

            if (activeUid !== uid) return;

            console.error(error);

            dataStatus = "error";

            groupRecords = [];

            if (unsubscribe) {

                unsubscribe();

                unsubscribe = null;

            }

            renderGroupAccounting(currentTab);

            notifyUpdated();

        }

    );

}

export function stopGroupAccounting() {

    if (unsubscribe) {

        unsubscribe();

        unsubscribe = null;

    }

    activeUid = null;

    groupRecords = [];

    dataStatus = "loading";

    keyword = "";

    imageVersion++;

    if ($("groupExpenseDialog")?.open) {

        $("groupExpenseDialog").close();

    }

    if ($("groupDetailDialog")?.open) {

        $("groupDetailDialog").close();

    }

    draft = null;

    editingId = null;

    detailId = null;

    if (initialized && getMode() === "group") {

        renderGroupAccounting(currentTab);

    }

}


// ==========================================
// 初始化團體記帳
// ==========================================

export function initGroupAccounting(options = {}) {

    if (initialized) return;

    initialized = true;

    getMode = options.getMode || getMode;

    customMonth = today().slice(0, 7);

    createDialogs();

    $("groupAmount").oninput = event => {

        if (!draft) return;

        draft.amount = event.target.value;

        updatePreview();

    };

    $("groupType").onchange = () => {

        updateTypeLabels();

        updatePreview();

    };

    $("groupCategory").onchange =
        updateCustomCategory;

    $("groupSplitMethod").onchange = event => {

        if (!draft) return;

        draft.method = event.target.value;

        renderSplitFields();

        updatePreview();

    };

    $("groupIconButton").onclick = () => {

        iconPickerOpen = !iconPickerOpen;

        renderIconPicker();

    };

    $("groupSelectAll").onclick = () => {

        const ids = availableIds();

        draft.participants =
            draft.participants.length === ids.length

                ? []

                : ids;

        renderMembers();

        renderSplitFields();

        updatePreview();

    };

    $("groupImageInput").onchange = uploadImages;

    $("groupExpenseForm").onsubmit =
        saveGroupExpense;

    function closeEditor() {

        if (!busy) {

            $("groupExpenseDialog").close();

        }

    }

    $("groupCloseButton").onclick = closeEditor;

    $("groupCancelButton").onclick = closeEditor;

    $("groupExpenseDialog").addEventListener(

        "cancel",

        event => {

            if (busy) event.preventDefault();

        }

    );

    $("groupExpenseDialog").addEventListener(

        "close",

        () => {

            imageVersion++;

            imageBusy = false;

            draft = null;

            editingId = null;

        }

    );

    $("groupCloseDetail").onclick = () => {

        if (!busy) {

            $("groupDetailDialog").close();

        }

    };

    $("groupDetailDialog").addEventListener(

        "cancel",

        event => {

            if (busy) event.preventDefault();

        }

    );

    $("groupEditButton").onclick = () => {

        const record = groupRecords.find(

            item => item.id === detailId

        );

        if (!record || busy) return;

        $("groupDetailDialog").close();

        openGroupExpenseEditor(record);

    };

    $("groupDeleteButton").onclick =
        deleteGroupExpense;

    document.addEventListener(

        "atiny:friends-updated",

        () => {

            if (getMode() === "group") {

                renderGroupAccounting(currentTab);

            }

        }

    );

    onAuthStateChanged(auth, user => {

        if (!user || user.uid !== activeUid) {

            stopGroupAccounting();

        }

    });

}
