// 通知預覽的手繪插圖。預覽開在 blob 分頁，相對路徑無效，所以一律組成絕對網址。
// 插圖只作裝飾，狀態與金額仍以旁邊的文字為準，所以 alt 留空。
const img = (className, name) => `<img class="${className}" src="${new URL(`./illustrations/${name}.webp`, import.meta.url).href}" alt="" data-notice-art>`;

export const teamRunArt = () => img("sheet-art", "team");

const ART_STAGES = ["register", "pay", "done"];
const ART_PROFILES = ["adult-male", "adult-female", "child-male", "child-female"];
const ART_GENDERS = { 男: "male", 女: "female" };

// 只收真實存在的 YYYY-MM-DD；2026-02-31 這類日期會被 Date 進位，轉回字串就對不上。
function isValidDateText(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function localDateText(date = new Date()) {
  return [String(date.getFullYear()).padStart(4, "0"), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

// 依性別與足歲挑人物；資料不足或無效時回傳 null，改用通用插圖。2/29 出生者在平年 3/1 才滿歲。
export function personArtProfile(person, referenceDate = localDateText()) {
  const gender = typeof person?.gender === "string" && Object.hasOwn(ART_GENDERS, person.gender) ? ART_GENDERS[person.gender] : null;
  const birthday = person?.birthday;
  const today = referenceDate instanceof Date ? localDateText(referenceDate) : referenceDate;
  if (!gender || !isValidDateText(birthday) || !isValidDateText(today) || birthday > today) return null;
  const age = Number(today.slice(0, 4)) - Number(birthday.slice(0, 4)) - (today.slice(5) < birthday.slice(5) ? 1 : 0);
  return `${age < 18 ? "child" : "adult"}-${gender}`;
}

// 待報名在起跑線準備，待繳費帶著費用前進，完成則慶祝。
// 有人物特徵就用對應角色；沒有時每種狀態兩款通用圖，同狀態的人輪流使用。
export const personStateArt = (stage, turn = 1, profile = null) => {
  if (ART_STAGES.includes(stage) && ART_PROFILES.includes(profile)) return img("person-art", `${profile}-${stage}`);
  return img("person-art", stage ? `${stage}-${((turn - 1) % 2) + 1}` : "race-road");
};

// 賽事縮圖：只依賽名與地點的字面挑景，對不到就用一般道路。
const SCENES = [
  ["night", /夜|星光|月光|螢/],
  ["water", /海|河|溪|湖|潭|濱|港|水岸|水庫/],
  ["blossom", /春|櫻|花|梅/],
  ["mountain", /山|嶺|峰|谷|森|林道|茶|越野/],
  ["city", /城|市政|都會|校園|大學|101/],
];
// 行政區名稱裡的字不代表場景，比對前先拿掉。
const PLACE_NAMES = /花蓮|花壇|梅山|旗山|岡山|鳳山|中山|松山|文山|溪湖|溪州|大溪|沙鹿|清水|海端/g;

export function raceSceneKind(entry) {
  for (const text of [entry.raceName, entry.location]) {
    const match = SCENES.find(([, pattern]) => pattern.test(String(text || "").replace(PLACE_NAMES, "")));
    if (match) return match[0];
  }
  return "road";
}

export const raceSceneArt = (entry) => img("entry-art", `race-${raceSceneKind(entry)}`);
