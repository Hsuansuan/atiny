
import { auth, db } from "./firebase-config.js";

import { getFriends } from "./friends.js";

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

const categories = {

    "演唱會": "🎤",
    "搶票": "🎫",
    "專輯發售": "💿",
    "周邊預購": "🧸",
    "預購截止": "⏰",
    "偶像生日": "🎂",
    "應援活動": "💌",
    "直播": "📺",
    "節目播出": "🎬",
    "會員活動": "💎",
    "旅遊": "✈️",
    "聚會": "☕",
    "收貨": "📦",
    "付款": "💰",
    "其他": "📅"

};

const eventIcons = [

    "📅", "🎫", "🎤", "🎵",
    "🎧", "💿", "📸", "📷",
    "🎬", "📺", "🧸", "💌",
    "💎", "⭐", "❤️", "🏴‍☠️",

    "🐿️", "🐰", "🐕", "🐩",
    "🐈", "🐥", "🐈‍⬛", "🐻",
    "🐹", "🐷", "🐯", "🦊",
    "🐺", "🐼", "🦋", "🦄",

    "🎂", "🎁", "🎉", "🎀",
    "📦", "🛍️", "🛒", "💰",
    "💳", "💸", "⏰", "📢",
    "📝", "📍", "💻", "📱",

    "✈️", "🚆", "🚇", "🚌",
    "🚗", "🏨", "🧳", "🌍",
    "☕", "🧋", "🍰", "🍕",

    "🩷", "🧡", "💛", "💚",
    "🩵", "💙", "💜", "🤍",
    "🖤", "🌸", "🌙", "✨"

];


// ==========================================
// 狀態
// ==========================================

let getMode = () => "personal";

let getProfile = () => null;

let initialized = false;

let activeUid = null;

let personalEvents = [];

let groupEvents = [];

let personalStatus = "loading";

let groupStatus = "loading";

let unsubscribePersonal = null;

let unsubscribeGroup = null;

let viewYear = new Date().getFullYear();

let viewMonth = new Date().getMonth();

let selectedDate = localDate();

let selectedIcon = "📅";

let selectedParticipants = [];

let editingId = null;

let detailRecord = null;

let formMode = "personal";

let formUid = null;

let busy = false;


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

function localDate(date = new Date()) {

    return date.getFullYear() + "-" +

        String(date.getMonth() + 1)
            .padStart(2, "0") + "-" +

        String(date.getDate())
            .padStart(2, "0");

}

function parseDate(value) {

    const [year, month, day] =
        value.split("-").map(Number);

    return new Date(year, month - 1, day);

}

function validDate(value) {

    return typeof value === "string"

        && /^\d{4}-\d{2}-\d{2}$/.test(value)

        && localDate(parseDate(value)) === value;

}

function validTime(value) {

    return /^([01]\d|2[0-3]):[0-5]\d$/
        .test(value);

}

function validColor(value) {

    return typeof value === "string"

        && /^#[0-9a-fA-F]{6}$/.test(value);

}

function safeUrl(value) {

    if (!value) return "";

    try {

        const url = new URL(value);

        if (

            url.protocol === "https:" ||

            url.protocol === "http:"

        ) {

            return url.href;

        }

    } catch (error) {

        return "";

    }

    return "";

}

function getEventCollection(mode, uid = activeUid) {

    return mode === "group"

        ? collection(db, "groupEvents")

        : collection(db, "users", uid, "events");

}

function getEvents(mode = getMode()) {

    return mode === "group"

        ? groupEvents

        : personalEvents;

}

function getStatus(mode = getMode()) {

    return mode === "group"

        ? groupStatus

        : personalStatus;

}

function getMember(uid) {

    return getFriends().find(

        friend => friend.uid === uid

    );

}

function memberName(uid) {

    return getMember(uid)?.nickname

        || (

            uid === activeUid

                ? getProfile()?.nickname

                : ""

        )

        || "未知成員";

}

function getEventColor(record, mode) {

    const color = mode === "group"

        ? getMember(record.createdBy)?.color

        : getProfile()?.color;

    return validColor(color)

        ? color

        : "#AA93CB";

}

function applyEventColor(node, record, mode) {

    const color = getEventColor(record, mode);

    node.style.setProperty(

        "--event-color",

        color

    );

    node.style.setProperty(

        "--event-soft",

        color + "26"

    );

}

function notifyUpdated() {

    document.dispatchEvent(

        new CustomEvent("atiny:calendar-updated")

    );

}

function formatTime(record) {

    if (record.allDay) {

        return "全天";

    }

    if (!record.endTime) {

        return record.startTime;

    }

    if (record.startDate !== record.endDate) {

        return record.startDate + " " +

            record.startTime + " ～ " +

            record.endDate + " " +

            record.endTime;

    }

    return record.startTime +

        " ～ " +

        record.endTime;

}

function formatDateRange(record) {

    return record.startDate === record.endDate

        ? record.startDate

        : record.startDate + " ～ " + record.endDate;

}

function sortEvents(records) {

    return [...records].sort((a, b) =>

        a.startDate.localeCompare(b.startDate)

        || Number(b.allDay) - Number(a.allDay)

        || a.startTime.localeCompare(b.startTime)

        || a.name.localeCompare(b.name, "zh-TW")

    );

}


// ==========================================
// 驗證資料庫內容
// ==========================================

function normalizeEvent(snapshot) {

    const data = snapshot.data();

    if (

        typeof data.name !== "string" ||

        !validDate(data.startDate) ||

        !validDate(data.endDate) ||

        data.endDate < data.startDate

    ) {

        return null;

    }

    return {

        ...data,

        id: snapshot.id,

        name: data.name,

        category: data.category || "其他",

        icon: eventIcons.includes(data.icon)

            ? data.icon

            : "📅",

        allDay: Boolean(data.allDay),

        startTime:

            validTime(data.startTime || "")

                ? data.startTime

                : "",

        endTime:

            validTime(data.endTime || "")

                ? data.endTime

                : "",

        location:

            typeof data.location === "string"

                ? data.location

                : "",

        url: safeUrl(data.url || ""),

        note:

            typeof data.note === "string"

                ? data.note

                : ""

    };

}


// ==========================================
// 取得某一天的所有活動
// 包含跨日活動
// ==========================================

function eventsOnDate(date, mode = getMode()) {

    return sortEvents(

        getEvents(mode).filter(record =>

            record.startDate <= date &&

            record.endDate >= date

        )

    );

}


// ==========================================
// 首頁近期行程資料
// ==========================================

export function getCalendarSummary(
    mode = getMode()
) {

    if (

        !activeUid ||

        activeUid !== auth.currentUser?.uid ||

        getStatus(mode) !== "ready"

    ) {

        return null;

    }

    const today = localDate();

    const end = new Date();

    end.setDate(end.getDate() + 6);

    const endDate = localDate(end);

    const upcoming = sortEvents(

        getEvents(mode).filter(record =>

            record.endDate >= today &&

            record.startDate <= endDate

        )

    );

    return {

        count: upcoming.length,

        events: upcoming.slice(0, 5).map(record => ({

            ...record,

            color: getEventColor(record, mode),

            creatorName: memberName(record.createdBy)

        }))

    };

}


// ==========================================
// 年月切換
// ==========================================

function moveMonth(amount) {

    const date = new Date(

        viewYear,

        viewMonth + amount,

        1

    );

    viewYear = date.getFullYear();

    viewMonth = date.getMonth();

    selectedDate = localDate(date);

    renderCalendar();

}

function goToday() {

    const date = new Date();

    viewYear = date.getFullYear();

    viewMonth = date.getMonth();

    selectedDate = localDate(date);

    renderCalendar();

}


// ==========================================
// 建立月曆
// ==========================================

function createMonthCalendar(mode) {

    const panel = element(

        "div",

        "calendar-panel"

    );

    const toolbar = element(

        "div",

        "calendar-toolbar"

    );

    const previous = element(

        "button",

        "calendar-nav-button",

        "‹"

    );

    previous.type = "button";

    previous.setAttribute(

        "aria-label",

        "上個月"

    );

    previous.onclick = () => moveMonth(-1);

    const next = element(

        "button",

        "calendar-nav-button",

        "›"

    );

    next.type = "button";

    next.setAttribute(

        "aria-label",

        "下個月"

    );

    next.onclick = () => moveMonth(1);

    const monthTitle = element(

        "h3",

        "calendar-month-title",

        `${viewYear} 年 ${viewMonth + 1} 月`

    );

    const todayButton = element(

        "button",

        "calendar-today-button",

        "今天"

    );

    todayButton.type = "button";

    todayButton.onclick = goToday;

    toolbar.append(

        previous,

        monthTitle,

        next,

        todayButton

    );

    panel.appendChild(toolbar);


    // 星期標題

    const weekdays = element(

        "div",

        "calendar-weekdays"

    );

    ["日", "一", "二", "三", "四", "五", "六"]

        .forEach((day, index) => {

            weekdays.appendChild(

                element(

                    "div",

                    "calendar-weekday" +

                    (

                        index === 0 || index === 6

                            ? " weekend"

                            : ""

                    ),

                    day

                )

            );

        });

    panel.appendChild(weekdays);


    // 日期格

    const grid = element(

        "div",

        "calendar-grid"

    );

    const firstDay = new Date(

        viewYear,

        viewMonth,

        1

    ).getDay();

    const daysInMonth = new Date(

        viewYear,

        viewMonth + 1,

        0

    ).getDate();

    const totalCells = Math.ceil(

        (firstDay + daysInMonth) / 7

    ) * 7;

    const today = localDate();

    for (let i = 0; i < totalCells; i++) {

        const date = new Date(

            viewYear,

            viewMonth,

            i - firstDay + 1

        );

        const dateKey = localDate(date);

        const isOtherMonth =

            date.getMonth() !== viewMonth;

        const dayEvents = eventsOnDate(

            dateKey,

            mode

        );

        const button = element(

            "button",

            "calendar-day"

        );

        button.type = "button";

        button.classList.toggle(

            "other-month",

            isOtherMonth

        );

        button.classList.toggle(

            "today",

            dateKey === today

        );

        button.classList.toggle(

            "selected",

            dateKey === selectedDate

        );

        button.setAttribute(

            "aria-label",

            `${dateKey}，${dayEvents.length} 項活動`

        );

        button.setAttribute(

            "aria-pressed",

            String(dateKey === selectedDate)

        );

        button.appendChild(

            element(

                "span",

                "calendar-day-number",

                String(date.getDate())

            )

        );

        const eventList = element(

            "div",

            "calendar-day-events"

        );

        dayEvents.slice(0, 2).forEach(record => {

            const item = element(

                "span",

                "calendar-mini-event"

            );

            applyEventColor(item, record, mode);

            item.append(

                element(

                    "span",

                    "calendar-event-dot"

                ),

                element(

                    "span",

                    "calendar-mini-name",

                    record.icon + " " + record.name

                )

            );

            item.title = record.name;

            eventList.appendChild(item);

        });

        if (dayEvents.length > 2) {

            eventList.appendChild(

                element(

                    "span",

                    "calendar-more-events",

                    "+" + (dayEvents.length - 2)

                )

            );

        }

        button.appendChild(eventList);

        button.onclick = () => {

            selectedDate = dateKey;

            viewYear = date.getFullYear();

            viewMonth = date.getMonth();

            renderCalendar();

        };

        grid.appendChild(button);

    }

    panel.appendChild(grid);

    return panel;

}


// ==========================================
// 每日行程卡片
// ==========================================

function createEventCard(record, mode) {

    const button = element(

        "button",

        "calendar-event-card"

    );

    button.type = "button";

    applyEventColor(button, record, mode);

    const icon = element(

        "div",

        "calendar-event-icon",

        record.icon

    );

    const info = element(

        "div",

        "calendar-event-info"

    );

    info.append(

        element(

            "div",

            "calendar-event-name",

            record.name

        ),

        element(

            "div",

            "calendar-event-meta",

            formatTime(record) +

            " · " + record.category

        )

    );

    if (record.startDate !== record.endDate) {

        info.appendChild(

            element(

                "div",

                "calendar-event-meta",

                formatDateRange(record)

            )

        );

    }

    if (record.location) {

        info.appendChild(

            element(

                "div",

                "calendar-event-meta",

                "📍 " + record.location

            )

        );

    }

    if (mode === "group") {

        const member = element(

            "div",

            "calendar-event-meta"

        );

        member.append(

            element(

                "span",

                "calendar-event-dot"

            ),

            element(

                "span",

                "",

                memberName(record.createdBy)

            )

        );

        info.appendChild(member);

        info.appendChild(

            createParticipantChips(record)

        );

    }

    button.append(

        icon,

        info,

        element(

            "span",

            "calendar-event-chevron",

            "›"

        )

    );

    button.onclick = () => {

        openEventDetail(record, mode);

    };

    return button;

}


// ==========================================
// 建立每日行程清單
// ==========================================

function createAgenda(mode) {

    const panel = element(

        "div",

        "calendar-panel"

    );

    const date = parseDate(selectedDate);

    const list = eventsOnDate(

        selectedDate,

        mode

    );

    const heading = element(

        "div",

        "calendar-agenda-heading"

    );

    heading.append(

        element(

            "h3",

            "",

            `${date.getMonth() + 1} 月 ` +

            `${date.getDate()} 日的行程`

        ),

        element(

            "span",

            "calendar-agenda-count",

            getStatus(mode) === "ready"

                ? `${list.length} 項活動`

                : "—"

        )

    );

    panel.appendChild(heading);

    const agenda = element(

        "div",

        "calendar-agenda"

    );

    if (getStatus(mode) !== "ready") {

        agenda.appendChild(

            element(

                "p",

                "calendar-empty",

                getStatus(mode) === "error"

                    ? "行程讀取失敗，請確認 Firebase 規則。"

                    : "正在讀取行程..."

            )

        );

    } else if (!list.length) {

        const empty = element(

            "div",

            "calendar-empty"

        );

        empty.append(

            element(

                "span",

                "calendar-empty-icon",

                "📅"

            ),

            element(

                "span",

                "",

                "這一天沒有安排活動"

            )

        );

        agenda.appendChild(empty);

    } else {

        list.forEach(record => {

            agenda.appendChild(

                createEventCard(record, mode)

            );

        });

    }

    panel.appendChild(agenda);

    return panel;

}


// ==========================================
// 渲染行事曆
// ==========================================

export function renderCalendar() {

    const root = $("calendarRoot");

    if (!root) return;

    const mode = getMode();

    $("calendarTitle").textContent =

        mode === "group"

            ? "團體行事曆"

            : "個人行事曆";

    $("addCalendarEvent").disabled =

        getStatus(mode) !== "ready" ||

        !activeUid;

    root.replaceChildren();

    const layout = element(

        "div",

        "calendar-layout"

    );

    layout.append(

        createMonthCalendar(mode),

        createAgenda(mode)

    );

    root.appendChild(layout);

}


// ==========================================
// 建立新增／編輯活動視窗
// ==========================================

function createDialogs() {

    const dialog = element(

        "dialog",

        "profile-dialog calendar-dialog"

    );

    dialog.id = "calendarEventDialog";

    dialog.innerHTML = `

        <div class="dialog-heading">

            <h2 id="calendarDialogTitle">
                新增活動
            </h2>

            <button type="button"
                    id="closeCalendarDialog"
                    class="dialog-close"
                    aria-label="關閉">
                ×
            </button>

        </div>

        <form id="calendarEventForm"
              class="calendar-form">

            <div class="calendar-field">

                <label>活動圖示</label>

                <button type="button"
                        id="calendarIconButton"
                        class="expense-icon-selector"
                        aria-expanded="false">
                    📅　選擇圖示
                </button>

                <div id="calendarIconPicker"
                     class="calendar-icon-grid"
                     hidden>
                </div>

            </div>

            <div class="calendar-field">

                <label for="calendarEventName">
                    活動名稱
                </label>

                <input id="calendarEventName"
                       maxlength="100"
                       placeholder="例如：ATEEZ 演唱會搶票"
                       required>

            </div>

            <div class="calendar-field">

                <label for="calendarCategory">
                    活動分類
                </label>

                <select id="calendarCategory">
                </select>

                <input id="calendarCustomCategory"
                       maxlength="30"
                       placeholder="輸入自訂分類"
                       hidden>

            </div>

            <div class="calendar-field-grid">

                <div class="calendar-field">

                    <label for="calendarStartDate">
                        開始日期
                    </label>

                    <input type="date"
                           id="calendarStartDate"
                           required>

                </div>

                <div class="calendar-field">

                    <label for="calendarEndDate">
                        結束日期
                    </label>

                    <input type="date"
                           id="calendarEndDate"
                           required>

                </div>

            </div>

            <label class="calendar-checkbox">

                <input type="checkbox"
                       id="calendarAllDay"
                       checked>

                全天活動

            </label>

            <div id="calendarTimeFields"
                 class="calendar-field-grid"
                 hidden>

                <div class="calendar-field">

                    <label for="calendarStartTime">
                        開始時間
                    </label>

                    <input type="time"
                           id="calendarStartTime">

                </div>

                <div class="calendar-field">

                    <label for="calendarEndTime">
                        結束時間（選填）
                    </label>

                    <input type="time"
                           id="calendarEndTime">

                </div>

            </div>

            <!-- 團體活動參與成員 -->

            <div id="calendarParticipantsSection"
                class="calendar-field"
                hidden>

                <div class="calendar-participants-heading">

                    <label>參與成員</label>

                    <span id="calendarParticipantsCount">
                        已選擇 0 人
                    </span>

                </div>

                <div class="calendar-participants-box">

                    <button type="button"
                            id="calendarSelectAll"
                            class="secondary-button">
                        全選
                    </button>

                    <div id="calendarParticipantsList">
                    </div>

                </div>

            </div>

            <div class="calendar-field">

                <label for="calendarLocation">
                    地點（選填）
                </label>

                <input id="calendarLocation"
                       maxlength="200"
                       placeholder="例如：台北小巨蛋">

            </div>

            <div class="calendar-field">

                <label for="calendarUrl">
                    相關網址（選填）
                </label>

                <input type="url"
                       id="calendarUrl"
                       maxlength="2000"
                       placeholder="https://">

            </div>

            <div class="calendar-field">

                <label for="calendarNote">
                    備註（選填）
                </label>

                <textarea id="calendarNote"
                          maxlength="2000"
                          rows="4"
                          placeholder="活動詳細資訊…"></textarea>

            </div>

            <p id="calendarFormMessage"
               class="auth-message"
               role="status">
            </p>

            <div class="dialog-actions">

                <button type="button"
                        id="cancelCalendarEvent"
                        class="secondary-button">
                    取消
                </button>

                <button type="submit"
                        id="saveCalendarEvent"
                        class="primary-button">
                    儲存活動
                </button>

            </div>

        </form>

    `;

    document.body.appendChild(dialog);


    // 活動詳細資訊視窗

    const detail = element(

        "dialog",

        "profile-dialog calendar-dialog"

    );

    detail.id = "calendarDetailDialog";

    detail.innerHTML = `

        <div class="dialog-heading">

            <h2>活動詳細資訊</h2>

            <button type="button"
                    id="closeCalendarDetail"
                    class="dialog-close"
                    aria-label="關閉">
                ×
            </button>

        </div>

        <div id="calendarDetailContent"></div>

        <p id="calendarDetailMessage"
           class="auth-message"
           role="status">
        </p>

        <div class="dialog-actions">

            <button type="button"
                    id="deleteCalendarEvent"
                    class="secondary-button delete-expense">
                刪除活動
            </button>

            <button type="button"
                    id="editCalendarEvent"
                    class="primary-button">
                編輯活動
            </button>

        </div>

    `;

    document.body.appendChild(detail);

}


// ==========================================
// 活動分類
// ==========================================

function renderCategories(selected = "") {

    const select = $("calendarCategory");

    select.replaceChildren();

    const available = [...new Set([

        ...Object.keys(categories),

        ...getEvents(formMode).map(

            record => record.category

        ),

        ...(selected ? [selected] : [])

    ])].filter(category =>

        category !== "__custom__"

    );

    available.forEach(category => {

        const option = element(

            "option",

            "",

            category

        );

        option.value = category;

        select.appendChild(option);

    });

    const custom = element(

        "option",

        "",

        "＋ 自訂分類"

    );

    custom.value = "__custom__";

    select.appendChild(custom);

    select.value = selected || "其他";

    updateCategory();

}

function updateCategory() {

    const custom =

        $("calendarCategory").value === "__custom__";

    $("calendarCustomCategory").hidden = !custom;

    $("calendarCustomCategory").required = custom;

}


// ==========================================
// Emoji 選擇
// ==========================================

function updateIcon() {

    $("calendarIconButton").textContent =

        selectedIcon + "　選擇圖示　⌄";

    $("calendarIconPicker")

        .querySelectorAll("button")

        .forEach(button => {

            button.classList.toggle(

                "selected",

                button.dataset.icon === selectedIcon

            );

        });

}

function renderIconPicker() {

    const root = $("calendarIconPicker");

    root.replaceChildren();

    eventIcons.forEach(icon => {

        const button = element(

            "button",

            "calendar-icon-option",

            icon

        );

        button.type = "button";

        button.dataset.icon = icon;

        button.setAttribute(

            "aria-label",

            "選擇圖示 " + icon

        );

        button.onclick = () => {

            selectedIcon = icon;

            root.hidden = true;

            $("calendarIconButton")

                .setAttribute("aria-expanded", "false");

            updateIcon();

        };

        root.appendChild(button);

    });

    updateIcon();

}


// ==========================================
// 全天活動
// ==========================================

function updateAllDay() {

    const allDay = $("calendarAllDay").checked;

    $("calendarTimeFields").hidden = allDay;

    $("calendarStartTime").required = !allDay;

    $("calendarStartTime").disabled = allDay;

    $("calendarEndTime").disabled = allDay;

}


// ==========================================
// 團體活動參與成員
// ==========================================

function createParticipantAvatar(uid) {

    const friend = getMember(uid);

    const avatar = element(
        "div",
        "calendar-participant-avatar"
    );

    const color = validColor(friend?.color)

        ? friend.color

        : "#AA93CB";

    avatar.style.backgroundColor =
        color + "40";

    const fallback =
        Array.from(memberName(uid))[0] || "?";

    if (
        friend?.avatar &&
        /^data:image\/(jpeg|png|webp);base64,/.test(
            friend.avatar
        )
    ) {

        const image = element("img");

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


// 取得可選擇的成員

function getAvailableParticipantIds() {

    return [...new Set([

        ...getFriends().map(friend => friend.uid),

        ...selectedParticipants

    ])];

}


// 更新參與人數

function updateParticipantsCount() {

    $("calendarParticipantsCount").textContent =

        `已選擇 ${selectedParticipants.length} 人`;

    const ids = getAvailableParticipantIds();

    $("calendarSelectAll").textContent =

        ids.length > 0 &&
        ids.every(uid =>
            selectedParticipants.includes(uid)
        )

            ? "取消全選"

            : "全選";

}


// 顯示參與成員選擇器

function renderParticipants() {

    const section =
        $("calendarParticipantsSection");

    section.hidden = formMode !== "group";

    const root = $("calendarParticipantsList");

    root.replaceChildren();

    if (formMode !== "group") return;

    getAvailableParticipantIds().forEach(uid => {

        const friend = getMember(uid);

        const row = element(
            "label",
            "calendar-participant-row"
        );

        const checkbox = element("input");

        checkbox.type = "checkbox";

        checkbox.checked =
            selectedParticipants.includes(uid);

        checkbox.onchange = () => {

            selectedParticipants = checkbox.checked

                ? [...new Set([
                    ...selectedParticipants,
                    uid
                ])]

                : selectedParticipants.filter(
                    id => id !== uid
                );

            updateParticipantsCount();

        };

        const avatar =
            createParticipantAvatar(uid);

        const name = element(

            "span",

            "calendar-participant-name",

            memberName(uid) +

                (uid === activeUid ? "（自己）" : "")

        );

        const dot = element(

            "span",

            "calendar-participant-dot"

        );

        dot.style.backgroundColor =

            validColor(friend?.color)

                ? friend.color

                : "#AA93CB";

        row.append(
            checkbox,
            avatar,
            name,
            dot
        );

        root.appendChild(row);

    });

    updateParticipantsCount();

}


// ==========================================
// 顯示已參與活動的成員
// ==========================================

function createParticipantChips(record) {

    const root = element(

        "div",

        "calendar-participant-chips"

    );

    if (!Array.isArray(record.participants)) {

        root.appendChild(

            element(
                "span",
                "calendar-event-meta",
                "尚未設定參與成員"
            )

        );

        return root;

    }

    if (!record.participants.length) {

        root.appendChild(

            element(
                "span",
                "calendar-event-meta",
                "目前沒有參與成員"
            )

        );

        return root;

    }

    record.participants.forEach(uid => {

        const friend = getMember(uid);

        const color = validColor(friend?.color)

            ? friend.color

            : "#AA93CB";

        const chip = element(

            "span",

            "calendar-participant-chip"

        );

        chip.style.backgroundColor =
            color + "26";

        const dot = element(

            "span",

            "calendar-participant-dot"

        );

        dot.style.backgroundColor = color;

        chip.append(

            dot,

            element(
                "span",
                "",
                memberName(uid)
            )

        );

        root.appendChild(chip);

    });

    root.appendChild(

        element(

            "span",

            "calendar-event-meta",

            `共 ${record.participants.length} 人`

        )

    );

    return root;

}


// ==========================================
// 開啟新增或編輯活動
// ==========================================

export function openCalendarEditor(
    record = null,
    mode = getMode()
) {

    if (

        busy ||

        !activeUid ||

        activeUid !== auth.currentUser?.uid ||

        getStatus(mode) !== "ready" ||

        $("calendarEventDialog").open

    ) {

        return;

    }

    formMode = mode;

    formUid = activeUid;

    editingId = record?.id || null;

    selectedIcon = record?.icon || "📅";

    selectedParticipants =

        mode === "group"

            ? (

                Array.isArray(record?.participants)

                    ? [...record.participants]

                    : record

                        ? []

                        : [activeUid]

            )

            : [];

    $("calendarEventForm").reset();

    $("calendarDialogTitle").textContent =

        record ? "編輯活動" : "新增活動";

    $("calendarEventName").value =

        record?.name || "";

    $("calendarStartDate").value =

        record?.startDate || selectedDate;

    $("calendarEndDate").value =

        record?.endDate || selectedDate;

    $("calendarEndDate").min =

        $("calendarStartDate").value;

    $("calendarAllDay").checked =

        record ? record.allDay : true;

    $("calendarStartTime").value =

        record?.startTime || "12:00";

    $("calendarEndTime").value =

        record?.endTime || "";

    $("calendarLocation").value =

        record?.location || "";

    $("calendarUrl").value =

        record?.url || "";

    $("calendarNote").value =

        record?.note || "";

    $("calendarCustomCategory").value = "";

    $("calendarFormMessage").textContent = "";

    $("calendarIconPicker").hidden = true;

    $("calendarIconButton")

        .setAttribute("aria-expanded", "false");

    renderCategories(record?.category || "");

    renderIconPicker();

    updateAllDay();

    renderParticipants();

    $("calendarEventDialog").showModal();

}


// ==========================================
// 活動表單驗證
// ==========================================

function getFormData() {

    const name =

        $("calendarEventName").value.trim();

    const startDate =

        $("calendarStartDate").value;

    const endDate =

        $("calendarEndDate").value;

    const allDay =

        $("calendarAllDay").checked;

    const startTime = allDay

        ? ""

        : $("calendarStartTime").value;

    const endTime = allDay

        ? ""

        : $("calendarEndTime").value;

    const category =

        $("calendarCategory").value === "__custom__"

            ? $("calendarCustomCategory").value.trim()

            : $("calendarCategory").value;

    const location =

        $("calendarLocation").value.trim();

    const rawUrl =

        $("calendarUrl").value.trim();

    const url = safeUrl(rawUrl);

    const note =

        $("calendarNote").value.trim();

    if (!name || name.length > 100) {

        throw new Error("請輸入有效的活動名稱");

    }

    if (!category || category.length > 30) {

        throw new Error("請輸入有效的活動分類");

    }

    if (

        !validDate(startDate) ||

        !validDate(endDate)

    ) {

        throw new Error("請選擇正確的日期");

    }

    if (endDate < startDate) {

        throw new Error("結束日期不可早於開始日期");

    }

    if (!allDay && !validTime(startTime)) {

        throw new Error("請輸入開始時間");

    }

    if (endTime && !validTime(endTime)) {

        throw new Error("請輸入有效的結束時間");

    }

    if (

        !allDay &&

        startDate === endDate &&

        endTime &&

        endTime < startTime

    ) {

        throw new Error("結束時間不可早於開始時間");

    }

    if (rawUrl && !url) {

        throw new Error("網址必須以 http:// 或 https:// 開頭");

    }

    if (

        location.length > 200 ||

        url.length > 2000 ||

        note.length > 2000

    ) {

        throw new Error("輸入內容超過長度限制");

    }

    return {

        name,

        category,

        icon: selectedIcon,

        startDate,

        endDate,

        startTime,

        endTime,

        allDay,

        location,

        url,

        note,

        ...(formMode === "group"

            ? {
                participants: [...selectedParticipants]
            }

            : {}),

        updatedBy: formUid,

        updatedAt: serverTimestamp()

    };

}


// ==========================================
// 儲存活動
// ==========================================

async function saveEvent(event) {

    event.preventDefault();

    if (

        busy ||

        !formUid ||

        formUid !== auth.currentUser?.uid

    ) {

        return;

    }

    const message = $("calendarFormMessage");

    const controls = [

        ...$("calendarEventForm")

            .querySelectorAll(
                "input, select, textarea, button"
            ),

        $("closeCalendarDialog")

    ];

    const disabledStates = controls.map(

        control => control.disabled

    );

    const uid = formUid;

    const mode = formMode;

    const id = editingId;

    busy = true;

    controls.forEach(control => {

        control.disabled = true;

    });

    try {

        const data = getFormData();

        const ref = getEventCollection(mode, uid);

        message.textContent = "正在儲存活動...";

        if (id) {

            await updateDoc(

                doc(ref, id),

                data

            );

        } else {

            await addDoc(

                ref,

                {

                    ...data,

                    createdBy: uid,

                    createdAt: serverTimestamp()

                }

            );

        }

        if (auth.currentUser?.uid === uid) {

            selectedDate = data.startDate;

            const date = parseDate(selectedDate);

            viewYear = date.getFullYear();

            viewMonth = date.getMonth();

            $("calendarEventDialog").close();

            renderCalendar();

        }

    } catch (error) {

        console.error(error);

        message.textContent =

            error.code === "permission-denied"

                ? "資料庫權限不足，請確認 Firebase 規則。"

                : error.message;

    } finally {

        busy = false;

        controls.forEach((control, index) => {

            control.disabled = disabledStates[index];

        });

        updateAllDay();

    }

}


// ==========================================
// 查看活動詳細資訊
// ==========================================

function openEventDetail(record, mode) {

    if (busy) return;

    detailRecord = {

        id: record.id,

        mode,

        uid: activeUid

    };

    const root = $("calendarDetailContent");

    root.replaceChildren();

    $("calendarDetailMessage").textContent = "";

    const header = element(

        "div",

        "calendar-detail-header"

    );

    applyEventColor(header, record, mode);

    header.append(

        element(

            "div",

            "calendar-event-icon",

            record.icon

        ),

        element("h3", "", record.name)

    );

    root.appendChild(header);

    function addRow(label, value, link = false) {

        const row = element(

            "div",

            "calendar-detail-row"

        );

        const content = element(

            "div",

            "calendar-detail-value"

        );

        if (link && safeUrl(value)) {

            const anchor = element(

                "a",

                "",

                "開啟相關網址"

            );

            anchor.href = safeUrl(value);

            anchor.target = "_blank";

            anchor.rel = "noopener noreferrer";

            content.appendChild(anchor);

        } else {

            content.textContent = value || "—";

        }

        row.append(

            element(

                "span",

                "calendar-detail-label",

                label

            ),

            content

        );

        root.appendChild(row);

    }

    addRow("分類", record.category);

    addRow("日期", formatDateRange(record));

    addRow("時間", formatTime(record));

    addRow("地點", record.location);

    addRow("相關網址", record.url, true);

    addRow("備註", record.note);

    if (mode === "group") {
        const participantsRow = element(

            "div",

            "calendar-detail-row"

        );

        participantsRow.append(

            element(
                "span",
                "calendar-detail-label",
                "參與成員"
            ),

            createParticipantChips(record)

        );

        root.appendChild(participantsRow);

        addRow(

            "建立者",

            memberName(record.createdBy)

        );

        addRow(

            "最後修改者",

            memberName(

                record.updatedBy || record.createdBy

            )

        );

    }

    const updatedAt = record.updatedAt?.toDate?.();

    if (updatedAt) {

        addRow(

            "更新時間",

            updatedAt.toLocaleString("zh-TW")

        );

    }

    $("calendarDetailDialog").showModal();

}


// ==========================================
// 刪除活動
// ==========================================

async function deleteEvent() {

    if (

        busy ||

        !detailRecord ||

        detailRecord.uid !== auth.currentUser?.uid

    ) {

        return;

    }

    const { id, mode, uid } = detailRecord;

    const record = getEvents(mode).find(

        item => item.id === id

    );

    if (!record) {

        $("calendarDetailMessage").textContent =

            "這筆活動已不存在";

        return;

    }

    if (!confirm(

        `確定刪除「${record.name}」？`

    )) {

        return;

    }

    busy = true;

    const buttons = [

        ...$("calendarDetailDialog")

            .querySelectorAll("button")

    ];

    buttons.forEach(button => {

        button.disabled = true;

    });

    try {

        await deleteDoc(

            doc(

                getEventCollection(mode, uid),

                id

            )

        );

        $("calendarDetailDialog").close();

    } catch (error) {

        console.error(error);

        $("calendarDetailMessage").textContent =

            "刪除失敗：" + error.message;

    } finally {

        busy = false;

        buttons.forEach(button => {

            button.disabled = false;

        });

    }

}


// ==========================================
// 停止 Firebase 監聽
// ==========================================

export function stopCalendarListeners() {

    if (unsubscribePersonal) {

        unsubscribePersonal();

        unsubscribePersonal = null;

    }

    if (unsubscribeGroup) {

        unsubscribeGroup();

        unsubscribeGroup = null;

    }

    activeUid = null;

    personalEvents = [];

    groupEvents = [];

    personalStatus = "loading";

    groupStatus = "loading";

    formUid = null;

    editingId = null;

    detailRecord = null;

    if ($("calendarEventDialog")?.open) {

        $("calendarEventDialog").close();

    }

    if ($("calendarDetailDialog")?.open) {

        $("calendarDetailDialog").close();

    }

    if (initialized) {

        renderCalendar();

    }

}


// ==========================================
// 啟動 Firebase 即時監聽
// ==========================================

export function startCalendarListeners(uid) {

    if (

        !uid ||

        uid !== auth.currentUser?.uid

    ) {

        return;

    }

    if (

        activeUid === uid &&

        unsubscribePersonal &&

        unsubscribeGroup

    ) {

        return;

    }

    stopCalendarListeners();

    activeUid = uid;

    personalStatus = "loading";

    groupStatus = "loading";

    goToday();

    function watch(mode) {

        return onSnapshot(

            getEventCollection(mode, uid),

            snapshot => {

                if (

                    activeUid !== uid ||

                    auth.currentUser?.uid !== uid

                ) {

                    return;

                }

                const records = snapshot.docs

                    .map(normalizeEvent)

                    .filter(Boolean);

                if (mode === "personal") {

                    personalEvents = records;

                    personalStatus = "ready";

                } else {

                    groupEvents = records;

                    groupStatus = "ready";

                }

                if (getMode() === mode) {

                    renderCalendar();

                }

                notifyUpdated();

            },

            error => {

                if (activeUid !== uid) return;

                console.error(error);

                if (mode === "personal") {

                    personalEvents = [];

                    personalStatus = "error";

                } else {

                    groupEvents = [];

                    groupStatus = "error";

                }

                if (getMode() === mode) {

                    renderCalendar();

                }

                notifyUpdated();

            }

        );

    }

    unsubscribePersonal = watch("personal");

    unsubscribeGroup = watch("group");

}


// ==========================================
// 初始化行事曆
// ==========================================

export function initCalendar(options = {}) {

    if (initialized) return;

    initialized = true;

    getMode = options.getMode || getMode;

    getProfile = options.getProfile || getProfile;

    createDialogs();

    // 全選／取消全選參與成員

    $("calendarSelectAll").onclick = () => {

        if (busy || formMode !== "group") return;

        const ids = getAvailableParticipantIds();

        const allSelected =

            ids.length > 0 &&

            ids.every(uid =>
                selectedParticipants.includes(uid)
            );

        selectedParticipants =

            allSelected

                ? []

                : [...ids];

        renderParticipants();

    };

    $("addCalendarEvent").onclick = () => {

        openCalendarEditor();

    };

    $("calendarIconButton").onclick = () => {

        const picker = $("calendarIconPicker");

        picker.hidden = !picker.hidden;

        $("calendarIconButton").setAttribute(

            "aria-expanded",

            String(!picker.hidden)

        );

    };

    $("calendarCategory").onchange = () => {

        updateCategory();

    };

    $("calendarAllDay").onchange = updateAllDay;

    $("calendarStartDate").onchange = () => {

        const start = $("calendarStartDate").value;

        const end = $("calendarEndDate");

        end.min = start;

        if (!end.value || end.value < start) {

            end.value = start;

        }

    };

    $("calendarEventForm").onsubmit = saveEvent;

    function closeEditor() {

        if (!busy) {

            $("calendarEventDialog").close();

        }

    }

    $("closeCalendarDialog").onclick = closeEditor;

    $("cancelCalendarEvent").onclick = closeEditor;

    $("calendarEventDialog").addEventListener(

        "cancel",

        event => {

            if (busy) event.preventDefault();

        }

    );

    $("calendarDetailDialog").addEventListener(

        "cancel",

        event => {

            if (busy) event.preventDefault();

        }

    );

    $("closeCalendarDetail").onclick = () => {

        if (!busy) {

            $("calendarDetailDialog").close();

        }

    };

    $("editCalendarEvent").onclick = () => {

        if (

            busy ||

            !detailRecord ||

            detailRecord.uid !== auth.currentUser?.uid

        ) {

            return;

        }

        const { id, mode } = detailRecord;

        const record = getEvents(mode).find(

            item => item.id === id

        );

        if (!record) {

            $("calendarDetailMessage").textContent =

                "這筆活動已不存在";

            return;

        }

        $("calendarDetailDialog").close();

        openCalendarEditor(record, mode);

    };

    $("deleteCalendarEvent").onclick = deleteEvent;

    document.addEventListener(

        "atiny:friends-updated",

        () => {

            renderCalendar();

            notifyUpdated();

        }

    );

    renderCalendar();

}
