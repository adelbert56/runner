// 通知預覽的手繪插圖。預覽開在 blob 分頁，相對路徑無效，所以一律組成絕對網址。
// 插圖只作裝飾，狀態與金額仍以旁邊的文字為準，所以 alt 留空。
const img = (className, name) => `<img class="${className}" src="${new URL(`./illustrations/${name}.webp`, import.meta.url).href}" alt="" data-notice-art>`;

export const teamRunArt = () => img("sheet-art", "team");

// 待報名在起跑線準備，待繳費帶著費用前進，完成則慶祝。每種兩款，同狀態的人輪流使用。
export const personStateArt = (stage, turn = 1) => img("person-art", stage ? `${stage}-${((turn - 1) % 2) + 1}` : "race-road");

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
