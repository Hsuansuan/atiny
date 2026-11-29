
import { auth, db } from "./firebase-config.js";

import {
    EmailAuthProvider,
    reauthenticateWithCredential,
    updatePassword
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    doc,
    runTransaction,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";


// ==========================================
// ATEEZ 成員資料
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
// 初始化個人中心
// ==========================================

export function initProfileEditor({
    getProfile,
    applyTheme
}) {

    const $ = id => document.getElementById(id);

    const profileDialog = $("editProfileDialog");
    const passwordDialog = $("passwordDialog");

    let draft = null;
    let profileBusy = false;
    let passwordBusy = false;
    let avatarBusy = false;

    let avatarVersion = 0;


    // ======================================
    // 提示訊息
    // ======================================

    function showMessage(id, message = "", type = "") {

        const element = $(id);

        element.textContent = message;

        element.className =
            "auth-message" + (type ? ` ${type}` : "");

    }


    // ======================================
    // 顏色對比
    // ======================================

    function getContrastColor(hex) {

        const rgb = hex
            .slice(1)
            .match(/.{2}/g)
            .map(v => parseInt(v, 16) / 255);

        const linear = rgb.map(v =>
            v <= 0.04045
                ? v / 12.92
                : Math.pow((v + 0.055) / 1.055, 2.4)
        );

        const luminance =
            linear[0] * 0.2126 +
            linear[1] * 0.7152 +
            linear[2] * 0.0722;

        return luminance > 0.179
            ? "#000000"
            : "#FFFFFF";

    }


    // ======================================
    // 開啟個人資料編輯
    // ======================================

    function openProfileEditor() {

        const profile = getProfile();

        if (!profile || !auth.currentUser) return;

        draft = {

            uid: auth.currentUser.uid,

            originalNicknameKey: profile.nicknameKey,

            nickname: profile.nickname || "",

            color: /^#[0-9a-f]{6}$/i.test(profile.color)
                ? profile.color.toUpperCase()
                : "#A58BC5",

            avatar: profile.avatar || "",

            ranking: [
                ...(profile.memberRanking ||
                    members.map(m => m.id))
            ],

            bias: [...(profile.biasMembers || [])]

        };

        $("editNickname").value = draft.nickname;
        $("editAvatarInput").value = "";

        showMessage("editProfileMessage");

        renderAvatar();
        renderColors();
        renderRanking();

        applyTheme(draft.color);

        profileDialog.showModal();

    }

    $("editProfileButton").addEventListener(
        "click",
        openProfileEditor
    );


    // ======================================
    // 關閉與取消編輯
    // ======================================

    function cancelProfileEditor() {

        if (profileBusy) return;

        profileDialog.close();

    }

    $("closeProfileDialog").addEventListener(
        "click",
        cancelProfileEditor
    );

    $("cancelProfileEdit").addEventListener(
        "click",
        cancelProfileEditor
    );

    profileDialog.addEventListener("cancel", event => {

        if (profileBusy) {
            event.preventDefault();
        }

    });

    profileDialog.addEventListener("close", () => {

        avatarVersion++;

        avatarBusy = false;
        draft = null;

        $("editAvatarInput").value = "";

        const profile = getProfile();

        if (profile) {
            applyTheme(profile.color || "#A58BC5");
        }

    });


    // ======================================
    // 頭像預覽
    // ======================================

    function renderAvatar() {

        if (!draft) return;

        const container = $("editAvatarPreview");

        container.replaceChildren();

        if (
            draft.avatar &&
            /^data:image\/(jpeg|png|webp);base64,/.test(
                draft.avatar
            )
        ) {

            const image = document.createElement("img");

            image.src = draft.avatar;
            image.alt = "個人頭像";

            container.appendChild(image);

        } else {

            container.textContent =
                Array.from(draft.nickname)[0] || "♡";

        }

    }

    $("editNickname").addEventListener("input", event => {

        if (!draft) return;

        draft.nickname = event.target.value.trim();

        if (!draft.avatar) {
            renderAvatar();
        }

    });


    // ======================================
    // 頭像圖片壓縮
    // ======================================

    async function compressAvatar(file) {

        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!allowedTypes.includes(file.type)) {

            throw new Error(
                "請選擇 JPG、PNG 或 WebP 圖片"
            );

        }

        if (file.size > 5 * 1024 * 1024) {

            throw new Error("圖片不可超過 5MB");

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

                throw new Error("壓縮後的圖片仍然過大");

            }

            return result;

        } finally {

            URL.revokeObjectURL(url);

        }

    }


    // ======================================
    // 更換與移除頭像
    // ======================================

    $("editAvatarInput").addEventListener(
        "change",
        async event => {

            const file = event.target.files[0];

            if (!file || !draft || profileBusy) return;

            const version = ++avatarVersion;

            avatarBusy = true;

            $("saveProfileButton").disabled = true;

            showMessage(
                "editProfileMessage",
                "正在處理圖片..."
            );

            try {

                const result = await compressAvatar(file);

                if (!draft || version !== avatarVersion) {
                    return;
                }

                draft.avatar = result;

                renderAvatar();

                showMessage("editProfileMessage");

            } catch (error) {

                if (draft && version === avatarVersion) {

                    showMessage(
                        "editProfileMessage",
                        error.message,
                        "error"
                    );

                }

            } finally {

                if (version === avatarVersion) {

                    avatarBusy = false;

                    $("saveProfileButton").disabled =
                        profileBusy;

                }

            }

        }
    );

    $("editRemoveAvatar").addEventListener("click", () => {

        if (!draft || profileBusy) return;

        avatarVersion++;

        avatarBusy = false;

        draft.avatar = "";

        $("editAvatarInput").value = "";

        $("saveProfileButton").disabled = false;

        renderAvatar();

        showMessage("editProfileMessage");

    });


    // ======================================
    // 個人代表色
    // ======================================

    function selectColor(color) {

        if (!draft || profileBusy) return;

        draft.color = color.toUpperCase();

        applyTheme(draft.color);

        renderColors();

    }

    function renderColors() {

        const container = $("editColorPalette");

        container.replaceChildren();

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

            const selected = draft.color === color;

            button.setAttribute(
                "aria-pressed",
                String(selected)
            );

            if (selected) {

                button.classList.add("selected");

                button.textContent = "✓";

            }

            button.addEventListener("click", () => {

                selectColor(color);

            });

            container.appendChild(button);

        });

        $("editCustomColor").value = draft.color;

        $("editColorValue").textContent = draft.color;

    }

    $("editCustomColor").addEventListener(
        "input",
        event => selectColor(event.target.value)
    );


    // ======================================
    // 八位成員排序及自擔
    // ======================================

    function moveMember(index, direction) {

        if (!draft || profileBusy) return;

        const target = index + direction;

        if (target < 0 || target >= draft.ranking.length) {
            return;
        }

        [
            draft.ranking[index],
            draft.ranking[target]
        ] = [
            draft.ranking[target],
            draft.ranking[index]
        ];

        renderRanking();

    }

    function toggleBias(id) {

        if (!draft || profileBusy) return;

        if (draft.bias.includes(id)) {

            draft.bias = draft.bias.filter(
                memberId => memberId !== id
            );

        } else {

            draft.bias.push(id);

        }

        renderRanking();

    }

    function renderRanking() {

        const container = $("editMemberRanking");

        container.replaceChildren();

        draft.ranking.forEach((id, index) => {

            const member = members.find(m => m.id === id);

            if (!member) return;

            const selected = draft.bias.includes(id);

            const row = document.createElement("div");

            row.className =
                "member-row" + (selected ? " is-bias" : "");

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
                            ${index === draft.ranking.length - 1
                                ? "disabled"
                                : ""}>
                        ▼
                    </button>

                </div>

                <button type="button"
                        class="bias-button ${selected
                            ? "selected"
                            : ""}"
                        aria-label="${member.name} 自擔設定"
                        aria-pressed="${selected}">
                    ${selected ? "♥" : "♡"}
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

                    toggleBias(id);

                });

            container.appendChild(row);

        });

        const selectedNames = draft.ranking
            .filter(id => draft.bias.includes(id))
            .map(id => members.find(m => m.id === id).name);

        $("editBiasSummary").textContent =
            selectedNames.length
                ? `♥ 我的自擔：${selectedNames.join("、")}`
                : "尚未選擇自擔";

    }


    // ======================================
    // 檢查綽號
    // ======================================

    function validateNickname(name) {

        if (
            !name ||
            name.length > 30 ||
            name.includes("/") ||
            name === "." ||
            name === ".." ||
            /^__.*__$/.test(name)
        ) {

            throw new Error(
                "請輸入有效的綽號，最多30個字元，不可包含斜線"
            );

        }

    }


    // ======================================
    // 儲存個人資料
    // ======================================

    $("editProfileForm").addEventListener(
        "submit",
        async event => {

            event.preventDefault();

            if (!draft || profileBusy || avatarBusy) return;

            const user = auth.currentUser;

            if (!user || user.uid !== draft.uid) return;

            const nickname = $("editNickname").value.trim();

            const nicknameKey = nickname.toLowerCase();

            profileBusy = true;

            const controls = [
                ...profileDialog.querySelectorAll(
                    "button, input"
                )
            ];

            const previousStates = controls.map(
                element => element.disabled
            );

            controls.forEach(
                element => element.disabled = true
            );

            try {

                validateNickname(nickname);
                validateNickname(nicknameKey);

                showMessage(
                    "editProfileMessage",
                    "正在儲存個人資料..."
                );

                const userRef = doc(
                    db,
                    "users",
                    user.uid
                );

                const newNicknameRef = doc(
                    db,
                    "nicknames",
                    nicknameKey
                );

                const data = {

                    nickname: nickname,

                    nicknameKey: nicknameKey,

                    color: draft.color,

                    avatar: draft.avatar,

                    memberRanking: [...draft.ranking],

                    biasMembers: [...draft.bias]

                };

                await runTransaction(db, async transaction => {

                    const profileSnapshot =
                        await transaction.get(userRef);

                    if (!profileSnapshot.exists()) {

                        throw new Error("找不到個人資料");

                    }

                    const oldProfile = profileSnapshot.data();

                    const oldNicknameKey =
                        oldProfile.nicknameKey;

                    if (
                        oldNicknameKey !==
                        draft.originalNicknameKey
                    ) {

                        throw new Error(
                            "綽號已在其他裝置修改，請重新開啟編輯視窗"
                        );

                    }

                    // 綽號變更時檢查是否重複

                    if (oldNicknameKey !== nicknameKey) {

                        const oldNicknameRef = doc(
                            db,
                            "nicknames",
                            oldNicknameKey
                        );

                        const newNicknameSnapshot =
                            await transaction.get(newNicknameRef);

                        const oldNicknameSnapshot =
                            await transaction.get(oldNicknameRef);

                        if (newNicknameSnapshot.exists()) {

                            throw new Error(
                                "這個綽號已經被使用，請更換綽號"
                            );

                        }

                        if (
                            !oldNicknameSnapshot.exists() ||
                            oldNicknameSnapshot.data().uid !== user.uid
                        ) {

                            throw new Error("原綽號資料異常");

                        }

                        // 建立新的綽號登記

                        transaction.set(newNicknameRef, {

                            uid: user.uid,

                            loginEmail: user.email

                        });

                        // 刪除舊綽號登記

                        transaction.delete(oldNicknameRef);

                    }

                    // 更新個人資料，保留原本的建立時間

                    transaction.update(userRef, {

                        ...data,

                        updatedAt: serverTimestamp()

                    });

                });

                profileBusy = false;

                profileDialog.close();

                applyTheme(data.color);

                alert("個人資料修改成功！");

            } catch (error) {

                console.error(error);

                showMessage(
                    "editProfileMessage",
                    error.code === "permission-denied"
                        ? "資料庫權限不足，請確認安全規則"
                        : error.message || "儲存失敗",
                    "error"
                );

            } finally {

                profileBusy = false;

                controls.forEach((element, index) => {

                    element.disabled = previousStates[index];

                });

            }

        }
    );


    // ======================================
    // 修改密碼視窗
    // ======================================

    function resetPasswordForm() {

        $("changePasswordForm").reset();

        passwordDialog
            .querySelectorAll("input")
            .forEach(input => {

                input.type = "password";

            });

        passwordDialog
            .querySelectorAll(".password-toggle")
            .forEach(button => {

                button.textContent = "顯示";

            });

        showMessage("passwordMessage");

    }

    $("changePasswordButton").addEventListener(
        "click",
        () => {

            resetPasswordForm();

            passwordDialog.showModal();

        }
    );

    function closePasswordEditor() {

        if (!passwordBusy) {
            passwordDialog.close();
        }

    }

    $("closePasswordDialog").addEventListener(
        "click",
        closePasswordEditor
    );

    $("cancelPasswordEdit").addEventListener(
        "click",
        closePasswordEditor
    );

    passwordDialog.addEventListener("cancel", event => {

        if (passwordBusy) {
            event.preventDefault();
        }

    });

    passwordDialog.addEventListener(
        "close",
        resetPasswordForm
    );


    // ======================================
    // 密碼顯示／隱藏
    // ======================================

    passwordDialog
        .querySelectorAll("[data-password-target]")
        .forEach(button => {

            button.addEventListener("click", () => {

                const input = $(
                    button.dataset.passwordTarget
                );

                const visible = input.type === "password";

                input.type = visible
                    ? "text"
                    : "password";

                button.textContent = visible
                    ? "隱藏"
                    : "顯示";

            });

        });


    // ======================================
    // 正式修改密碼
    // ======================================

    $("changePasswordForm").addEventListener(
        "submit",
        async event => {

            event.preventDefault();

            if (passwordBusy) return;

            const user = auth.currentUser;

            if (!user || !user.email) return;

            const oldPassword = $("oldPassword").value;

            const newPassword = $("newPassword").value;

            const confirmPassword =
                $("confirmNewPassword").value;

            if (newPassword.length < 6) {

                showMessage(
                    "passwordMessage",
                    "新密碼至少需要6個字元",
                    "error"
                );

                return;

            }

            if (newPassword !== confirmPassword) {

                showMessage(
                    "passwordMessage",
                    "兩次輸入的新密碼不一致",
                    "error"
                );

                return;

            }

            if (oldPassword === newPassword) {

                showMessage(
                    "passwordMessage",
                    "新密碼不可與原本的密碼相同",
                    "error"
                );

                return;

            }

            passwordBusy = true;

            const controls = [
                ...passwordDialog.querySelectorAll(
                    "button, input"
                )
            ];

            controls.forEach(
                element => element.disabled = true
            );

            try {

                showMessage(
                    "passwordMessage",
                    "正在驗證及修改密碼..."
                );

                // 驗證原本的密碼

                const credential =
                    EmailAuthProvider.credential(
                        user.email,
                        oldPassword
                    );

                await reauthenticateWithCredential(
                    user,
                    credential
                );

                // 設定新密碼

                await updatePassword(
                    user,
                    newPassword
                );

                passwordBusy = false;

                passwordDialog.close();

                alert(
                    "密碼修改成功！下次請使用新密碼登入。"
                );

            } catch (error) {

                console.error(error);

                const messages = {

                    "auth/wrong-password":
                        "原本的密碼不正確",

                    "auth/invalid-credential":
                        "原本的密碼不正確",

                    "auth/invalid-login-credentials":
                        "原本的密碼不正確",

                    "auth/weak-password":
                        "新密碼強度不足",

                    "auth/too-many-requests":
                        "操作次數過多，請稍後再試",

                    "auth/network-request-failed":
                        "網路連線失敗"

                };

                showMessage(
                    "passwordMessage",
                    messages[error.code] ||
                    error.message ||
                    "密碼修改失敗",
                    "error"
                );

            } finally {

                passwordBusy = false;

                controls.forEach(
                    element => element.disabled = false
                );

            }

        }
    );

}
