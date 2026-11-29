
// ======================================================
// 梯子拉霸機 ATINY-SLOT
// Firebase 連線設定
// ======================================================

// Firebase SDK
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";


// ======================================================
// Firebase 專案設定
// ======================================================

const firebaseConfig = {
    apiKey: "AIzaSyAM-k6r4tNAx7eNYzZSW45kdtbzER3pDwM",
    authDomain: "atiny-slot.firebaseapp.com",
    projectId: "atiny-slot",
    storageBucket: "atiny-slot.firebasestorage.app",
    messagingSenderId: "343668901737",
    appId: "1:343668901737:web:f7769186ddc725f40d5ff8"
};


// ======================================================
// 初始化 Firebase
// ======================================================

const app = initializeApp(firebaseConfig);


// ======================================================
// 初始化會員驗證及資料庫
// ======================================================

const auth = getAuth(app);
const db = getFirestore(app);


// ======================================================
// 匯出 Firebase 服務
// ======================================================

export { app, auth, db };

console.log("梯子拉霸機 Firebase 初始化完成");
