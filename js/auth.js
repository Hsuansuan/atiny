// ==========================================
// 梯子拉霸機 ATINY-SLOT
// 登入、註冊及個人化設定
// ==========================================


// ==========================================
// 取得 HTML 元件
// ==========================================

import { auth, db } from "./firebase-config.js";

import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    onAuthStateChanged,
    deleteUser,
    signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    doc,
    getDocFromServer,
    runTransaction,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const loginTab = document.getElementById("loginTab");
const registerTab = document.getElementById("registerTab");

const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const profileForm = document.getElementById("profileForm");

const authMessage = document.getElementById("authMessage");

const avatarInput = document.getElementById("avatarInput");
const avatarPreview = document.getElementById("avatarPreview");
const removeAvatar = document.getElementById("removeAvatar");

const colorPalette = document.getElementById("colorPalette");
const customColor = document.getElementById("customColor");
const colorValue = document.getElementById("colorValue");

const memberRanking = document.getElementById("memberRanking");
const biasSummary = document.getElementById("biasSummary");


// ==========================================
// ATEEZ 八位成員資料
// ==========================================

const members = [
    { id: "hongjoong", name: "HONGJOONG", korean: "홍중" },
    { id: "seonghwa", name: "SEONGHWA", korean: "성화" },
    { id: "yunho", name: "YUNHO", korean: "윤호" },
    { id: "yeosang", name: "YEOSANG", korean: "여상" },
    { id: "san", name: "SAN", korean: "산" },
    { id: "mingi", name: "MINGI", korean: "민기" },
    { id: "wooyoung", name: "WOOYOUNG", korean: "우영" },
    { id: "jongho", name: "JONGHO", korean: "종호" }
];

let ranking = members.map(member => member.id);

let biasMembers = [];

let selectedColor = "#A58BC5";

let avatarData = null;


// ==========================================
// 預設代表色色票
// ==========================================

const colors = [
    "#D99BAF",
    "#D9AC83",
    "#D3BE73",
    "#8DB49B",
    "#83B5D0",
    "#A58BC5",

    "#C85C6B",
    "#DD8A55",
    "#A6AC66",
    "#4D968A",
    "#4D80B7",
    "#7760A5",

    "#F2BCD5",
    "#F3D9AF",
    "#B9D8C0",
    "#BCD3EF",
    "#858585",
    "#454545"
];


// ==========================================
// 顯示提示訊息
// ==========================================

function showMessage(message = "", type = "") {

    authMessage.textContent = message;

    authMessage.className = "auth-message";

    if (type) {
        authMessage.classList.add(type);
    }

}


// ==========================================
// 切換頁面
// ==========================================

function showPage(page) {

    loginForm.hidden = page !== "login";
    registerForm.hidden = page !== "register";
    profileForm.hidden = page !== "profile";

    loginTab.classList.toggle(
        "active",
        page === "login"
    );

    registerTab.classList.toggle(
        "active",
        page !== "login"
    );

    showMessage();

}

loginTab.addEventListener("click", () => {
    showPage("login");
});

registerTab.addEventListener("click", () => {
    showPage("register");
});

document.getElementById("backToRegister")
    .addEventListener("click", () => {

        showPage("register");

    });


// ==========================================
// 顯示及隱藏密碼
// ==========================================

document.querySelectorAll(".password-toggle")
    .forEach(button => {

        button.addEventListener("click", () => {

            const input = document.getElementById(
                button.dataset.target
            );

            const showPassword =
                input.type === "password";

            input.type = showPassword
                ? "text"
                : "password";

            button.textContent = showPassword
                ? "隱藏"
                : "顯示";

        });

    });


// ==========================================
// 註冊表單檢查
// ==========================================

registerForm.addEventListener("submit", event => {

    event.preventDefault();

    const nickname = document
        .getElementById("registerNickname")
        .value.trim();

    const password = document
        .getElementById("registerPassword")
        .value;

    const confirmPassword = document
        .getElementById("confirmPassword")
        .value;

    if (!nickname) {

        showMessage("請輸入綽號", "error");
        return;

    }

    if (password.length < 6) {

        showMessage(
            "密碼至少需要 6 個字元",
            "error"
        );

        return;

    }

    if (password !== confirmPassword) {

        showMessage(
            "兩次輸入的密碼不一致",
            "error"
        );

        return;

    }

    updateAvatar();

    showPage("profile");

});


// ==========================================
// 個人頭像預覽
// ==========================================

avatarInput.addEventListener("change", event => {

    const file = event.target.files[0];

    if (!file) return;

    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {

        showMessage(
            "請選擇 JPG、PNG 或 WebP 圖片",
            "error"
        );

        return;

    }

    if (file.size > 5 * 1024 * 1024) {

        showMessage(
            "圖片大小不可超過 5MB",
            "error"
        );

        return;

    }

    const reader = new FileReader();

    reader.onload = () => {

        avatarData = reader.result;

        updateAvatar();
        showMessage();

    };

    reader.onerror = () => {

        showMessage(
            "圖片讀取失敗，請重新選擇",
            "error"
        );

    };

    reader.readAsDataURL(file);

});

removeAvatar.addEventListener("click", () => {

    avatarData = null;
    avatarInput.value = "";

    updateAvatar();

});

function updateAvatar() {

    avatarPreview.replaceChildren();

    if (avatarData) {

        const image = document.createElement("img");

        image.src = avatarData;
        image.alt = "個人頭像預覽";

        avatarPreview.appendChild(image);

    } else {

        const nickname = document
            .getElementById("registerNickname")
            .value.trim();

        avatarPreview.textContent =
            Array.from(nickname)[0] || "♡";

    }

}


// ==========================================
// 自動計算黑白文字對比
// ==========================================

function getContrastColor(hex) {

    const values = hex
        .replace("#", "")
        .match(/.{2}/g)
        .map(value => parseInt(value, 16) / 255);

    const rgb = values.map(value =>
        value <= 0.04045
            ? value / 12.92
            : Math.pow((value + 0.055) / 1.055, 2.4)
    );

    const luminance =
        rgb[0] * 0.2126 +
        rgb[1] * 0.7152 +
        rgb[2] * 0.0722;

    return luminance > 0.179
        ? "#000000"
        : "#FFFFFF";

}


// ==========================================
// 個人代表色設定
// ==========================================

function applyColor(color) {

    selectedColor = color.toUpperCase();

    document.documentElement.style.setProperty(
        "--accent",
        selectedColor
    );

    document.documentElement.style.setProperty(
        "--accent-soft",
        selectedColor + "25"
    );

    document.documentElement.style.setProperty(
        "--accent-text",
        getContrastColor(selectedColor)
    );

    customColor.value = selectedColor;

    colorValue.textContent = selectedColor;

    renderColors();

}

function renderColors() {

    colorPalette.replaceChildren();

    colors.forEach(color => {

        const button = document.createElement("button");

        button.type = "button";
        button.className = "color-option";

        button.style.backgroundColor = color;
        button.style.color = getContrastColor(color);

        button.setAttribute(
            "aria-label",
            `選擇代表色 ${color}`
        );

        const isSelected = selectedColor === color;

        button.setAttribute(
            "aria-pressed",
            String(isSelected)
        );

        if (isSelected) {

            button.classList.add("selected");
            button.textContent = "✓";

        }

        button.addEventListener("click", () => {

            applyColor(color);

        });

        colorPalette.appendChild(button);

    });

}

customColor.addEventListener("input", event => {

    applyColor(event.target.value);

});


// ==========================================
// 成員排序
// ==========================================

function moveMember(index, direction) {

    const targetIndex = index + direction;

    if (
        targetIndex < 0 ||
        targetIndex >= ranking.length
    ) {
        return;
    }

    [
        ranking[index],
        ranking[targetIndex]
    ] = [
        ranking[targetIndex],
        ranking[index]
    ];

    renderRanking();

}


// ==========================================
// 自擔愛心
// ==========================================

function toggleBias(memberId) {

    if (biasMembers.includes(memberId)) {

        biasMembers = biasMembers.filter(
            id => id !== memberId
        );

    } else {

        biasMembers.push(memberId);

    }

    renderRanking();

}


// ==========================================
// 更新成員排序介面
// ==========================================

function renderRanking() {

    memberRanking.replaceChildren();

    ranking.forEach((memberId, index) => {

        const member = members.find(
            item => item.id === memberId
        );

        const isBias =
            biasMembers.includes(memberId);

        const row = document.createElement("div");

        row.className = "member-row";

        if (isBias) {
            row.classList.add("is-bias");
        }

        row.innerHTML = `

            <div class="member-rank">
                ${index + 1}
            </div>

            <div class="member-avatar">
                ${member.name[0]}
            </div>

            <div class="member-name">

                <strong>${member.name}</strong>

                <span>${member.korean}</span>

            </div>

            <div class="rank-controls">

                <button type="button"
                        class="rank-button up-button"
                        aria-label="${member.name} 向上移動"
                        ${index === 0 ? "disabled" : ""}>
                    ▲
                </button>

                <button type="button"
                        class="rank-button down-button"
                        aria-label="${member.name} 向下移動"
                        ${index === ranking.length - 1
                            ? "disabled"
                            : ""}>
                    ▼
                </button>

            </div>

            <button type="button"
                    class="bias-button ${isBias
                        ? "selected"
                        : ""}"
                    aria-label="設定 ${member.name} 為自擔"
                    aria-pressed="${isBias}">
                ${isBias ? "♥" : "♡"}
            </button>

        `;

        row.querySelector(".up-button")
            .addEventListener("click", () => {

                moveMember(index, -1);

            });

        row.querySelector(".down-button")
            .addEventListener("click", () => {

                moveMember(index, 1);

            });

        row.querySelector(".bias-button")
            .addEventListener("click", () => {

                toggleBias(memberId);

            });

        memberRanking.appendChild(row);

    });

    updateBiasSummary();

}


// ==========================================
// 更新自擔名單
// ==========================================

function updateBiasSummary() {

    const selected = ranking
        .filter(id => biasMembers.includes(id))
        .map(id => members.find(
            member => member.id === id
        ).name);

    if (selected.length === 0) {

        biasSummary.textContent =
            "尚未選擇自擔";

    } else {

        biasSummary.textContent =
            `♥ 我的自擔：${selected.join("、")}`;

    }

}


// ==========================================

// ==========================================
// 正式會員系統
// ==========================================

let authBusy = false;


// ==========================================
// 綽號處理
// ==========================================

function getNicknameKey(nickname) {

    return nickname.trim().toLowerCase();

}

function checkNickname(nickname) {

    if (
        !nickname ||
        nickname.length > 30 ||
        nickname.includes("/") ||
        nickname === "." ||
        nickname === ".." ||
        /^__.*__$/.test(nickname)
    ) {
        throw new Error(
            "請輸入有效的綽號，最多30個字元，不可包含斜線。"
        );
    }

}


// ==========================================
// 建立內部登入識別帳號
// ==========================================

function createLoginEmail() {

    const id = crypto.randomUUID();

    return `${id}@atiny-slot.invalid`;

}


// ==========================================
// 表單處理狀態
// ==========================================

function setBusy(busy) {

    authBusy = busy;

    document.querySelectorAll(
        ".auth-form button[type='submit'], " +
        "#loginTab, #registerTab, #backToRegister"
    ).forEach(button => {

        button.disabled = busy;

    });

}


// ==========================================
// 壓縮頭像
// ==========================================

async function compressAvatar(data) {

    if (!data) return "";

    const image = new Image();

    await new Promise((resolve, reject) => {

        image.onload = resolve;
        image.onerror = reject;
        image.src = data;

    });

    const canvas = document.createElement("canvas");

    canvas.width = 256;
    canvas.height = 256;

    const ctx = canvas.getContext("2d");

    const size = Math.min(
        image.width,
        image.height
    );

    const x = (image.width - size) / 2;
    const y = (image.height - size) / 2;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, 256, 256);

    ctx.drawImage(
        image,
        x, y, size, size,
        0, 0, 256, 256
    );

    const result = canvas.toDataURL(
        "image/jpeg",
        0.8
    );

    if (result.length > 200000) {

        throw new Error("頭像檔案過大");

    }

    return result;

}


// ==========================================
// Firebase 錯誤訊息
// ==========================================

function getErrorMessage(error) {

    const errors = {

        "auth/invalid-credential":
            "綽號或密碼錯誤",

        "auth/wrong-password":
            "綽號或密碼錯誤",

        "auth/user-not-found":
            "綽號或密碼錯誤",

        "auth/weak-password":
            "密碼強度不足",

        "auth/too-many-requests":
            "操作次數過多，請稍後再試",

        "auth/network-request-failed":
            "網路連線失敗，請重新確認",

        "auth/email-already-in-use":
            "帳號建立失敗，請重新嘗試",

        "permission-denied":
            "資料庫權限不足，請確認安全規則",

        "unavailable":
            "暫時無法連線至資料庫"

    };

    return errors[error.code] ||
           error.message ||
           "系統發生錯誤";

}


// ==========================================
// 正式建立帳號
// ==========================================

profileForm.addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        if (authBusy) return;

        setBusy(true);

        let createdUser = null;
        let profileSaved = false;

        try {

            showMessage("正在建立帳號...");

            const nickname = document
                .getElementById("registerNickname")
                .value.trim();

            const password = document
                .getElementById("registerPassword")
                .value;

            const confirmPassword = document
                .getElementById("confirmPassword")
                .value;

            checkNickname(nickname);

            if (password.length < 6) {

                throw new Error(
                    "密碼至少需要6個字元"
                );

            }

            if (password !== confirmPassword) {

                throw new Error(
                    "兩次輸入的密碼不一致"
                );

            }

            const nicknameKey =
                getNicknameKey(nickname);

            checkNickname(nicknameKey);

            const nicknameRef = doc(
                db,
                "nicknames",
                nicknameKey
            );

            const nicknameSnap =
                await getDocFromServer(nicknameRef);

            if (nicknameSnap.exists()) {

                throw new Error(
                    "這個綽號已經被使用，請更換綽號"
                );

            }


            // 壓縮個人頭像

            const compressedAvatar =
                await compressAvatar(avatarData);


            // 建立內部登入帳號

            const loginEmail = createLoginEmail();

            const credential =
                await createUserWithEmailAndPassword(
                    auth,
                    loginEmail,
                    password
                );

            createdUser = credential.user;

            const uid = createdUser.uid;

            const userRef = doc(
                db,
                "users",
                uid
            );


            // 同時建立綽號及個人資料

            await runTransaction(db, async transaction => {

                const existingNickname =
                    await transaction.get(nicknameRef);

                if (existingNickname.exists()) {

                    throw new Error(
                        "這個綽號已經被使用，請更換綽號"
                    );

                }

                transaction.set(nicknameRef, {

                    uid: uid,
                    loginEmail: loginEmail

                });

                transaction.set(userRef, {

                    nickname: nickname,

                    nicknameKey: nicknameKey,

                    color: selectedColor,

                    avatar: compressedAvatar,

                    memberRanking: [...ranking],

                    biasMembers: [...biasMembers],

                    createdAt: serverTimestamp(),

                    updatedAt: serverTimestamp()

                });

            });

            profileSaved = true;

            showMessage(
                "帳號建立成功！",
                "success"
            );

            window.location.replace(
                "dashboard.html"
            );

        } catch (error) {

            console.error(error);

            // 如果個人檔案未成功建立，
            // 確認後清除不完整的驗證帳號

            if (createdUser && !profileSaved) {

                try {

                    const profileSnapshot =
                        await getDocFromServer(
                            doc(db, "users", createdUser.uid)
                        );

                    if (!profileSnapshot.exists()) {

                        await deleteUser(createdUser);

                    } else {

                        window.location.replace(
                            "dashboard.html"
                        );

                        return;

                    }

                } catch (cleanupError) {

                    console.error(
                        "帳號清理失敗：",
                        cleanupError
                    );

                }

                await signOut(auth).catch(console.error);

            }

            showMessage(
                getErrorMessage(error),
                "error"
            );

        } finally {

            setBusy(false);

        }

    }
);


// ==========================================
// 正式登入
// ==========================================

loginForm.addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        if (authBusy) return;

        setBusy(true);

        try {

            showMessage("正在登入...");

            const nickname = document
                .getElementById("loginNickname")
                .value.trim();

            const password = document
                .getElementById("loginPassword")
                .value;

            checkNickname(nickname);

            const nicknameKey =
                getNicknameKey(nickname);

            checkNickname(nicknameKey);

            const nicknameSnap =
                await getDocFromServer(
                    doc(db, "nicknames", nicknameKey)
                );

            if (!nicknameSnap.exists()) {

                throw new Error(
                    "綽號或密碼錯誤"
                );

            }

            const nicknameData =
                nicknameSnap.data();

            const credential =
                await signInWithEmailAndPassword(
                    auth,
                    nicknameData.loginEmail,
                    password
                );

            const profile =
                await getDocFromServer(
                    doc(db, "users", credential.user.uid)
                );

            if (!profile.exists()) {

                throw new Error(
                    "個人資料尚未建立完成"
                );

            }

            showMessage(
                "登入成功！",
                "success"
            );

            window.location.replace(
                "dashboard.html"
            );

        } catch (error) {

            console.error(error);

            if (auth.currentUser) {

                await signOut(auth).catch(console.error);

            }

            showMessage(
                getErrorMessage(error),
                "error"
            );

        } finally {

            setBusy(false);

        }

    }
);


// ==========================================
// 檢查是否已經登入
// ==========================================

onAuthStateChanged(auth, async user => {

    if (authBusy || !user) return;

    try {

        const snapshot =
            await getDocFromServer(
                doc(db, "users", user.uid)
            );

        if (authBusy ||
            auth.currentUser?.uid !== user.uid) {
            return;
        }

        if (snapshot.exists()) {

            window.location.replace(
                "dashboard.html"
            );

        } else {

            await signOut(auth);

        }

    } catch (error) {

        console.error(error);

        showMessage(
            "無法讀取會員資料，請檢查網路",
            "error"
        );

    }

});


// ==========================================
// 初始化網頁
// ==========================================

applyColor(selectedColor);

renderRanking();

showPage("login");
