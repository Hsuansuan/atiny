
import { auth, db } from "./firebase-config.js";

import {
    collection,
    doc,
    addDoc,
    runTransaction,
    onSnapshot,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import { getFriends } from "./friends.js";


// ==========================================
// 基礎設定
// ==========================================

const $ = id => document.getElementById(id);

const settlementRef = collection(
    db,
    "groupSettlements"
);

let settlements = [];

let unsubscribe = null;

let activeUid = null;

let settlementStatus = "loading";

let draftTransfer = null;

let busy = false;

let getBalances = () => ({});

let isGroupReady = () => false;

let onUpdate = () => {};

let initialized = false;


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

function money(cents) {

    return "$" + (
        Math.abs(cents) / 100
    ).toLocaleString("zh-TW", {
        maximumFractionDigits: 2
    });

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

    return Number.isSafeInteger(cents)

        ? cents

        : NaN;

}

function getMember(uid) {

    return getFriends().find(
        friend => friend.uid === uid
    );

}

function memberName(uid) {

    return getMember(uid)?.nickname
        || "未知成員";

}

function memberAvatar(uid) {

    const member = getMember(uid);

    const avatar = element(
        "div",
        "group-member-avatar"
    );

    avatar.style.backgroundColor =
        (member?.color || "#A58BC5") + "50";

    const fallback =
        Array.from(member?.nickname || "?")[0];

    if (
        member?.avatar &&
        /^data:image\/(jpeg|png|webp);base64,/.test(
            member.avatar
        )
    ) {

        const image = document.createElement("img");

        image.src = member.avatar;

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

function memberBlock(uid) {

    const block = element(
        "div",
        "settlement-person"
    );

    block.append(

        memberAvatar(uid),

        element(
            "span",
            "settlement-person-name",
            memberName(uid)
        )

    );

    return block;

}

function notifyUpdated() {

    onUpdate();

}


// ==========================================
// 最少轉帳次數演算法
// 精確搜尋 + 回溯 + 記憶化
// ==========================================

export function calculateMinimumTransfers(balances) {

    const entries = Object.entries(balances);

    if (!entries.every(
        ([uid, cents]) => Number.isSafeInteger(cents)
    )) {

        throw new Error("結餘金額格式錯誤");

    }

    const total = entries.reduce(
        (sum, [, cents]) => sum + BigInt(cents),
        0n
    );

    if (total !== 0n) {

        throw new Error("成員結餘加總不為零");

    }

    const active = entries

        .filter(([, cents]) => cents !== 0)

        .sort((a, b) => a[0].localeCompare(b[0]));

    if (!active.length) return [];

    // 精確搜尋的運算量會隨人數快速增加
    // 第一版限制最多 12 位有未結清款項的成員

    if (active.length > 12) {

        throw new Error(
            "目前未結清成員超過12位，暫不執行精確搜尋"
        );

    }

    const ids = active.map(([uid]) => uid);

    const initial = active.map(
        ([, cents]) => cents
    );

    const memo = new Map();

    let visited = 0;

    const MAX_STATES = 100000;

    function solve(values) {

        const key = values.join(",");

        if (memo.has(key)) {

            return memo.get(key);

        }

        visited++;

        if (visited > MAX_STATES) {

            throw new Error(
                "結餘組合過多，已停止搜尋以避免網頁卡住"
            );

        }

        const debtors = [];

        const creditors = [];

        for (let i = 0; i < values.length; i++) {

            if (values[i] < 0) {
                debtors.push(i);
            }

            if (values[i] > 0) {
                creditors.push(i);
            }

        }

        if (!debtors.length && !creditors.length) {

            return [];

        }

        // 理論下限：
        // 每位付款人、收款人至少需要一次轉帳

        const lowerBound = Math.max(

            debtors.length,

            creditors.length

        );

        let best = null;

        const candidates = [];

        // 搜尋所有可能的付款人及收款人配對

        for (const from of debtors) {

            for (const to of creditors) {

                const amount = Math.min(

                    -values[from],

                    values[to]

                );

                candidates.push({

                    from,

                    to,

                    amount,

                    exact:
                        -values[from] === values[to]

                });

            }

        }

        // 優先搜尋可以同時結清兩人的組合
        // 只是調整搜尋順序，不排除其他可能性

        candidates.sort((a, b) =>

            Number(b.exact) - Number(a.exact)

            || b.amount - a.amount

        );

        for (const candidate of candidates) {

            const { from, to, amount } =
                candidate;

            const next = [...values];

            next[from] += amount;

            next[to] -= amount;

            const rest = solve(next);

            const result = [

                {

                    fromUid: ids[from],

                    toUid: ids[to],

                    amountTwdCents: amount

                },

                ...rest

            ];

            if (
                best === null ||
                result.length < best.length
            ) {

                best = result;

            }

            // 已達理論下限，不需要繼續搜尋

            if (best.length === lowerBound) {

                break;

            }

        }

        memo.set(key, best);

        return best;

    }

    return solve(initial);

}


// ==========================================
// 還款資料驗證
// ==========================================

function normalizeSettlement(snapshot) {

    const data = snapshot.data();

    if (

        typeof data.fromUid !== "string" ||

        typeof data.toUid !== "string" ||

        data.fromUid === data.toUid ||

        !Number.isSafeInteger(data.amountTwdCents) ||

        data.amountTwdCents <= 0 ||

        ![
            "pending",
            "confirmed",
            "rejected",
            "cancelled"
        ].includes(data.status)

    ) {

        return null;

    }

    return {

        ...data,

        id: snapshot.id

    };

}


// ==========================================
// 還款資料是否已讀取
// ==========================================

export function isSettlementReady() {

    return settlementStatus === "ready" &&

        activeUid === auth.currentUser?.uid;

}


// ==========================================
// 取得已確認還款的結餘調整
// ==========================================

export function getSettlementAdjustments() {

    const adjustments = new Map();

    if (!isSettlementReady()) {

        return {};

    }

    settlements.forEach(record => {

        if (record.status !== "confirmed") {

            return;

        }

        const cents = record.amountTwdCents;

        // 付款人：欠款減少

        adjustments.set(

            record.fromUid,

            (adjustments.get(record.fromUid) || 0)
                + cents

        );

        // 收款人：待收款減少

        adjustments.set(

            record.toUid,

            (adjustments.get(record.toUid) || 0)
                - cents

        );

    });

    return Object.fromEntries(adjustments);

}


// ==========================================
// 取得待確認的還款
// ==========================================

function getPendingTransfers() {

    return settlements.filter(

        record => record.status === "pending"

    );

}


// ==========================================
// 計算扣除待確認款項後的建議結餘
// 只影響轉帳建議，不影響正式結餘
// ==========================================

function getAvailableBalances() {

    const balances = {
        ...getBalances()
    };

    getPendingTransfers().forEach(record => {

        balances[record.fromUid] =

            (balances[record.fromUid] || 0)
                + record.amountTwdCents;

        balances[record.toUid] =

            (balances[record.toUid] || 0)
                - record.amountTwdCents;

    });

    return balances;

}


// ==========================================
// 建立還款視窗
// ==========================================

function createDialog() {

    const dialog = element(

        "dialog",

        "profile-dialog settlement-dialog"

    );

    dialog.id = "settlementDialog";

    dialog.innerHTML = `
        <div class="dialog-heading">

            <h2>登記還款</h2>

            <button type="button"
                    id="closeSettlementDialog"
                    class="dialog-close"
                    aria-label="關閉">
                ×
            </button>

        </div>

        <div id="settlementDialogInfo"
             class="settlement-dialog-info">
        </div>

        <form id="settlementForm"
              class="auth-form">

            <div class="form-group">

                <label for="settlementAmount">
                    實際還款金額
                </label>

                <input id="settlementAmount"
                       type="number"
                       min="0.01"
                       step="0.01"
                       inputmode="decimal"
                       required>

                <button type="button"
                        id="settlementFullAmount"
                        class="secondary-button">
                    帶入全額
                </button>

            </div>

            <div class="form-group">

                <label for="settlementNote">
                    備註（選填）
                </label>

                <textarea id="settlementNote"
                          rows="3"
                          maxlength="1000"
                          placeholder="例如：已使用銀行轉帳">
                </textarea>

            </div>

            <p class="settlement-warning">
                請實際完成付款後再登記。
                本網站不會替你進行銀行轉帳。
                收款人確認後才會更新正式結餘。
            </p>

            <p id="settlementFormMessage"
               class="auth-message"
               role="status">
            </p>

            <div class="dialog-actions">

                <button type="button"
                        id="cancelSettlementButton"
                        class="secondary-button">
                    取消
                </button>

                <button type="submit"
                        id="saveSettlementButton"
                        class="primary-button">
                    確認登記
                </button>

            </div>

        </form>
    `;

    document.body.appendChild(dialog);

}


// ==========================================
// 開啟還款表單
// ==========================================

function openSettlementDialog(transfer) {

    if (

        busy ||

        !isSettlementReady() ||

        !isGroupReady() ||

        transfer.fromUid !== auth.currentUser?.uid ||

        $("settlementDialog").open

    ) {

        return;

    }

    draftTransfer = {
        ...transfer
    };

    $("settlementForm").reset();

    const info = $("settlementDialogInfo");

    info.replaceChildren();

    info.append(

        element(
            "p",
            "",
            "付款人：" + memberName(transfer.fromUid)
        ),

        element(
            "p",
            "",
            "收款人：" + memberName(transfer.toUid)
        ),

        element(
            "strong",
            "",
            "建議還款金額：" +
                money(transfer.amountTwdCents)
        )

    );

    const amountInput = $("settlementAmount");

    amountInput.max =
        String(transfer.amountTwdCents / 100);

    amountInput.value =
        String(transfer.amountTwdCents / 100);

    $("settlementNote").value = "";

    $("settlementFormMessage").textContent = "";

    $("settlementDialog").showModal();

}


// ==========================================
// 登記還款
// ==========================================

async function saveSettlement(event) {

    event.preventDefault();

    if (

        busy ||

        !draftTransfer ||

        !isSettlementReady() ||

        !isGroupReady() ||

        auth.currentUser?.uid !== draftTransfer.fromUid

    ) {

        return;

    }

    const message = $("settlementFormMessage");

    const amount = toCents(
        $("settlementAmount").value
    );

    if (

        !Number.isSafeInteger(amount) ||

        amount <= 0 ||

        amount > draftTransfer.amountTwdCents

    ) {

        message.textContent =
            "請輸入有效的還款金額";

        return;

    }

    // 儲存前再次檢查目前的轉帳建議

    try {

        const latest = calculateMinimumTransfers(

            getAvailableBalances()

        ).find(transfer =>

            transfer.fromUid === draftTransfer.fromUid &&

            transfer.toUid === draftTransfer.toUid

        );

        if (

            !latest ||

            amount > latest.amountTwdCents

        ) {

            message.textContent =
                "目前結餘已變動，請關閉表單後重新選擇還款。";

            return;

        }

    } catch (error) {

        message.textContent = error.message;

        return;

    }

    busy = true;

    const controls = [

        ...$("settlementDialog").querySelectorAll(
            "button, input, textarea"
        )

    ];

    controls.forEach(node => node.disabled = true);

    message.textContent = "正在登記還款...";

    try {

        await addDoc(settlementRef, {

            fromUid: draftTransfer.fromUid,

            toUid: draftTransfer.toUid,

            amountTwdCents: amount,

            status: "pending",

            note: $("settlementNote").value.trim(),

            createdAt: serverTimestamp(),

            updatedAt: serverTimestamp(),

            resolvedAt: null

        });

        $("settlementDialog").close();

    } catch (error) {

        console.error(error);

        message.textContent =

            error.code === "permission-denied"

                ? "還款登記失敗，請確認 Firebase 安全規則。"

                : "還款登記失敗：" + error.message;

    } finally {

        busy = false;

        controls.forEach(node => {

            node.disabled = false;

        });

    }

}


// ==========================================
// 確認／拒絕／取消還款
// ==========================================

async function changeSettlementStatus(id, status) {

    if (

        busy ||

        !isSettlementReady() ||

        !["confirmed", "rejected", "cancelled"]
            .includes(status)

    ) {

        return;

    }

    const uid = auth.currentUser?.uid;

    const messages = {

        confirmed: "確認已經實際收到這筆款項？",

        rejected: "確定拒絕這筆還款紀錄？",

        cancelled: "確定取消這筆待確認還款？"

    };

    if (!window.confirm(messages[status])) {

        return;

    }

    busy = true;

    notifyUpdated();

    try {

        const reference = doc(
            settlementRef,
            id
        );

        await runTransaction(

            db,

            async transaction => {

                const snapshot =
                    await transaction.get(reference);

                if (!snapshot.exists()) {

                    throw new Error("找不到還款紀錄");

                }

                const record = snapshot.data();

                if (record.status !== "pending") {

                    throw new Error(
                        "這筆還款已經處理過了"
                    );

                }

                const allowed =

                    status === "cancelled"

                        ? record.fromUid === uid

                        : record.toUid === uid;

                if (!allowed) {

                    throw new Error("沒有操作權限");

                }

                transaction.update(reference, {

                    status,

                    updatedAt: serverTimestamp(),

                    resolvedAt: serverTimestamp()

                });

            }

        );

    } catch (error) {

        console.error(error);

        alert(
            "還款操作失敗：" + error.message
        );

    } finally {

        busy = false;

        notifyUpdated();

    }

}


// ==========================================
// 建議轉帳卡片
// ==========================================

function createTransferCard(transfer) {

    const card = element(

        "div",

        "settlement-card"

    );

    const route = element(

        "div",

        "settlement-route"

    );

    const center = element(

        "div",

        "settlement-transfer"

    );

    center.append(

        element(
            "strong",
            "",
            money(transfer.amountTwdCents)
        ),

        element(
            "span",
            "settlement-arrow"
        )

    );

    route.append(

        memberBlock(transfer.fromUid),

        center,

        memberBlock(transfer.toUid)

    );

    card.appendChild(route);

    if (transfer.fromUid === activeUid) {

        const button = element(

            "button",

            "settlement-button",

            "登記還款"

        );

        button.type = "button";

        button.disabled = busy;

        button.onclick = () => {

            openSettlementDialog(transfer);

        };

        card.appendChild(button);

    }

    return card;

}


// ==========================================
// 還款紀錄卡片
// ==========================================

function createHistoryItem(record) {

    const item = element(

        "div",

        "settlement-history-item"

    );

    const top = element(

        "div",

        "settlement-history-top"

    );

    const statusLabels = {

        pending: "等待收款人確認",

        confirmed: "已確認收款",

        rejected: "已拒絕",

        cancelled: "已取消"

    };

    top.append(

        element(

            "span",

            "settlement-status " + record.status,

            statusLabels[record.status]

        ),

        element(

            "strong",

            "",

            money(record.amountTwdCents)

        )

    );

    const route = element(

        "div",

        "settlement-route"

    );

    const center = element(

        "div",

        "settlement-transfer"

    );

    center.appendChild(

        element("span", "settlement-arrow")

    );

    route.append(

        memberBlock(record.fromUid),

        center,

        memberBlock(record.toUid)

    );

    item.append(top, route);

    const date = record.createdAt?.toDate?.();

    if (date) {

        item.appendChild(

            element(

                "p",

                "settlement-history-date",

                date.toLocaleString("zh-TW")

            )

        );

    }

    if (record.note) {

        item.appendChild(

            element(

                "p",

                "settlement-history-note",

                record.note

            )

        );

    }

    if (record.status !== "pending") {

        return item;

    }

    const actions = element(

        "div",

        "settlement-actions"

    );

    function action(label, status, className) {

        const button = element(

            "button",

            className,

            label

        );

        button.type = "button";

        button.disabled = busy;

        button.onclick = () => {

            changeSettlementStatus(
                record.id,
                status
            );

        };

        actions.appendChild(button);

    }

    if (record.toUid === activeUid) {

        action(

            "拒絕",

            "rejected",

            "secondary-button"

        );

        action(

            "確認收款",

            "confirmed",

            "primary-button"

        );

    }

    if (record.fromUid === activeUid) {

        action(

            "取消還款",

            "cancelled",

            "secondary-button"

        );

    }

    if (actions.childElementCount) {

        item.appendChild(actions);

    }

    return item;

}


// ==========================================
// 顯示最少轉帳及還款紀錄
// ==========================================

export function renderSettlementSection(root) {

    const card = element(

        "div",

        "group-balance-card"

    );

    const heading = element(

        "div",

        "settlement-heading"

    );

    heading.appendChild(

        element("h3", "", "建議轉帳方式")

    );

    card.appendChild(heading);

    root.appendChild(card);

    if (settlementStatus !== "ready") {

        card.appendChild(

            element(

                "p",

                "auth-message",

                settlementStatus === "error"

                    ? "還款資料讀取失敗，請重新整理或確認安全規則。"

                    : "正在讀取還款資料..."

            )

        );

        return;

    }

    const pending = getPendingTransfers();

    try {

        const balances = getBalances();

        const available = getAvailableBalances();

        // 如有尚未確認的款項與最新帳目衝突，
        // 不再產生可能反向或重複的付款建議。

        const conflict = Object.keys(available).some(uid => {

            const before = balances[uid] || 0;

            const after = available[uid] || 0;

            return (

                before === 0 && after !== 0

            ) || (

                before > 0 &&
                (after < 0 || after > before)

            ) || (

                before < 0 &&
                (after > 0 || after < before)

            );

        });

        if (conflict) {

            card.appendChild(

                element(

                    "p",

                    "group-payment-message error",

                    "待確認還款與目前結餘不一致，請先處理待確認紀錄。"

                )

            );

        } else {

            const transfers =
                calculateMinimumTransfers(available);

            heading.appendChild(

                element(

                    "span",

                    "settlement-count",

                    pending.length

                        ? `剩餘最少 ${transfers.length} 次`

                        : `最少 ${transfers.length} 次`

                )

            );

            if (pending.length) {

                card.appendChild(

                    element(

                        "p",

                        "settlement-warning",

                        `目前有 ${pending.length} 筆還款等待確認，` +
                        "以下建議暫時扣除這些款項，正式結餘尚未扣除。"

                    )

                );

            }

            if (!transfers.length) {

                const complete = element(

                    "div",

                    "settlement-complete"

                );

                complete.append(

                    element(

                        "div",

                        "settlement-complete-icon",

                        pending.length ? "…" : "✓"

                    ),

                    element(

                        "strong",

                        "",

                        pending.length

                            ? "等待收款人確認"

                            : "所有款項已結清！"

                    ),

                    element(

                        "p",

                        "",

                        pending.length

                            ? "目前不需要再登記其他還款。"

                            : "目前沒有需要轉帳的款項。"

                    )

                );

                card.appendChild(complete);

            } else {

                const list = element(

                    "div",

                    "settlement-list"

                );

                transfers.forEach(transfer => {

                    list.appendChild(

                        createTransferCard(transfer)

                    );

                });

                card.appendChild(list);

            }

        }

    } catch (error) {

        card.appendChild(

            element(

                "p",

                "group-payment-message error",

                error.message

            )

        );

    }


    // 還款紀錄

    const history = element(

        "div",

        "group-balance-card"

    );

    history.appendChild(

        element("h3", "", "還款紀錄")

    );

    const sorted = [...settlements].sort((a, b) =>

        Number(b.status === "pending") -

        Number(a.status === "pending") ||

        (b.createdAt?.seconds || 0) -

        (a.createdAt?.seconds || 0)

    );

    if (!sorted.length) {

        history.appendChild(

            element(

                "p",

                "auth-message",

                "目前沒有還款紀錄"

            )

        );

    } else {

        sorted.forEach(record => {

            history.appendChild(

                createHistoryItem(record)

            );

        });

    }

    root.appendChild(history);

}


// ==========================================
// 停止資料監聽
// ==========================================

export function stopSettlementListener() {

    if (unsubscribe) {

        unsubscribe();

        unsubscribe = null;

    }

    activeUid = null;

    settlements = [];

    settlementStatus = "loading";

    draftTransfer = null;

    if ($("settlementDialog")?.open) {

        $("settlementDialog").close();

    }

}


// ==========================================
// 即時監聽還款紀錄
// ==========================================

export function startSettlementListener(uid) {

    if (

        !uid ||

        uid !== auth.currentUser?.uid

    ) {

        return;

    }

    if (activeUid === uid && unsubscribe) {

        return;

    }

    stopSettlementListener();

    activeUid = uid;

    unsubscribe = onSnapshot(

        settlementRef,

        {

            includeMetadataChanges: true

        },

        snapshot => {

            if (

                activeUid !== uid ||

                auth.currentUser?.uid !== uid

            ) {

                return;

            }

            // 不提前採用尚未被伺服器確認的寫入

            if (snapshot.metadata.hasPendingWrites) {

                return;

            }

            settlements = snapshot.docs

                .map(normalizeSettlement)

                .filter(Boolean);

            settlementStatus = "ready";

            notifyUpdated();

        },

        error => {

            if (activeUid !== uid) return;

            console.error(error);

            settlementStatus = "error";

            settlements = [];

            if (unsubscribe) {

                unsubscribe();

                unsubscribe = null;

            }

            notifyUpdated();

        }

    );

}


// ==========================================
// 初始化還款功能
// ==========================================

export function initSettlement(options = {}) {

    if (initialized) return;

    initialized = true;

    getBalances =
        options.getBalances || getBalances;

    isGroupReady =
        options.isGroupReady || isGroupReady;

    onUpdate =
        options.onUpdate || onUpdate;

    createDialog();

    $("settlementForm").onsubmit =
        saveSettlement;

    $("settlementFullAmount").onclick = () => {

        if (!draftTransfer || busy) return;

        $("settlementAmount").value =

            String(
                draftTransfer.amountTwdCents / 100
            );

    };

    function closeDialog() {

        if (!busy) {

            $("settlementDialog").close();

        }

    }

    $("closeSettlementDialog").onclick =
        closeDialog;

    $("cancelSettlementButton").onclick =
        closeDialog;

    $("settlementDialog").addEventListener(

        "cancel",

        event => {

            if (busy) {

                event.preventDefault();

            }

        }

    );

    $("settlementDialog").addEventListener(

        "close",

        () => {

            draftTransfer = null;

        }

    );

}
