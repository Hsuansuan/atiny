
import { auth, db } from "./firebase-config.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    doc,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import { initProfileEditor } from "./profile.js";

import {
    initFriends,
    startFriendsListener,
    stopFriendsListener
} from "./friends.js";

import {
    initAccounting,
    renderPersonalAccounting,
    openPersonalExpenseEditor,
    getPersonalAccountingSummary
} from "./accounting.js";

import {
    initGroupAccounting,
    startGroupAccounting,
    stopGroupAccounting,
    renderGroupAccounting,
    openGroupExpenseEditor,
    getGroupAccountingSummary
} from "./group-accounting.js?v=2";

import {
    initCalendar,
    renderCalendar,
    openCalendarEditor,
    startCalendarListeners,
    stopCalendarListeners,
    getCalendarSummary
} from "./calendar.js";


// ==========================================
// 全站狀態
// ==========================================

let currentUser = null;
let currentProfile = null;

let currentPage = "home";
let currentMode = "personal";

let accountingTab = "records";

let unsubscribeProfile = null;


// ==========================================
// ATEEZ 成員資料
// ==========================================

const members = {

    hongjoong: "HONGJOONG",
    seonghwa: "SEONGHWA",
    yunho: "YUNHO",
    yeosang: "YEOSANG",
    san: "SAN",
    mingi: "MINGI",
    wooyoung: "WOOYOUNG",
    jongho: "JONGHO"

};


// ==========================================
// SVG 圖示
// 不需要另外安裝圖示套件
// ==========================================

const icons = {

    home: `
        <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>
        <path d="M9 21v-8h6v8"/>
    `,

    wallet: `
        <rect x="3" y="5" width="18" height="15" rx="3"/>
        <path d="M3 8V6a3 3 0 0 1 3-3h12"/>
        <path d="M21 10h-5a3 3 0 0 0 0 6h5"/>
        <path d="M16 13h.01"/>
    `,

    calendar: `
        <rect x="3" y="5" width="18" height="16" rx="2"/>
        <path d="M16 3v4M8 3v4M3 10h18"/>
        <path d="M8 14h2M14 14h2M8 17h2"/>
    `,

    package: `
        <path d="m12 3 9 5v8l-9 5-9-5V8z"/>
        <path d="m3 8 9 5 9-5M12 13v8"/>
        <path d="m7.5 5.5 9 5"/>
    `,

    users: `
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
        <circle cx="9" cy="7" r="4"/>
        <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
        <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
    `,

    settings: `
        <circle cx="12" cy="8" r="4"/>
        <path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/>
    `,

    logout: `
        <path d="M10 17l5-5-5-5M15 12H3"/>
        <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/>
    `,

    coins: `
        <circle cx="9" cy="9" r="6"/>
        <path d="M15 9a6 6 0 1 1-6 6"/>
        <path d="M9 6v6M7 9h4"/>
    `,

    clipboard: `
        <rect x="5" y="5" width="14" height="16" rx="2"/>
        <rect x="9" y="3" width="6" height="4" rx="1"/>
        <path d="m9 14 2 2 4-4"/>
    `

};

function getIcon(name) {

    return `
        <svg xmlns="http://www.w3.org/2000/svg"
             viewBox="0 0 24 24"
             fill="none"
             stroke="currentColor"
             stroke-width="1.7"
             stroke-linecap="round"
             stroke-linejoin="round"
             aria-hidden="true">

            ${icons[name] || icons.home}

        </svg>
    `;

}

function renderIcons() {

    document
        .querySelectorAll("[data-icon]")
        .forEach(element => {

            element.innerHTML = getIcon(
                element.dataset.icon
            );

        });

}


// ==========================================
// 個人代表色
// ==========================================

function getLuminance(hex) {

    const rgb = hex
        .replace("#", "")
        .match(/.{2}/g)
        .map(value => parseInt(value, 16) / 255);

    const linear = rgb.map(value =>
        value <= 0.04045
            ? value / 12.92
            : Math.pow(
                (value + 0.055) / 1.055,
                2.4
            )
    );

    return (
        linear[0] * 0.2126 +
        linear[1] * 0.7152 +
        linear[2] * 0.0722
    );

}

function getReadableAccent(hex) {

    const rgb = hex
        .slice(1)
        .match(/.{2}/g)
        .map(value => parseInt(value, 16));

    let color = hex;

    // 淺色代表色自動加深，
    // 避免白色背景上的文字及圖示看不清楚。

    for (let step = 0; step <= 100; step += 5) {

        const factor = 1 - step / 100;

        color = "#" + rgb
            .map(value =>
                Math.round(value * factor)
                    .toString(16)
                    .padStart(2, "0")
            )
            .join("");

        if (getLuminance(color) <= 0.15) {
            break;
        }

    }

    return color;

}

function applyTheme(value) {

    const color = /^#[0-9A-Fa-f]{6}$/.test(value)
        ? value
        : "#A58BC5";

    const textColor =
        getLuminance(color) > 0.179
            ? "#000000"
            : "#FFFFFF";

    const root = document.documentElement;

    root.style.setProperty(
        "--accent",
        color
    );

    root.style.setProperty(
        "--accent-soft",
        color + "25"
    );

    root.style.setProperty(
        "--accent-text",
        textColor
    );

    root.style.setProperty(
        "--accent-ink",
        getReadableAccent(color)
    );

}


// ==========================================
// 顯示會員頭像
// ==========================================

function renderAvatar(elementId, profile) {

    const container =
        document.getElementById(elementId);

    if (!container) return;

    container.replaceChildren();

    const fallback =
        Array.from(profile.nickname || "")[0] || "♡";

    if (
        typeof profile.avatar === "string" &&
        /^data:image\/(jpeg|png|webp);base64,/.test(
            profile.avatar
        )
    ) {

        const image = document.createElement("img");

        image.alt = "個人頭像";

        image.onerror = () => {

            container.replaceChildren();

            container.textContent = fallback;

        };

        image.src = profile.avatar;

        container.appendChild(image);

    } else {

        container.textContent = fallback;

    }

}


// ==========================================
// 更新個人資料
// ==========================================

function renderUserProfile() {

    if (!currentProfile) return;

    const profile = currentProfile;

    const nickname = profile.nickname || "ATINY";

    applyTheme(profile.color || "#A58BC5");

    document.getElementById(
        "sidebarNickname"
    ).textContent = nickname;

    document.getElementById(
        "headerNickname"
    ).textContent = nickname;

    document.getElementById(
        "profileNickname"
    ).textContent = nickname;

    [
        "sidebarAvatar",
        "headerAvatar",
        "profileAvatar"
    ].forEach(id => {

        renderAvatar(id, profile);

    });

    const color = /^#[0-9A-Fa-f]{6}$/.test(profile.color)
        ? profile.color
        : "#A58BC5";

    document.getElementById(
        "profileColor"
    ).textContent = color;

    document.getElementById(
        "profileColorDot"
    ).style.backgroundColor = color;

    renderBias();
    renderRanking();
    renderHome();

}


// ==========================================
// 顯示自擔
// ==========================================

function renderBias() {

    const container =
        document.getElementById("profileBias");

    container.replaceChildren();

    const ranking =
        currentProfile.memberRanking ||
        Object.keys(members);

    const bias =
        currentProfile.biasMembers || [];

    const selected = ranking.filter(
        id => bias.includes(id) && members[id]
    );

    if (!selected.length) {

        container.textContent = "尚未選擇自擔";

        return;

    }

    selected.forEach(id => {

        const tag = document.createElement("span");

        tag.className = "bias-tag";

        tag.textContent = `♥ ${members[id]}`;

        container.appendChild(tag);

    });

}


// ==========================================
// 顯示成員排序
// ==========================================

function renderRanking() {

    const container =
        document.getElementById("profileRanking");

    container.replaceChildren();

    const ranking =
        currentProfile.memberRanking ||
        Object.keys(members);

    const bias =
        currentProfile.biasMembers || [];

    ranking.forEach((id, index) => {

        if (!members[id]) return;

        const row = document.createElement("div");

        row.className = "profile-rank-row";

        if (bias.includes(id)) {
            row.classList.add("is-bias");
        }

        const rank = document.createElement("span");

        rank.className = "profile-rank-number";
        rank.textContent = index + 1;

        const name = document.createElement("span");

        name.className = "profile-rank-name";
        name.textContent = members[id];

        const heart = document.createElement("span");

        heart.className = "profile-rank-heart";
        heart.textContent = bias.includes(id) ? "♥" : "♡";

        row.append(rank, name, heart);

        container.appendChild(row);

    });

}

// ==========================================
// 首頁隨機追星語錄
// ==========================================

const welcomeQuotes = [

    "梯子拉霸機，今日營業中！",

    "投入錢錢，收穫快樂，偶爾破產:)",

    "錢錢沒有不見，只是變成了8個男人的樣子❤️",

    "心甘情願的破產日常:P",

    "今天又為梯子花了多少錢？",

    "不要再買了你沒錢了!",

    "好ㄉ版版詞窮了(ﾟДﾟ*)ﾉ",

    "Naomyeon kkaendanikka nan (_　_)。゜zｚＺ"

];

// 每次開啟網站時隨機選擇一句

const randomWelcomeQuote = welcomeQuotes[
    Math.floor(Math.random() * welcomeQuotes.length)
];

// ==========================================
// 首頁資訊卡片
// 尚未串接記帳、行程及周邊資料
// 使用 — 表示尚未取得資料
// ==========================================

function renderHome() {

    if (!currentProfile) return;

    const isPersonal =
        currentMode === "personal";

    const nickname =
        currentProfile.nickname || "ATINY";

    const today = new Date();

    document.getElementById(
        "welcomeDate"
    ).textContent =
        new Intl.DateTimeFormat("zh-TW", {

            year: "numeric",
            month: "long",
            day: "numeric",
            weekday: "long"

        }).format(today);

    document.getElementById(
        "welcomeTitle"
    ).textContent = randomWelcomeQuote;

    const summaryData = isPersonal

        ? [

            {
                icon: "wallet",
                label: "本月支出"
            },

            {
                icon: "coins",
                label: "我的結餘"
            },

            {
                icon: "package",
                label: "待收周邊"
            },

            {
                icon: "calendar",
                label: "近期行程"
            }

        ]

        : [

            {
                icon: "wallet",
                label: "本月團體支出"
            },

            {
                icon: "coins",
                label: "未結清款項"
            },

            {
                icon: "package",
                label: "進行中團購"
            },

            {
                icon: "calendar",
                label: "共同活動"
            }

        ];

    const container =
        document.getElementById("summaryGrid");

    container.replaceChildren();

    
    const personalSummary =
        getPersonalAccountingSummary();
    
    const groupSummary =
        getGroupAccountingSummary();

    const calendarSummary =
        getCalendarSummary(currentMode);

    summaryData.forEach(item => {

        const card = document.createElement("div");

        card.className = "summary-card";

        let value = "—";

        let note = "尚待資料串接";

        // 個人記帳本月支出

        if (
            isPersonal &&
            item.label === "本月支出" &&
            personalSummary
        ) {

            value = "NT$ " +

                (personalSummary.expense / 100)

                    .toLocaleString("zh-TW", {

                        maximumFractionDigits: 2

                    });

            note = "個人記帳支出";

        }

        // 團體本月支出
        if (
            !isPersonal &&
            item.label === "本月團體支出" &&
            groupSummary
        ) {

            value = "$" +

                (groupSummary.expense / 100)

                    .toLocaleString("zh-TW", {

                        maximumFractionDigits: 2

                    });

            note = "本月團體記帳支出";

        }


        // 團體尚未結清款項

        if (
            !isPersonal &&
            item.label === "未結清款項" &&
            groupSummary
        ) {

            value = "$" +

                (groupSummary.unsettled / 100)

                    .toLocaleString("zh-TW", {

                        maximumFractionDigits: 2

                    });

            note = "所有成員待結清金額";

        }


        // 個人在團體帳本中的結餘

        if (
            isPersonal &&
            item.label === "我的結餘" &&
            groupSummary
        ) {

            const cents = groupSummary.myBalance;

            value =

                (cents < 0 ? "-" : cents > 0 ? "+" : "") +

                "$" +

                (Math.abs(cents) / 100)

                    .toLocaleString("zh-TW", {

                        maximumFractionDigits: 2

                    });

            note = "團體帳本結餘";

        }

        // 個人及團體近期行程

        if (

            calendarSummary &&

            (

                (isPersonal && item.label === "近期行程")

                ||

                (!isPersonal && item.label === "共同活動")

            )

        ) {

            value = calendarSummary.count + " 項";

            note = "未來 7 天的活動";

        }

        card.innerHTML = `

            <div class="summary-icon">
                ${getIcon(item.icon)}
            </div>

            <p class="summary-label">
                ${item.label}
            </p>

            <div class="summary-value">
                ${value}
            </div>

            <small class="summary-note">
                ${note}
            </small>

        `;

        container.appendChild(card);

    });


}


// ==========================================
// 個人／團體模式切換
// ==========================================

function setMode(mode) {

    if (!["personal", "group"].includes(mode)) {
        return;
    }

    currentMode = mode;

    if (currentUser) {

        localStorage.setItem(
            `atiny-mode-${currentUser.uid}`,
            mode
        );

    }

    document
        .querySelectorAll(".mode-button")
        .forEach(button => {

            const active =
                button.dataset.mode === mode;

            button.classList.toggle(
                "active",
                active
            );

            button.setAttribute(
                "aria-pressed",
                String(active)
            );

        });

    const isPersonal = mode === "personal";

    document.getElementById(
        "accountingTitle"
    ).textContent = isPersonal

        ? "個人記帳"

        : "團體記帳";

    document.getElementById(
        "calendarTitle"
    ).textContent = isPersonal

        ? "個人行事曆"

        : "共同行事曆";

    document.getElementById(
        "merchandiseTitle"
    ).textContent = isPersonal

        ? "個人周邊"

        : "共同周邊管理";

    document.getElementById(
        "balanceTab"
    ).hidden = isPersonal;

    if (isPersonal && accountingTab === "balance") {

        accountingTab = "records";

    }

    renderHome();
    renderAccountingTab();
    renderCalendar();

}


// ==========================================
// 記帳頁面標籤
// ==========================================

function renderAccountingTab() {

    document
        .querySelectorAll("[data-account-tab]")
        .forEach(button => {

            button.classList.toggle(

                "active",

                button.dataset.accountTab ===
                    accountingTab

            );

        });


    // 個人記帳

    if (currentMode === "personal") {

        renderPersonalAccounting(accountingTab);

        return;

    }


    // 團體記帳

    renderGroupAccounting(accountingTab);

}

document
    .querySelectorAll("[data-account-tab]")
    .forEach(button => {

        button.addEventListener("click", () => {

            accountingTab =
                button.dataset.accountTab;

            renderAccountingTab();

        });

    });


// ==========================================
// 頁面切換
// ==========================================

const pageTitles = {

    home: "首頁總覽",
    accounting: "記帳管理",
    calendar: "行事曆",
    merchandise: "周邊管理",
    friends: "好友成員",
    profile: "個人中心"

};

function navigateTo(page) {

    if (!Object.hasOwn(pageTitles, page)) {
        page = "home";
    }

    currentPage = page;

    document
        .querySelectorAll(".page-section")
        .forEach(section => {

            section.hidden =
                section.id !== `page-${page}`;

        });

    document
        .querySelectorAll("[data-page]")
        .forEach(button => {

            const active =
                button.dataset.page === page;

            button.classList.toggle(
                "active",
                active
            );

            if (active) {

                button.setAttribute(
                    "aria-current",
                    "page"
                );

            } else {

                button.removeAttribute(
                    "aria-current"
                );

            }

        });

    document.getElementById(
        "pageTitle"
    ).textContent = pageTitles[page];

    document.getElementById(
        "modeSwitcher"
    ).hidden = [

        "friends",
        "profile"

    ].includes(page);

    document.title =
        `梯子拉霸機｜${pageTitles[page]}`;

    window.scrollTo({
        top: 0,
        behavior: "instant"
    });

}


// ==========================================
// 按鈕事件
// ==========================================

document
    .querySelectorAll("[data-page]")
    .forEach(button => {

        button.setAttribute(
            "aria-label",
            pageTitles[button.dataset.page]
        );

        button.addEventListener("click", () => {

            navigateTo(button.dataset.page);

        });

    });


document
    .querySelectorAll("[data-target]")
    .forEach(button => {

        button.addEventListener("click", () => {

            navigateTo(button.dataset.target);

            if (
                !button.classList.contains("quick-button")
            ) {

                return;

            }


            // 快捷新增帳目

            if (button.dataset.target === "accounting") {

                accountingTab = "records";

                renderAccountingTab();

                if (currentMode === "personal") {

                    openPersonalExpenseEditor();

                } else {

                    openGroupExpenseEditor();

                }

            }


            // 快捷新增行程

            if (button.dataset.target === "calendar") {

                renderCalendar();

                openCalendarEditor();

            }

        });

    });


document
    .querySelectorAll("[data-mode]")
    .forEach(button => {

        button.addEventListener("click", () => {

            setMode(button.dataset.mode);

        });

    });

document
    .getElementById("headerProfile")
    .addEventListener("click", () => {

        navigateTo("profile");

    });


// ==========================================
// 登出功能
// ==========================================

async function logout() {

    try {

        await signOut(auth);

        window.location.replace("index.html");

    } catch (error) {

        console.error(error);

        alert("登出失敗，請再試一次。");

    }

}

[
    "logoutButton",
    "profileLogout",
    "loadingLogout"
].forEach(id => {

    document
        .getElementById(id)
        .addEventListener("click", logout);

});

document
    .getElementById("retryButton")
    .addEventListener("click", () => {

        window.location.reload();

    });


// ==========================================
// Firebase 登入狀態及即時會員資料
// ==========================================

onAuthStateChanged(auth, user => {
    stopFriendsListener();
    stopGroupAccounting();
    stopCalendarListeners();

    if (unsubscribeProfile) {

        unsubscribeProfile();

        unsubscribeProfile = null;

    }

    if (!user) {

        window.location.replace("index.html");

        return;

    }

    currentUser = user;

    let firstLoad = true;

    const profileRef = doc(
        db,
        "users",
        user.uid
    );

    unsubscribeProfile = onSnapshot(

        profileRef,

        snapshot => {

            if (auth.currentUser?.uid !== user.uid) {
                return;
            }

            if (!snapshot.exists()) {

                showLoadingError(
                    "找不到個人資料，請重新登入。"
                );

                return;

            }

            currentProfile = snapshot.data();

            renderUserProfile();

            if (firstLoad) {

                const savedMode =
                    localStorage.getItem(
                        `atiny-mode-${user.uid}`
                    );

                setMode(

                    savedMode === "group"

                        ? "group"

                        : "personal"

                );

                navigateTo("home");
                startFriendsListener(user.uid);
                startGroupAccounting(user.uid);
                startCalendarListeners(user.uid);
                firstLoad = false;
            }

            document.getElementById(
                "loadingScreen"
            ).hidden = true;

            document.getElementById(
                "app"
            ).hidden = false;

        },

        error => {

            console.error(error);

            showLoadingError(
                "個人資料讀取失敗：" +
                error.message
            );

        }

    );

});


// ==========================================
// 載入錯誤
// ==========================================

function showLoadingError(message) {

    document.getElementById(
        "app"
    ).hidden = true;

    document.getElementById(
        "loadingScreen"
    ).hidden = false;

    document.getElementById(
        "loadingMessage"
    ).textContent = message;

    document.getElementById(
        "retryButton"
    ).hidden = false;

    document.getElementById(
        "loadingLogout"
    ).hidden = false;

}


// ==========================================
// 初始化
// ==========================================

renderIcons();

// ==========================================
// 初始化個人中心編輯功能
// ==========================================

initProfileEditor({

    getProfile: () => currentProfile,

    applyTheme: applyTheme

});

// ==========================================
// 初始化好友成員功能
// ==========================================

initFriends();

// ==========================================
// 初始化個人記帳功能
// ==========================================

initAccounting({

    getMode: () => currentMode

});


// ==========================================
// 記帳資料更新時同步更新首頁
// ==========================================

document.addEventListener(

    "atiny:accounting-updated",

    () => {

        renderHome();

    }

);

// ==========================================
// 初始化團體記帳
// ==========================================

initGroupAccounting({

    getMode: () => currentMode

});

document.addEventListener(

    "atiny:group-updated",

    () => {

        renderHome();

    }

);

// ==========================================
// 初始化行事曆
// ==========================================

initCalendar({

    getMode: () => currentMode,

    getProfile: () => currentProfile

});

document.addEventListener(

    "atiny:calendar-updated",

    () => {

        renderHome();

    }

);

renderAccountingTab();