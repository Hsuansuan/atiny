
import { auth, db } from "./firebase-config.js";

import {
    collection,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";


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
// 好友資料及頁面狀態
// ==========================================

let friends = [];

let unsubscribeFriends = null;

let activeUid = null;

let initialized = false;

let searchKeyword = "";

const expandedFriends = new Set();


// ==========================================
// 取得 HTML 元件
// ==========================================

const $ = id => document.getElementById(id);


// ==========================================
// 匯出好友資料
// 供未來團體記帳及周邊管理使用
// ==========================================

export function getFriends() {

    return friends.map(friend => ({

        ...friend,

        memberRanking: [...friend.memberRanking],

        biasMembers: [...friend.biasMembers]

    }));

}


// ==========================================
// 顏色檢查
// ==========================================

function validColor(color) {

    return /^#[0-9A-Fa-f]{6}$/.test(color)

        ? color.toUpperCase()

        : "#A58BC5";

}


// ==========================================
// 顏色亮度
// ==========================================

function getLuminance(hex) {

    const values = hex
        .slice(1)
        .match(/.{2}/g)
        .map(value => parseInt(value, 16) / 255);

    const rgb = values.map(value =>

        value <= 0.04045

            ? value / 12.92

            : Math.pow(
                (value + 0.055) / 1.055,
                2.4
            )

    );

    return (

        rgb[0] * 0.2126 +

        rgb[1] * 0.7152 +

        rgb[2] * 0.0722

    );

}


// ==========================================
// 自動加深淺色文字
// ==========================================

function getReadableColor(hex) {

    const rgb = hex
        .slice(1)
        .match(/.{2}/g)
        .map(value => parseInt(value, 16));

    let result = hex;

    for (let step = 0; step <= 100; step += 5) {

        const factor = 1 - step / 100;

        result = "#" + rgb.map(value =>

            Math.round(value * factor)
                .toString(16)
                .padStart(2, "0")

        ).join("");

        if (getLuminance(result) <= 0.12) {

            break;

        }

    }

    return result;

}


// ==========================================
// 整理好友資料
// ==========================================

function normalizeFriend(snapshot) {

    const data = snapshot.data();

    const validIds = Object.keys(members);

    const savedRanking =
        Array.isArray(data.memberRanking)

            ? data.memberRanking

            : [];

    const ranking = [

        ...new Set(
            savedRanking.filter(id =>
                validIds.includes(id)
            )
        )

    ];

    // 補上可能遺漏的成員

    validIds.forEach(id => {

        if (!ranking.includes(id)) {

            ranking.push(id);

        }

    });

    const savedBias =
        Array.isArray(data.biasMembers)

            ? data.biasMembers

            : [];

    const bias = [

        ...new Set(
            savedBias.filter(id =>
                validIds.includes(id)
            )
        )

    ];

    return {

        uid: snapshot.id,

        nickname:
            typeof data.nickname === "string"
                ? data.nickname
                : "ATINY",

        avatar:
            typeof data.avatar === "string"
                ? data.avatar
                : "",

        color: validColor(data.color),

        memberRanking: ranking,

        biasMembers: bias

    };

}


// ==========================================
// 顯示提示訊息
// ==========================================

function showMessage(message = "", isError = false) {

    const element = $("friendsMessage");

    element.textContent = message;

    element.hidden = !message;

    element.classList.toggle(
        "error",
        isError
    );

}


// ==========================================
// 建立 DOM 元件
// ==========================================

function createElement(tag, className, text) {

    const element = document.createElement(tag);

    if (className) {

        element.className = className;

    }

    if (text !== undefined) {

        element.textContent = text;

    }

    return element;

}


// ==========================================
// 好友頭像
// ==========================================

function createAvatar(friend) {

    const avatar = createElement(
        "div",
        "friend-avatar"
    );

    const fallback =
        Array.from(friend.nickname)[0] || "♡";

    if (
        friend.avatar &&
        /^data:image\/(jpeg|png|webp);base64,/.test(
            friend.avatar
        )
    ) {

        const image = document.createElement("img");

        image.src = friend.avatar;

        image.alt = `${friend.nickname} 的頭像`;

        image.loading = "lazy";

        image.addEventListener("error", () => {

            avatar.replaceChildren();

            avatar.textContent = fallback;

        });

        avatar.appendChild(image);

    } else {

        avatar.textContent = fallback;

    }

    return avatar;

}


// ==========================================
// 建立八位成員排序
// ==========================================

function createRanking(friend) {

    const container = createElement(
        "div",
        "friend-ranking"
    );

    friend.memberRanking.forEach((id, index) => {

        const isBias =
            friend.biasMembers.includes(id);

        const row = createElement(

            "div",

            "friend-ranking-row" +
                (isBias ? " is-bias" : "")

        );

        const rank = createElement(

            "span",

            "friend-rank-number",

            String(index + 1).padStart(2, "0")

        );

        const name = createElement(

            "span",

            "friend-member-name",

            members[id]

        );

        const heart = createElement(

            "span",

            "friend-rank-heart",

            isBias ? "♥" : "♡"

        );

        heart.setAttribute(

            "aria-label",

            isBias ? "自擔" : "非自擔"

        );

        row.append(rank, name, heart);

        container.appendChild(row);

    });

    return container;

}


// ==========================================
// 建立好友卡片
// ==========================================

function createFriendCard(friend) {

    const card = createElement(
        "article",
        "friend-card"
    );

    const color = friend.color;

    card.style.setProperty(
        "--friend-color",
        color
    );

    card.style.setProperty(
        "--friend-soft",
        color + "25"
    );

    card.style.setProperty(
        "--friend-ink",
        getReadableColor(color)
    );


    // 頂部代表色

    const strip = createElement(
        "div",
        "friend-color-strip"
    );


    // 卡片主要內容

    const content = createElement(
        "div",
        "friend-card-content"
    );


    // 好友頭像及基本資料

    const header = createElement(
        "div",
        "friend-header"
    );

    const avatar = createAvatar(friend);

    const info = createElement(
        "div",
        "friend-info"
    );

    const nameRow = createElement(
        "div",
        "friend-name-row"
    );

    const name = createElement(

        "span",

        "friend-name",

        friend.nickname

    );

    nameRow.appendChild(name);


    // 標記自己的帳號

    if (friend.uid === activeUid) {

        const self = createElement(

            "span",

            "friend-self",

            "自己"

        );

        nameRow.appendChild(self);

    }


    // 好友代表色

    const colorInfo = createElement(
        "div",
        "friend-color-info"
    );

    const colorDot = createElement(
        "span",
        "friend-color-dot"
    );

    const colorText = createElement(

        "span",

        "",

        color

    );

    colorInfo.append(colorDot, colorText);

    info.append(nameRow, colorInfo);

    header.append(avatar, info);


    // 好友自擔區塊

    const biasSection = createElement(
        "div",
        "friend-bias-section"
    );

    const biasLabel = createElement(

        "p",

        "friend-section-label",

        "MY BIAS ♡"

    );

    const biasTags = createElement(
        "div",
        "friend-bias-tags"
    );

    const orderedBias = friend.memberRanking.filter(

        id => friend.biasMembers.includes(id)

    );

    if (!orderedBias.length) {

        const noBias = createElement(

            "span",

            "friend-no-bias",

            "尚未選擇自擔"

        );

        biasTags.appendChild(noBias);

    } else {

        orderedBias.forEach(id => {

            const tag = createElement(

                "span",

                "friend-bias-tag",

                `♥ ${members[id]}`

            );

            biasTags.appendChild(tag);

        });

    }

    biasSection.append(biasLabel, biasTags);


    // 展開完整成員排序

    const expandButton = createElement(

        "button",

        "friend-expand-button"

    );

    expandButton.type = "button";

    const expandLabel = createElement(
        "span"
    );

    const expandArrow = createElement(
        "span"
    );

    expandButton.append(
        expandLabel,
        expandArrow
    );

    const ranking = createRanking(friend);

    ranking.id = `friend-ranking-${friend.uid}`;

    expandButton.setAttribute(

        "aria-controls",

        ranking.id

    );


    // 更新展開狀態

    function updateExpandedState() {

        const expanded =
            expandedFriends.has(friend.uid);

        ranking.hidden = !expanded;

        expandButton.setAttribute(

            "aria-expanded",

            String(expanded)

        );

        expandLabel.textContent = expanded

            ? "收合成員排序"

            : "查看完整成員排序";

        expandArrow.textContent = expanded

            ? "▲"

            : "▼";

    }

    expandButton.addEventListener("click", () => {

        if (expandedFriends.has(friend.uid)) {

            expandedFriends.delete(friend.uid);

        } else {

            expandedFriends.add(friend.uid);

        }

        updateExpandedState();

    });

    updateExpandedState();


    // 組合卡片

    content.append(

        header,

        biasSection,

        expandButton,

        ranking

    );

    card.append(strip, content);

    return card;

}


// ==========================================
// 搜尋及顯示好友
// ==========================================

function renderFriends() {

    const grid = $("friendsGrid");

    grid.replaceChildren();

    $("friendsCount").textContent = friends.length;

    const keyword =
        searchKeyword.trim().toLowerCase();

    const filteredFriends = friends.filter(friend => {

        const biasNames = friend.biasMembers

            .map(id => members[id])

            .join(" ");

        const searchable = [

            friend.nickname,

            biasNames

        ].join(" ").toLowerCase();

        return searchable.includes(keyword);

    });


    // 搜尋沒有結果

    if (!filteredFriends.length) {

        showMessage(

            keyword

                ? "找不到符合條件的好友"

                : "目前還沒有好友成員"

        );

        return;

    }

    showMessage();

    filteredFriends.forEach(friend => {

        grid.appendChild(

            createFriendCard(friend)

        );

    });

}


// ==========================================
// 初始化好友頁面事件
// ==========================================

export function initFriends() {

    if (initialized) return;

    initialized = true;

    $("friendsSearch").addEventListener(

        "input",

        event => {

            searchKeyword = event.target.value;

            if (activeUid && friends.length) {

                renderFriends();

            }

        }

    );

}


// ==========================================
// 停止好友資料監聽
// ==========================================

export function stopFriendsListener() {

    if (unsubscribeFriends) {

        unsubscribeFriends();

        unsubscribeFriends = null;

    }

    activeUid = null;

    friends = [];

    expandedFriends.clear();

    searchKeyword = "";

    $("friendsSearch").value = "";

    $("friendsGrid").replaceChildren();

    $("friendsCount").textContent = "—";

    showMessage("正在讀取好友資料...");

}


// ==========================================
// 即時監聽 Firebase 好友資料
// ==========================================

export function startFriendsListener(uid) {

    if (!uid || auth.currentUser?.uid !== uid) {

        return;

    }

    if (activeUid === uid && unsubscribeFriends) {

        return;

    }

    stopFriendsListener();

    activeUid = uid;

    showMessage("正在讀取好友資料...");

    const usersRef = collection(db, "users");

    unsubscribeFriends = onSnapshot(

        usersRef,

        snapshot => {

            if (
                activeUid !== uid ||
                auth.currentUser?.uid !== uid
            ) {

                return;

            }

            friends = snapshot.docs.map(
                normalizeFriend
            );


            // 自己排在第一位
            // 其他好友按照綽號排列

            friends.sort((a, b) => {

                if (a.uid === uid) return -1;

                if (b.uid === uid) return 1;

                return a.nickname.localeCompare(

                    b.nickname,

                    "zh-Hant"

                );

            });

            renderFriends();


            // 通知其他功能好友資料已更新

            document.dispatchEvent(

                new CustomEvent(

                    "atiny:friends-updated",

                    {

                        detail: getFriends()

                    }

                )

            );

        },

        error => {

            if (activeUid !== uid) return;

            console.error(
                "好友資料讀取失敗：",
                error
            );

            if (unsubscribeFriends) {

                unsubscribeFriends();

                unsubscribeFriends = null;

            }

            friends = [];

            $("friendsGrid").replaceChildren();

            $("friendsCount").textContent = "—";

            showMessage(

                error.code === "permission-denied"

                    ? "無法讀取好友資料，請確認 Firebase 安全規則。"

                    : "好友資料讀取失敗，請重新整理網頁。",

                true

            );

        }

    );

}
