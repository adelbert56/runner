// 示範模式（?demo=1）：資料只存在這個分頁的記憶體，不讀也不寫真正的報名檔。
export const DEMO_MODE = new URLSearchParams(window.location.search).get("demo") === "1";

const inDays = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

export function demoRegistrationData() {
  const person = (id, name, extra = {}) => ({
    id, name, gender: "其他", defaultShirtSize: "M", phone: "0900000000", nationalId: "A100000000", birthday: "1990-01-01",
    emergencyName: "示範聯絡人", emergencyRelationship: "家人", emergencyPhone: "0900000001", ...extra,
  });
  const spring = { raceName: "山城迎春路跑（示範）", raceDate: inDays(37), registrationDeadline: inDays(23), county: "南投縣" };
  const river = { raceName: "河岸晨光跑（示範）", raceDate: inDays(65), registrationDeadline: inDays(47), county: "臺中市" };
  const entry = (id, personId, race, distance, paidAmount, extra = {}) => ({
    id, personId, ...race, distance, paidAmount, status: "可報名", isRegistered: false, isPaid: false, ...extra,
  });
  const paid = (transferLastFive) => ({ isRegistered: true, paymentMethod: "轉帳", transferLastFive });
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    people: [
      person("demo_p1", "示範甲"), person("demo_p2", "示範乙"), person("demo_p3", "示範丙"), person("demo_p4", "示範丁"),
      person("demo_p5", "示範戊", { emergencyName: "", emergencyPhone: "" }), person("demo_p6", "示範己"),
    ],
    entries: [
      entry("demo_e1", "demo_p1", spring, "10K", 750, paid("01826")),
      entry("demo_e2", "demo_p2", spring, "21K", 980, paid("03721")),
      entry("demo_e3", "demo_p3", spring, "10K", null, paid("08234")),
      entry("demo_e4", "demo_p4", spring, "21K", 980),
      entry("demo_e5", "demo_p5", spring, "10K", 750),
      entry("demo_e6", "demo_p6", river, "5K", 500, paid("05139")),
      entry("demo_e7", "demo_p1", river, "10K", 650),
    ],
  };
}
