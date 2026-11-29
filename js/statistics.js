
// ==========================================
// STEP 19 記帳統計分析
// ==========================================


// ==========================================
// 圖表配色
// ==========================================

const chartColors = [

    "#AA93CB",
    "#D7A1B5",
    "#97B9D3",
    "#9EBCA7",
    "#DFC49F",
    "#B4A7D6",
    "#E0B0A8",
    "#83BDBB",
    "#C6C99E",
    "#9CA8C3",
    "#D3AED0",
    "#B8ACA1"

];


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

    return (
        cents < 0 ? "-" : ""
    ) + "$" + (

        Math.abs(cents) / 100

    ).toLocaleString("zh-TW", {

        maximumFractionDigits: 2

    });

}

function sum(values) {

    return values.reduce(

        (total, value) => total + value,

        0

    );

}

function validColor(color) {

    return typeof color === "string" &&

        /^#[0-9a-fA-F]{6}$/.test(color);

}

function getColor(index) {

    if (index < chartColors.length) {

        return chartColors[index];

    }

    return `hsl(${index * 137.508 % 360}, 45%, 67%)`;

}

function validRecords(records) {

    if (!Array.isArray(records)) {

        return [];

    }

    return records.filter(record =>

        record &&

        ["expense", "income"].includes(
            record.type
        ) &&

        Number.isSafeInteger(
            record.amountTwdCents
        ) &&

        record.amountTwdCents > 0 &&

        typeof record.date === "string"

    );

}

function createCard(title, fullWidth = false) {

    const card = element(

        "section",

        "statistics-card" +

        (fullWidth ? " full-width" : "")

    );

    card.appendChild(

        element("h3", "", title)

    );

    return card;

}

function showEmpty(card, message) {

    card.appendChild(

        element(

            "p",

            "statistics-empty",

            message

        )

    );

}


// ==========================================
// 計算收入及支出
// ==========================================

function calculateTotals(records) {

    let income = 0;

    let expense = 0;

    records.forEach(record => {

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
// 依照分類加總
// ==========================================

function calculateCategories(records, type) {

    const categories = new Map();

    records

        .filter(record => record.type === type)

        .forEach(record => {

            const name =
                record.category || "其他";

            const oldValue =
                categories.get(name) || 0;

            categories.set(

                name,

                oldValue + record.amountTwdCents

            );

        });

    return [...categories.entries()]

        .sort((a, b) => b[1] - a[1])

        .map(([name, cents], index) => ({

            name,

            cents,

            color: getColor(index)

        }));

}


// ==========================================
// 統計摘要
// ==========================================

function renderMetrics(root, records) {

    const expenses = records.filter(

        record => record.type === "expense"

    );

    const incomes = records.filter(

        record => record.type === "income"

    );

    const totals = calculateTotals(records);

    const largest = expenses.reduce(

        (best, record) =>

            !best ||

            record.amountTwdCents >
            best.amountTwdCents

                ? record

                : best,

        null

    );

    const average = expenses.length

        ? Math.round(
            totals.expense / expenses.length
        )

        : 0;

    const data = [

        {

            label: "帳目筆數",

            value: `${records.length} 筆`,

            note:

                `${expenses.length} 筆支出・` +

                `${incomes.length} 筆收入`

        },

        {

            label: "平均單筆支出",

            value: money(average),

            note: "所選期間內"

        },

        {

            label: "單筆最高支出",

            value: money(
                largest?.amountTwdCents || 0
            ),

            note: largest?.name || "尚無支出"

        }

    ];

    const grid = element(

        "div",

        "statistics-metrics"

    );

    data.forEach(item => {

        const card = element(

            "div",

            "statistics-metric"

        );

        card.append(

            element("p", "", item.label),

            element("strong", "", item.value),

            element("small", "", item.note)

        );

        grid.appendChild(card);

    });

    root.appendChild(grid);

}


// ==========================================
// 環形分類圖
// ==========================================

function renderDonut(root, data, type) {

    const isExpense = type === "expense";

    const card = createCard(

        isExpense

            ? "支出分類占比"

            : "收入分類占比"

    );

    const total = sum(

        data.map(item => item.cents)

    );

    if (!total) {

        showEmpty(

            card,

            isExpense

                ? "所選期間沒有支出資料"

                : "所選期間沒有收入資料"

        );

        root.appendChild(card);

        return;

    }

    const container = element(

        "div",

        "statistics-donut-container"

    );

    const donut = element(

        "div",

        "statistics-donut"

    );

    let currentAngle = 0;

    const stops = data.map((item, index) => {

        const start = currentAngle;

        currentAngle +=

            item.cents / total * 360;

        const end = index === data.length - 1

            ? 360

            : currentAngle;

        return `${item.color} ${start}deg ${end}deg`;

    });

    donut.style.background =

        `conic-gradient(${stops.join(",")})`;

    donut.setAttribute("role", "img");

    donut.setAttribute(

        "aria-label",

        data.map(item =>

            `${item.name}，` +

            `${(item.cents / total * 100).toFixed(1)}%`

        ).join("；")

    );

    const hole = element(

        "div",

        "statistics-donut-hole"

    );

    hole.append(

        element(

            "span",

            "",

            isExpense ? "總支出" : "總收入"

        ),

        element(

            "strong",

            isExpense

                ? "amount-expense"

                : "amount-income",

            money(total)

        )

    );

    donut.appendChild(hole);

    container.appendChild(donut);

    card.appendChild(container);


    // 分類說明

    const legend = element(

        "div",

        "statistics-legend"

    );

    data.forEach(item => {

        const row = element(

            "div",

            "statistics-legend-row"

        );

        const dot = element(

            "span",

            "statistics-legend-dot"

        );

        dot.style.background = item.color;

        const percent =

            (item.cents / total * 100)

                .toFixed(1) + "%";

        row.append(

            dot,

            element(

                "span",

                "statistics-legend-name",

                item.name

            ),

            element(

                "span",

                "statistics-legend-percent",

                percent

            ),

            element(

                "strong",

                "statistics-legend-amount",

                money(item.cents)

            )

        );

        legend.appendChild(row);

    });

    card.appendChild(legend);

    root.appendChild(card);

}


// ==========================================
// 取得近六個月份
// ==========================================

function getSixMonths(anchorMonth = "") {

    let anchor = new Date();

    if (/^\d{4}-\d{2}$/.test(anchorMonth)) {

        const [year, month] =
            anchorMonth.split("-").map(Number);

        if (month >= 1 && month <= 12) {

            anchor = new Date(year, month - 1, 1);

        }

    }

    const months = [];

    for (let i = 5; i >= 0; i--) {

        const date = new Date(

            anchor.getFullYear(),

            anchor.getMonth() - i,

            1

        );

        const year = date.getFullYear();

        const month = date.getMonth() + 1;

        months.push({

            key:

                year + "-" +

                String(month).padStart(2, "0"),

            label: month + "月",

            fullLabel: year + "年" + month + "月"

        });

    }

    return months;

}


// ==========================================
// 計算每月收支
// ==========================================

function getMonthlyTotals(records, anchorMonth) {

    return getSixMonths(anchorMonth)

        .map(month => {

            const list = records.filter(

                record => record.date.startsWith(

                    month.key + "-"

                )

            );

            return {

                ...month,

                ...calculateTotals(list)

            };

        });

}


// ==========================================
// Y 軸金額格式
// ==========================================

function axisMoney(cents) {

    const amount = cents / 100;

    if (amount >= 1000000) {

        return "$" +

            Number(
                (amount / 1000000).toFixed(1)
            ) + "M";

    }

    if (amount >= 10000) {

        return "$" +

            Number(
                (amount / 1000).toFixed(1)
            ) + "K";

    }

    return money(cents);

}

function getChartMaximum(maximum) {

    if (maximum <= 0) {

        return 10000;

    }

    const power = Math.pow(

        10,

        Math.floor(Math.log10(maximum))

    );

    const step = power / 2;

    return Math.ceil(

        maximum / step

    ) * step;

}


// ==========================================
// 近六個月收支趨勢
// ==========================================

function renderMonthlyTrend(
    root,
    allRecords,
    anchorMonth
) {

    const card = createCard(

        "近六個月收支趨勢",

        true

    );

    const monthly = getMonthlyTotals(

        allRecords,

        anchorMonth

    );

    const maximum = Math.max(

        ...monthly.flatMap(item => [

            item.income,

            item.expense

        ]),

        0

    );

    const chartMaximum = getChartMaximum(
        maximum
    );


    // 圖例

    const legend = element(

        "div",

        "statistics-trend-legend"

    );

    [

        ["支出", "var(--accent)"],

        ["收入", "#91B49D"]

    ].forEach(([name, color]) => {

        const key = element(

            "div",

            "statistics-trend-key"

        );

        const dot = element(

            "span",

            "statistics-legend-dot"

        );

        dot.style.background = color;

        key.append(

            dot,

            element("span", "", name)

        );

        legend.appendChild(key);

    });

    card.appendChild(legend);


    // 圖表主體

    const scroll = element(

        "div",

        "statistics-trend-scroll"

    );

    const chart = element(

        "div",

        "statistics-trend-chart"

    );

    const axis = element(

        "div",

        "statistics-axis"

    );

    for (let i = 4; i >= 0; i--) {

        axis.appendChild(

            element(

                "span",

                "",

                axisMoney(chartMaximum * i / 4)

            )

        );

    }

    const main = element(

        "div",

        "statistics-trend-main"

    );

    const plot = element(

        "div",

        "statistics-trend-plot"

    );

    const labels = element(

        "div",

        "statistics-month-labels"

    );

    monthly.forEach(month => {

        const column = element(

            "div",

            "statistics-month-column"

        );

        [

            ["expense", month.expense, "支出"],

            ["income", month.income, "收入"]

        ].forEach(([type, cents, label]) => {

            const bar = element(

                "div",

                "statistics-bar " +

                "statistics-bar-" + type

            );

            bar.style.height =

                (cents / chartMaximum * 100) + "%";

            bar.title =

                month.fullLabel + " " +

                label + "：" + money(cents);

            column.appendChild(bar);

        });

        plot.appendChild(column);

        labels.appendChild(

            element("span", "", month.label)

        );

    });

    main.append(plot, labels);

    chart.append(axis, main);

    scroll.appendChild(chart);

    card.appendChild(scroll);


    // 每月收支明細

    const details = element(

        "details",

        "statistics-month-detail"

    );

    details.appendChild(

        element("summary", "", "查看每月收支明細")

    );

    const table = element("table");

    const head = element("thead");

    const headRow = element("tr");

    ["月份", "收入", "支出", "差額"]

        .forEach(label => {

            headRow.appendChild(

                element("th", "", label)

            );

        });

    head.appendChild(headRow);

    table.appendChild(head);

    const body = element("tbody");

    monthly.forEach(month => {

        const row = element("tr");

        row.append(

            element("td", "", month.key),

            element(

                "td",

                "amount-income",

                money(month.income)

            ),

            element(

                "td",

                "amount-expense",

                money(month.expense)

            ),

            element(

                "td",

                month.net < 0

                    ? "amount-expense"

                    : month.net > 0

                        ? "amount-income"

                        : "",

                money(month.net)

            )

        );

        body.appendChild(row);

    });

    table.appendChild(body);

    details.appendChild(table);

    card.appendChild(details);

    root.appendChild(card);

}


// ==========================================
// 金額排行長條圖
// ==========================================

function renderRanking(
    root,
    title,
    data,
    fullWidth = true
) {

    const card = createCard(title, fullWidth);

    const sorted = [...data]

        .filter(item => item.cents > 0)

        .sort((a, b) => b.cents - a.cents);

    if (!sorted.length) {

        showEmpty(card, "目前沒有統計資料");

        root.appendChild(card);

        return;

    }

    const maximum = sorted[0].cents;

    const list = element(

        "div",

        "statistics-ranking"

    );

    sorted.forEach((item, index) => {

        const row = element(

            "div",

            "statistics-ranking-row"

        );

        const number = element(

            "span",

            "statistics-ranking-number",

            String(index + 1)

        );

        const content = element(

            "div",

            "statistics-ranking-content"

        );

        const label = element(

            "div",

            "statistics-ranking-label"

        );

        label.append(

            element("span", "", item.name),

            element("strong", "", money(item.cents))

        );

        const track = element(

            "div",

            "statistics-ranking-track"

        );

        const fill = element(

            "div",

            "statistics-ranking-fill"

        );

        fill.style.width =

            item.cents / maximum * 100 + "%";

        fill.style.background =

            item.color || "var(--accent)";

        track.appendChild(fill);

        content.append(label, track);

        row.append(number, content);

        list.appendChild(row);

    });

    card.appendChild(list);

    root.appendChild(card);

}


// ==========================================
// 團體成員消費統計
// ==========================================

function calculateMemberStats(records, friends) {

    const members = new Map();

    friends.forEach(friend => {

        members.set(friend.uid, {

            uid: friend.uid,

            name: friend.nickname,

            color: validColor(friend.color)

                ? friend.color

                : "#AA93CB",

            avatar: friend.avatar || "",

            paid: 0,

            shared: 0,

            received: 0,

            incomeShare: 0

        });

    });

    function getMember(uid) {

        if (!members.has(uid)) {

            members.set(uid, {

                uid,

                name: "未知成員",

                color: "#B5ADA5",

                avatar: "",

                paid: 0,

                shared: 0,

                received: 0,

                incomeShare: 0

            });

        }

        return members.get(uid);

    }

    records.forEach(record => {

        const isExpense =

            record.type === "expense";


        // 實際付款或收款金額

        Object.entries(record.payers || {})

            .forEach(([uid, cents]) => {

                if (

                    !Number.isSafeInteger(cents) ||

                    cents < 0

                ) {

                    return;

                }

                const member = getMember(uid);

                if (isExpense) {

                    member.paid += cents;

                } else {

                    member.received += cents;

                }

            });


        // 實際分攤的金額

        Object.entries(record.shares || {})

            .forEach(([uid, cents]) => {

                if (

                    !Number.isSafeInteger(cents) ||

                    cents < 0

                ) {

                    return;

                }

                const member = getMember(uid);

                if (isExpense) {

                    member.shared += cents;

                } else {

                    member.incomeShare += cents;

                }

            });

    });

    return [...members.values()];

}


// ==========================================
// 成員頭像
// ==========================================

function createMemberAvatar(member) {

    const avatar = element(

        "div",

        "statistics-member-avatar"

    );

    avatar.style.background =

        member.color + "50";

    const fallback = Array.from(

        member.name || "?"

    )[0];

    if (

        member.avatar &&

        /^data:image\/(jpeg|png|webp);base64,/

            .test(member.avatar)

    ) {

        const image = element("img");

        image.src = member.avatar;

        image.alt = member.name;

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


// ==========================================
// 成員付款及分攤明細
// ==========================================

function renderMemberTable(root, members) {

    const card = createCard(

        "成員付款及分攤明細",

        true

    );

    if (!members.length) {

        showEmpty(card, "目前沒有成員資料");

        root.appendChild(card);

        return;

    }

    const wrapper = element(

        "div",

        "statistics-member-table-wrap"

    );

    const table = element(

        "table",

        "statistics-member-table"

    );

    const head = element("thead");

    const headRow = element("tr");

    [

        "成員",

        "實際付款",

        "分攤支出",

        "實際收款",

        "分配收入"

    ].forEach(title => {

        headRow.appendChild(

            element("th", "", title)

        );

    });

    head.appendChild(headRow);

    table.appendChild(head);

    const body = element("tbody");

    members.forEach(member => {

        const row = element("tr");

        const nameCell = element("td");

        const name = element(

            "div",

            "statistics-member-name"

        );

        name.append(

            createMemberAvatar(member),

            element("span", "", member.name)

        );

        nameCell.appendChild(name);

        row.append(

            nameCell,

            element("td", "", money(member.paid)),

            element("td", "", money(member.shared)),

            element("td", "", money(member.received)),

            element("td", "", money(member.incomeShare))

        );

        body.appendChild(row);

    });

    table.appendChild(body);

    wrapper.appendChild(table);

    card.appendChild(wrapper);

    card.appendChild(

        element(

            "p",

            "statistics-note",

            "以上金額依所選期間計算，" +

            "實際付款與應分攤支出分開統計，" +

            "不包含還款紀錄。"

        )

    );

    root.appendChild(card);

}


// ==========================================
// 決定收支趨勢的結束月份
// ==========================================

export function getStatisticsAnchor(
    period = "month",
    customMonth = ""
) {

    if (period === "custom") {

        return customMonth;

    }

    const date = new Date();

    if (period === "lastMonth") {

        date.setDate(1);

        date.setMonth(date.getMonth() - 1);

    }

    return date.getFullYear() + "-" +

        String(date.getMonth() + 1)

            .padStart(2, "0");

}


// ==========================================
// 統計模組主要入口
// ==========================================

export function renderAccountingStatistics(
    container,
    options = {}
) {

    if (!container) return;

    const records = validRecords(

        options.records || []

    );

    const allRecords = validRecords(

        options.allRecords || records

    );

    const friends = Array.isArray(options.friends)

        ? options.friends

        : [];

    const mode = options.mode || "personal";

    const anchorMonth = options.anchorMonth || "";


    // 清除舊的統計內容

    container.replaceChildren();

    const root = element(

        "div",

        "statistics-dashboard"

    );


    // 統計摘要

    renderMetrics(root, records);


    // 收入及支出分類環形圖

    const expenses = calculateCategories(

        records,

        "expense"

    );

    const incomes = calculateCategories(

        records,

        "income"

    );

    renderDonut(root, expenses, "expense");

    renderDonut(root, incomes, "income");


    // 每月收支趨勢

    renderMonthlyTrend(

        root,

        allRecords,

        anchorMonth

    );


    // 支出排行

    renderRanking(

        root,

        "支出分類排行",

        expenses

    );


    // 收入排行

    if (incomes.length) {

        renderRanking(

            root,

            "收入分類排行",

            incomes

        );

    }


    // 團體模式專屬統計

    if (mode === "group") {

        const members = calculateMemberStats(

            records,

            friends

        );

        renderRanking(

            root,

            "成員分攤支出排行",

            members.map(member => ({

                name: member.name,

                cents: member.shared,

                color: member.color

            }))

        );

        renderRanking(

            root,

            "成員實際付款排行",

            members.map(member => ({

                name: member.name,

                cents: member.paid,

                color: member.color

            }))

        );

        renderMemberTable(root, members);

    }

    container.appendChild(root);

}
