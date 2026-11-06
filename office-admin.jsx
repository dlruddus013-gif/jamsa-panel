// 🏢 경영지원 모듈 (#office) — 차량관리 · 보험관리 · 자금관리 · 결재관리
// 저장: localStorage jamsa_office_* 키 → entry.jsx 가 Supabase kv_store 로 자동 동기화
import React, { useState, useEffect, useMemo, useCallback } from "react";

/* ───────── 저장소 ───────── */
const KEYS = {
  vehicles: "jamsa_office_vehicles",
  trips: "jamsa_office_vehicle_trips",
  vcosts: "jamsa_office_vehicle_costs",
  policies: "jamsa_office_insurance",
  claims: "jamsa_office_insurance_claims",
  accounts: "jamsa_office_fund_accounts",
  ledger: "jamsa_office_fund_ledger",
  plans: "jamsa_office_fund_plans",
  approvals: "jamsa_office_approvals",
};

const readKey = (k) => {
  try { const v = JSON.parse(window.localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
};

function useStore(key) {
  const [list, setList] = useState(() => readKey(key));
  useEffect(() => {
    const reload = () => setList(readKey(key));
    window.addEventListener("storage", reload);
    window.addEventListener("focus", reload);
    const t = setInterval(reload, 20000);
    return () => { window.removeEventListener("storage", reload); window.removeEventListener("focus", reload); clearInterval(t); };
  }, [key]);
  const save = useCallback((updater) => {
    setList(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      try { window.localStorage.setItem(key, JSON.stringify(next)); } catch (e) { alert("저장 실패: " + e.message); }
      return next;
    });
  }, [key]);
  return [list, save];
}

/* ───────── 유틸 ───────── */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const nowStr = () => new Date().toLocaleString("ko-KR", { hour12: false });
const won = (n) => (Number(n) || 0).toLocaleString("ko-KR") + "원";
const num = (v) => Number(String(v ?? "").replace(/[^\d.-]/g, "")) || 0;
const dday = (d) => {
  if (!d) return null;
  const t = new Date(today()); const x = new Date(d);
  if (isNaN(x)) return null;
  return Math.round((x - t) / 86400000);
};
const ddayLabel = (n) => n == null ? "" : n === 0 ? "D-DAY" : n > 0 ? `D-${n}` : `D+${-n} 경과`;
const ddayColor = (n) => n == null ? "#94a3b8" : n < 0 ? "#dc2626" : n <= 14 ? "#ea580c" : n <= 30 ? "#ca8a04" : "#16a34a";

function downloadCSV(name, rows, cols) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "﻿" + [cols.map(c => esc(c.l)).join(","), ...rows.map(r => cols.map(c => esc(typeof c.v === "function" ? c.v(r) : r[c.k])).join(","))].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `${name}_${today()}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ───────── 공통 UI ───────── */
const C = { main: "#0f766e", main2: "#0e7490", ink: "#0f172a", sub: "#64748b", line: "#e2e8f0", bg: "#f1f5f9" };
const card = { background: "#fff", border: `1px solid ${C.line}`, borderRadius: 12, padding: 14 };
const btn = (bg = C.main, fg = "#fff") => ({ padding: "7px 12px", borderRadius: 8, border: bg === "#fff" ? `1px solid ${C.line}` : "none", background: bg, color: fg, fontSize: 12, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" });
const inp = { width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.line}`, fontSize: 13, boxSizing: "border-box", fontFamily: "inherit", background: "#fff" };
const th = { padding: "8px 10px", fontSize: 11, color: C.sub, fontWeight: 800, textAlign: "left", borderBottom: `1px solid ${C.line}`, whiteSpace: "nowrap", background: "#f8fafc" };
const td = { padding: "8px 10px", fontSize: 12, borderBottom: `1px solid #f1f5f9`, verticalAlign: "top" };

const Pill = ({ color, children }) => (
  <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 999, background: color + "1a", color, fontSize: 11, fontWeight: 800, whiteSpace: "nowrap" }}>{children}</span>
);

const Stat = ({ label, value, color = C.ink, sub }) => (
  <div style={{ ...card, padding: 12 }}>
    <div style={{ fontSize: 11, color: C.sub, fontWeight: 700 }}>{label}</div>
    <div style={{ fontSize: 20, fontWeight: 900, color, marginTop: 4 }}>{value}</div>
    {sub && <div style={{ fontSize: 11, color: C.sub, marginTop: 2 }}>{sub}</div>}
  </div>
);

const SectionHead = ({ title, children }) => (
  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", margin: "4px 0 10px" }}>
    <div style={{ fontSize: 15, fontWeight: 900, color: C.ink }}>{title}</div>
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{children}</div>
  </div>
);

const Empty = ({ text }) => <div style={{ padding: 28, textAlign: "center", color: C.sub, fontSize: 12 }}>{text}</div>;

const Table = ({ cols, rows, empty }) => (
  <div style={{ ...card, padding: 0, overflowX: "auto" }}>
    {rows.length === 0 ? <Empty text={empty || "등록된 내역이 없습니다."} /> : (
      <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
        <thead><tr>{cols.map((c, i) => <th key={i} style={{ ...th, textAlign: c.right ? "right" : "left" }}>{c.l}</th>)}</tr></thead>
        <tbody>{rows.map((r, ri) => (
          <tr key={r.id || ri}>{cols.map((c, i) => <td key={i} style={{ ...td, textAlign: c.right ? "right" : "left" }}>{c.r ? c.r(r) : r[c.k]}</td>)}</tr>
        ))}</tbody>
      </table>
    )}
  </div>
);

/* 범용 입력 모달: fields = [{k,l,type,options,full,placeholder}] */
function FormModal({ title, fields, initial, onSave, onClose, onDelete }) {
  const [f, setF] = useState(() => ({ ...initial }));
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const flds = typeof fields === "function" ? fields(f) : fields;
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.55)", zIndex: 10050, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, width: "100%", maxWidth: 620, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,.3)" }}>
        <div style={{ padding: "14px 18px", borderBottom: `1px solid ${C.line}`, display: "flex", justifyContent: "space-between", alignItems: "center", position: "sticky", top: 0, background: "#fff", zIndex: 1 }}>
          <div style={{ fontSize: 15, fontWeight: 900 }}>{title}</div>
          <button onClick={onClose} style={{ ...btn("#fff", C.ink), padding: "4px 10px" }}>✕</button>
        </div>
        <div style={{ padding: 18, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
          {flds.map(fd => (
            <label key={fd.k} style={{ display: "block", gridColumn: fd.full ? "1 / -1" : undefined }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: C.sub, marginBottom: 4 }}>{fd.l}{fd.req && <span style={{ color: "#dc2626" }}> *</span>}</div>
              {fd.type === "select" ? (
                <select value={f[fd.k] ?? ""} onChange={e => set(fd.k, e.target.value)} style={inp}>
                  <option value="">선택</option>
                  {fd.options.map(o => typeof o === "string" ? <option key={o} value={o}>{o}</option> : <option key={o.v} value={o.v}>{o.l}</option>)}
                </select>
              ) : fd.type === "textarea" ? (
                <textarea value={f[fd.k] ?? ""} onChange={e => set(fd.k, e.target.value)} rows={4} placeholder={fd.placeholder} style={{ ...inp, resize: "vertical" }} />
              ) : (
                <input type={fd.type === "money" ? "text" : (fd.type || "text")} inputMode={fd.type === "money" || fd.type === "number" ? "numeric" : undefined}
                  value={fd.type === "money" ? (f[fd.k] ? num(f[fd.k]).toLocaleString("ko-KR") : "") : (f[fd.k] ?? "")}
                  onChange={e => set(fd.k, fd.type === "money" ? num(e.target.value) : e.target.value)} placeholder={fd.placeholder} style={inp} />
              )}
            </label>
          ))}
        </div>
        <div style={{ padding: "12px 18px", borderTop: `1px solid ${C.line}`, display: "flex", justifyContent: "space-between", gap: 8, position: "sticky", bottom: 0, background: "#fff" }}>
          <div>{onDelete && <button onClick={() => { if (confirm("삭제할까요?")) onDelete(); }} style={btn("#fee2e2", "#b91c1c")}>삭제</button>}</div>
          <div style={{ display: "flex", gap: 6 }}>
            <button onClick={onClose} style={btn("#fff", C.ink)}>취소</button>
            <button onClick={() => {
              const miss = flds.filter(fd => fd.req && !String(f[fd.k] ?? "").trim());
              if (miss.length) { alert(`필수 항목: ${miss.map(m => m.l).join(", ")}`); return; }
              onSave(f);
            }} style={btn()}>저장</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* CRUD 헬퍼 */
function useEditor(save, userName) {
  const [edit, setEdit] = useState(null); // {item, isNew}
  const open = (item) => setEdit({ item: item || {}, isNew: !item });
  const close = () => setEdit(null);
  const commit = (f) => {
    save(prev => edit.isNew
      ? [{ ...f, id: uid(), createdAt: nowStr(), createdBy: userName }, ...prev]
      : prev.map(x => x.id === edit.item.id ? { ...x, ...f, updatedAt: nowStr(), updatedBy: userName } : x));
    close();
  };
  const remove = () => { save(prev => prev.filter(x => x.id !== edit.item.id)); close(); };
  return { edit, open, close, commit, remove };
}

const EditBtn = ({ onClick }) => <button onClick={onClick} style={{ ...btn("#fff", C.ink), padding: "3px 8px", fontSize: 11 }}>수정</button>;

/* ══════════════════════ 1. 차량관리 ══════════════════════ */
const VEHICLE_FIELDS = [
  { k: "plate", l: "차량번호", req: true, placeholder: "12가 3456" },
  { k: "model", l: "차종/모델", req: true, placeholder: "스타리아 11인승" },
  { k: "year", l: "연식", type: "number" },
  { k: "fuel", l: "연료", type: "select", options: ["경유", "휘발유", "LPG", "전기", "하이브리드"] },
  { k: "ownType", l: "소유형태", type: "select", options: ["법인소유", "리스", "장기렌트", "개인차량(업무용)"] },
  { k: "use", l: "주 용도", placeholder: "단체 픽업 · 자재 운반" },
  { k: "manager", l: "관리 담당자" },
  { k: "odometer", l: "현재 주행거리(km)", type: "number" },
  { k: "insExpire", l: "자동차보험 만기", type: "date" },
  { k: "inspectExpire", l: "정기검사 만기", type: "date" },
  { k: "leaseExpire", l: "리스/렌트 만기", type: "date" },
  { k: "monthlyFee", l: "월 리스·렌트료", type: "money" },
  { k: "status", l: "상태", type: "select", options: ["운행중", "정비중", "대기", "매각/반납"] },
  { k: "memo", l: "메모", type: "textarea", full: true },
];
const TRIP_FIELDS = (vehicles) => [
  { k: "date", l: "운행일", type: "date", req: true },
  { k: "vehicleId", l: "차량", type: "select", req: true, options: vehicles.map(v => ({ v: v.id, l: `${v.plate} ${v.model}` })) },
  { k: "driver", l: "운전자", req: true },
  { k: "purpose", l: "운행 목적", req: true, placeholder: "단체 픽업 / 거래처 방문 / 자재 구매" },
  { k: "route", l: "경로", placeholder: "박물관 → 청주역 → 박물관" },
  { k: "kmStart", l: "출발 계기판(km)", type: "number" },
  { k: "kmEnd", l: "도착 계기판(km)", type: "number" },
  { k: "fuelCost", l: "주유·충전비", type: "money" },
  { k: "tollCost", l: "통행료·주차비", type: "money" },
  { k: "memo", l: "비고", type: "textarea", full: true },
];
const VCOST_FIELDS = (vehicles) => [
  { k: "date", l: "일자", type: "date", req: true },
  { k: "vehicleId", l: "차량", type: "select", req: true, options: vehicles.map(v => ({ v: v.id, l: `${v.plate} ${v.model}` })) },
  { k: "kind", l: "구분", type: "select", req: true, options: ["정비·수리", "소모품(오일·타이어)", "세차", "과태료·범칙금", "자동차세", "기타"] },
  { k: "amount", l: "금액", type: "money", req: true },
  { k: "vendor", l: "업체" },
  { k: "km", l: "당시 주행거리(km)", type: "number" },
  { k: "memo", l: "내용", type: "textarea", full: true },
];

function VehiclePage({ userName }) {
  const [vehicles, saveV] = useStore(KEYS.vehicles);
  const [trips, saveT] = useStore(KEYS.trips);
  const [costs, saveC] = useStore(KEYS.vcosts);
  const [sub, setSub] = useState("list");
  const [month, setMonth] = useState(today().slice(0, 7));
  const ev = useEditor(saveV, userName), et = useEditor(saveT, userName), ec = useEditor(saveC, userName);
  const vName = (id) => { const v = vehicles.find(x => x.id === id); return v ? `${v.plate}` : "(삭제된 차량)"; };

  // 운행일지 저장 시 차량 주행거리 자동 갱신
  const commitTrip = (f) => {
    et.commit(f);
    const end = num(f.kmEnd);
    if (end && f.vehicleId) saveV(prev => prev.map(v => v.id === f.vehicleId && end > num(v.odometer) ? { ...v, odometer: end } : v));
  };

  const mTrips = trips.filter(t => (t.date || "").startsWith(month));
  const mCosts = costs.filter(c => (c.date || "").startsWith(month));
  const perVehicle = vehicles.map(v => {
    const ts = mTrips.filter(t => t.vehicleId === v.id);
    const cs = mCosts.filter(c => c.vehicleId === v.id);
    const km = ts.reduce((s, t) => s + Math.max(0, num(t.kmEnd) - num(t.kmStart)), 0);
    const fuel = ts.reduce((s, t) => s + num(t.fuelCost) + num(t.tollCost), 0);
    const etc = cs.reduce((s, c) => s + num(c.amount), 0);
    return { v, trips: ts.length, km, fuel, etc, total: fuel + etc + num(v.monthlyFee) };
  });

  const tabs = [["list", "🚗 차량 목록"], ["trips", "🛣 운행일지"], ["costs", "🔧 정비·비용"], ["report", "📊 월별 리포트"]];
  return (
    <div>
      <SubTabs tabs={tabs} value={sub} onChange={setSub} />
      {sub === "list" && <>
        <SectionHead title={`차량 ${vehicles.length}대`}>
          <button style={btn("#fff", C.ink)} onClick={() => downloadCSV("차량목록", vehicles, VEHICLE_FIELDS.map(f => ({ k: f.k, l: f.l })))}>⬇ CSV</button>
          <button style={btn()} onClick={() => ev.open()}>＋ 차량 등록</button>
        </SectionHead>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))", gap: 10 }}>
          {vehicles.length === 0 && <div style={card}><Empty text="법인차량·리스차량을 등록하면 보험·검사·리스 만기를 자동으로 알려드립니다." /></div>}
          {vehicles.map(v => (
            <div key={v.id} style={card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start" }}>
                <div>
                  <div style={{ fontSize: 17, fontWeight: 900 }}>{v.plate}</div>
                  <div style={{ fontSize: 12, color: C.sub }}>{v.model} {v.year && `· ${v.year}년식`} {v.fuel && `· ${v.fuel}`}</div>
                </div>
                <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  <Pill color={v.status === "운행중" ? "#16a34a" : v.status === "정비중" ? "#ea580c" : "#64748b"}>{v.status || "운행중"}</Pill>
                  <EditBtn onClick={() => ev.open(v)} />
                </div>
              </div>
              <div style={{ fontSize: 12, marginTop: 8, color: C.ink, lineHeight: 1.7 }}>
                {v.ownType && <div>📄 {v.ownType}{num(v.monthlyFee) ? ` · 월 ${won(v.monthlyFee)}` : ""}</div>}
                {v.manager && <div>👤 담당 {v.manager}</div>}
                {v.odometer && <div>🧭 {num(v.odometer).toLocaleString()} km</div>}
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                {[["보험", v.insExpire], ["검사", v.inspectExpire], ["리스", v.leaseExpire]].filter(x => x[1]).map(([l, d]) => {
                  const n = dday(d); return <Pill key={l} color={ddayColor(n)}>{l} {d} ({ddayLabel(n)})</Pill>;
                })}
              </div>
            </div>
          ))}
        </div>
      </>}
      {sub === "trips" && <>
        <SectionHead title="운행일지">
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} style={{ ...inp, width: 150 }} />
          <button style={btn("#fff", C.ink)} onClick={() => downloadCSV(`운행일지_${month}`, mTrips, [{ k: "date", l: "운행일" }, { l: "차량", v: r => vName(r.vehicleId) }, { k: "driver", l: "운전자" }, { k: "purpose", l: "목적" }, { k: "route", l: "경로" }, { k: "kmStart", l: "출발km" }, { k: "kmEnd", l: "도착km" }, { l: "주행거리", v: r => Math.max(0, num(r.kmEnd) - num(r.kmStart)) }, { k: "fuelCost", l: "주유비" }, { k: "tollCost", l: "통행료" }])}>⬇ CSV (업무용승용차 운행기록)</button>
          <button style={btn()} disabled={!vehicles.length} onClick={() => vehicles.length ? et.open() : alert("차량을 먼저 등록하세요.")}>＋ 운행 기록</button>
        </SectionHead>
        <Table rows={[...mTrips].sort((a, b) => (b.date || "").localeCompare(a.date || ""))} cols={[
          { l: "일자", k: "date" }, { l: "차량", r: r => vName(r.vehicleId) }, { l: "운전자", k: "driver" }, { l: "목적", k: "purpose" }, { l: "경로", k: "route" },
          { l: "주행", right: true, r: r => `${Math.max(0, num(r.kmEnd) - num(r.kmStart)).toLocaleString()}km` },
          { l: "유류·통행", right: true, r: r => won(num(r.fuelCost) + num(r.tollCost)) },
          { l: "", r: r => <EditBtn onClick={() => et.open(r)} /> },
        ]} empty="이번 달 운행 기록이 없습니다." />
      </>}
      {sub === "costs" && <>
        <SectionHead title="정비·차량 비용">
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} style={{ ...inp, width: 150 }} />
          <button style={btn()} onClick={() => vehicles.length ? ec.open() : alert("차량을 먼저 등록하세요.")}>＋ 비용 기록</button>
        </SectionHead>
        <Table rows={[...mCosts].sort((a, b) => (b.date || "").localeCompare(a.date || ""))} cols={[
          { l: "일자", k: "date" }, { l: "차량", r: r => vName(r.vehicleId) }, { l: "구분", k: "kind" }, { l: "업체", k: "vendor" }, { l: "내용", k: "memo" },
          { l: "금액", right: true, r: r => won(r.amount) }, { l: "", r: r => <EditBtn onClick={() => ec.open(r)} /> },
        ]} empty="이번 달 비용 기록이 없습니다." />
      </>}
      {sub === "report" && <>
        <SectionHead title="차량별 월 운영비"><input type="month" value={month} onChange={e => setMonth(e.target.value)} style={{ ...inp, width: 150 }} /></SectionHead>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 10, marginBottom: 10 }}>
          <Stat label="운행 건수" value={`${mTrips.length}건`} />
          <Stat label="총 주행거리" value={`${perVehicle.reduce((s, x) => s + x.km, 0).toLocaleString()}km`} />
          <Stat label="총 차량비용" value={won(perVehicle.reduce((s, x) => s + x.total, 0))} color={C.main} sub="유류·통행+정비+리스료" />
        </div>
        <Table rows={perVehicle} cols={[
          { l: "차량", r: r => `${r.v.plate} ${r.v.model}` }, { l: "운행", right: true, r: r => `${r.trips}건` }, { l: "주행", right: true, r: r => `${r.km.toLocaleString()}km` },
          { l: "유류·통행", right: true, r: r => won(r.fuel) }, { l: "정비·기타", right: true, r: r => won(r.etc) }, { l: "리스·렌트", right: true, r: r => won(r.v.monthlyFee) },
          { l: "합계", right: true, r: r => <b>{won(r.total)}</b> }, { l: "km당", right: true, r: r => r.km ? won(Math.round(r.total / r.km)) : "-" },
        ]} />
      </>}
      {ev.edit && <FormModal title={ev.edit.isNew ? "차량 등록" : "차량 수정"} fields={VEHICLE_FIELDS} initial={{ status: "운행중", ...ev.edit.item }} onSave={ev.commit} onClose={ev.close} onDelete={!ev.edit.isNew && ev.remove} />}
      {et.edit && <FormModal title="운행 기록" fields={TRIP_FIELDS(vehicles)} initial={et.edit.isNew ? { date: today(), driver: userName, vehicleId: vehicles[0]?.id, kmStart: vehicles[0]?.odometer || "" } : et.edit.item} onSave={commitTrip} onClose={et.close} onDelete={!et.edit.isNew && et.remove} />}
      {ec.edit && <FormModal title="차량 비용" fields={VCOST_FIELDS(vehicles)} initial={ec.edit.isNew ? { date: today(), vehicleId: vehicles[0]?.id } : ec.edit.item} onSave={ec.commit} onClose={ec.close} onDelete={!ec.edit.isNew && ec.remove} />}
    </div>
  );
}

/* ══════════════════════ 2. 보험관리 ══════════════════════ */
const INS_KINDS = ["영업배상책임", "화재보험", "자동차보험", "상해·단체상해", "놀이시설 배상책임", "가스사고 배상책임", "재산종합", "산재·고용", "임원배상", "기타"];
const POLICY_FIELDS = [
  { k: "kind", l: "보험 종류", type: "select", req: true, options: INS_KINDS },
  { k: "insurer", l: "보험사", req: true },
  { k: "product", l: "상품명" },
  { k: "policyNo", l: "증권번호" },
  { k: "target", l: "보험 대상", placeholder: "본관 건물 / 12가3456 / 썰매장 이용객" },
  { k: "insured", l: "피보험자" },
  { k: "start", l: "보험 시작일", type: "date", req: true },
  { k: "end", l: "보험 만기일", type: "date", req: true },
  { k: "premium", l: "연 보험료", type: "money" },
  { k: "payMethod", l: "납입방식", type: "select", options: ["일시납", "월납", "분기납", "반기납"] },
  { k: "coverage", l: "보장 한도/주요 담보", placeholder: "대인 1억 / 대물 5천" },
  { k: "agent", l: "설계사·담당자" },
  { k: "agentPhone", l: "담당 연락처" },
  { k: "renewNote", l: "갱신 메모", type: "textarea", full: true },
];
const CLAIM_FIELDS = (policies) => [
  { k: "date", l: "사고일", type: "date", req: true },
  { k: "policyId", l: "관련 보험", type: "select", req: true, options: policies.map(p => ({ v: p.id, l: `${p.kind} · ${p.insurer}` })) },
  { k: "title", l: "사고 내용", req: true },
  { k: "claimNo", l: "접수번호" },
  { k: "claimAmount", l: "청구액", type: "money" },
  { k: "paidAmount", l: "지급액", type: "money" },
  { k: "status", l: "진행상태", type: "select", options: ["접수", "조사중", "지급완료", "부지급", "종결"] },
  { k: "detail", l: "경위·진행 메모", type: "textarea", full: true },
];

function InsurancePage({ userName }) {
  const [policies, saveP] = useStore(KEYS.policies);
  const [claims, saveCl] = useStore(KEYS.claims);
  const [vehicles] = useStore(KEYS.vehicles);
  const [sub, setSub] = useState("list");
  const ep = useEditor(saveP, userName), ecl = useEditor(saveCl, userName);
  const pName = (id) => { const p = policies.find(x => x.id === id); return p ? `${p.kind} · ${p.insurer}` : "(삭제된 보험)"; };
  const sorted = [...policies].sort((a, b) => (a.end || "9").localeCompare(b.end || "9"));
  const active = policies.filter(p => (dday(p.end) ?? 1) >= 0);
  const soon = active.filter(p => dday(p.end) <= 30);
  const totalPremium = active.reduce((s, p) => s + num(p.premium), 0);
  // 차량에 보험 만기가 있는데 보험 목록에 없는 차량
  const uncoveredCars = vehicles.filter(v => v.status !== "매각/반납" && !policies.some(p => p.kind === "자동차보험" && (p.target || "").replace(/\s/g, "").includes((v.plate || "").replace(/\s/g, ""))));

  const renew = (p) => {
    if (!confirm(`${p.kind}(${p.insurer})을 1년 갱신으로 새 계약 등록할까요?\n기존 계약은 그대로 보관됩니다.`)) return;
    const add1 = (d) => { const x = new Date(d); x.setFullYear(x.getFullYear() + 1); return x.toISOString().slice(0, 10); };
    saveP(prev => [{ ...p, id: uid(), start: p.end, end: add1(p.end), policyNo: "", createdAt: nowStr(), createdBy: userName, renewedFrom: p.id }, ...prev]);
  };

  return (
    <div>
      <SubTabs tabs={[["list", "🛡 보험 계약"], ["claims", "📑 사고·청구"]]} value={sub} onChange={setSub} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 10, marginBottom: 12 }}>
        <Stat label="유효 계약" value={`${active.length}건`} />
        <Stat label="30일 내 만기" value={`${soon.length}건`} color={soon.length ? "#ea580c" : "#16a34a"} />
        <Stat label="연 보험료 합계" value={won(totalPremium)} color={C.main} />
        <Stat label="진행중 청구" value={`${claims.filter(c => !["지급완료", "부지급", "종결"].includes(c.status)).length}건`} />
      </div>
      {uncoveredCars.length > 0 && (
        <div style={{ ...card, background: "#fff7ed", borderColor: "#fed7aa", marginBottom: 12, fontSize: 12 }}>
          ⚠️ 자동차보험 계약이 연결되지 않은 차량: <b>{uncoveredCars.map(v => v.plate).join(", ")}</b> — 보험 대상에 차량번호를 적어 연결하세요.
        </div>
      )}
      {sub === "list" && <>
        <SectionHead title="보험 계약 (만기 임박순)">
          <button style={btn("#fff", C.ink)} onClick={() => downloadCSV("보험계약", sorted, POLICY_FIELDS.map(f => ({ k: f.k, l: f.l })))}>⬇ CSV</button>
          <button style={btn()} onClick={() => ep.open()}>＋ 보험 등록</button>
        </SectionHead>
        <Table rows={sorted} cols={[
          { l: "종류", r: r => <b>{r.kind}</b> }, { l: "보험사", k: "insurer" }, { l: "대상", k: "target" }, { l: "증권번호", k: "policyNo" },
          { l: "기간", r: r => `${r.start || ""} ~ ${r.end || ""}` },
          { l: "만기", r: r => { const n = dday(r.end); return <Pill color={ddayColor(n)}>{ddayLabel(n)}</Pill>; } },
          { l: "보험료", right: true, r: r => won(r.premium) }, { l: "담당", r: r => [r.agent, r.agentPhone].filter(Boolean).join(" ") },
          { l: "", r: r => <div style={{ display: "flex", gap: 4 }}><EditBtn onClick={() => ep.open(r)} />{dday(r.end) <= 45 && <button onClick={() => renew(r)} style={{ ...btn(C.main2), padding: "3px 8px", fontSize: 11 }}>갱신</button>}</div> },
        ]} empty="영업배상·화재·자동차·놀이시설 배상책임 보험 등을 등록하세요." />
      </>}
      {sub === "claims" && <>
        <SectionHead title="사고·보험금 청구">
          <button style={btn()} onClick={() => policies.length ? ecl.open() : alert("보험 계약을 먼저 등록하세요.")}>＋ 사고 접수</button>
        </SectionHead>
        <Table rows={[...claims].sort((a, b) => (b.date || "").localeCompare(a.date || ""))} cols={[
          { l: "사고일", k: "date" }, { l: "보험", r: r => pName(r.policyId) }, { l: "내용", k: "title" }, { l: "접수번호", k: "claimNo" },
          { l: "청구액", right: true, r: r => won(r.claimAmount) }, { l: "지급액", right: true, r: r => won(r.paidAmount) },
          { l: "상태", r: r => <Pill color={r.status === "지급완료" ? "#16a34a" : r.status === "부지급" ? "#dc2626" : "#2563eb"}>{r.status || "접수"}</Pill> },
          { l: "", r: r => <EditBtn onClick={() => ecl.open(r)} /> },
        ]} empty="사고·청구 기록이 없습니다." />
      </>}
      {ep.edit && <FormModal title={ep.edit.isNew ? "보험 등록" : "보험 수정"} fields={POLICY_FIELDS} initial={ep.edit.isNew ? { start: today(), payMethod: "일시납" } : ep.edit.item} onSave={ep.commit} onClose={ep.close} onDelete={!ep.edit.isNew && ep.remove} />}
      {ecl.edit && <FormModal title="사고·청구" fields={CLAIM_FIELDS(policies)} initial={ecl.edit.isNew ? { date: today(), status: "접수", policyId: policies[0]?.id } : ecl.edit.item} onSave={ecl.commit} onClose={ecl.close} onDelete={!ecl.edit.isNew && ecl.remove} />}
    </div>
  );
}

/* ══════════════════════ 3. 자금관리 ══════════════════════ */
const IN_CATS = ["입장권 매출", "단체예약 매출", "체험 매출", "식음 매출", "농산물·굿즈 매출", "보조금·지원금", "차입금", "이자수익", "기타 수입"];
const OUT_CATS = ["인건비", "4대보험", "임차료", "공과금(전기·가스·수도)", "통신비", "차량유지비", "보험료", "재료·소모품", "시설 공사·수선", "광고선전비", "지급수수료", "세금과공과", "차입금 상환·이자", "기타 지출"];
const ACCOUNT_FIELDS = [
  { k: "name", l: "계좌 별칭", req: true, placeholder: "운영자금 / 보조금 전용" },
  { k: "bank", l: "은행", req: true },
  { k: "last4", l: "계좌 끝 4자리", placeholder: "1234" },
  { k: "purpose", l: "용도" },
  { k: "openingDate", l: "기초잔액 기준일", type: "date", req: true },
  { k: "openingBalance", l: "기초잔액", type: "money" },
  { k: "memo", l: "메모", type: "textarea", full: true },
];
const LEDGER_FIELDS = (accounts, type) => [
  { k: "date", l: "거래일", type: "date", req: true },
  { k: "type", l: "구분", type: "select", req: true, options: ["수입", "지출", "이체"] },
  { k: "accountId", l: type === "이체" ? "출금 계좌" : "계좌", type: "select", req: true, options: accounts.map(a => ({ v: a.id, l: `${a.name} (${a.bank})` })) },
  ...(type === "이체" ? [{ k: "toAccountId", l: "입금 계좌", type: "select", req: true, options: accounts.map(a => ({ v: a.id, l: `${a.name} (${a.bank})` })) }] : [
    { k: "category", l: "계정과목", type: "select", req: true, options: type === "수입" ? IN_CATS : OUT_CATS }]),
  { k: "amount", l: "금액", type: "money", req: true },
  { k: "counterparty", l: "거래처" },
  { k: "evidence", l: "증빙", type: "select", options: ["세금계산서", "계산서", "카드전표", "현금영수증", "이체확인증", "간이영수증", "없음"] },
  { k: "memo", l: "적요", type: "textarea", full: true },
];
const PLAN_FIELDS = (accounts) => [
  { k: "date", l: "예정일", type: "date", req: true },
  { k: "type", l: "구분", type: "select", req: true, options: ["입금예정", "지급예정"] },
  { k: "title", l: "내용", req: true, placeholder: "11월 급여 / 보조금 2차 교부" },
  { k: "amount", l: "금액", type: "money", req: true },
  { k: "accountId", l: "계좌", type: "select", options: accounts.map(a => ({ v: a.id, l: a.name })) },
  { k: "repeat", l: "반복", type: "select", options: ["없음", "매월"] },
  { k: "done", l: "처리", type: "select", options: ["예정", "완료"] },
  { k: "memo", l: "메모", type: "textarea", full: true },
];

function accountBalances(accounts, ledger, upto) {
  return accounts.map(a => {
    let bal = num(a.openingBalance);
    ledger.forEach(t => {
      if (t.date < (a.openingDate || "") || (upto && t.date > upto)) return;
      if (t.type === "이체") { if (t.accountId === a.id) bal -= num(t.amount); if (t.toAccountId === a.id) bal += num(t.amount); }
      else if (t.accountId === a.id) bal += t.type === "수입" ? num(t.amount) : -num(t.amount);
    });
    return { ...a, balance: bal };
  });
}

function FundPage({ userName }) {
  const [accounts, saveA] = useStore(KEYS.accounts);
  const [ledger, saveL] = useStore(KEYS.ledger);
  const [plans, saveP] = useStore(KEYS.plans);
  const [sub, setSub] = useState("dash");
  const [month, setMonth] = useState(today().slice(0, 7));
  const [q, setQ] = useState("");
  const ea = useEditor(saveA, userName), el = useEditor(saveL, userName), epl = useEditor(saveP, userName);
  const [ledgerType, setLedgerType] = useState("지출");
  const aName = (id) => accounts.find(a => a.id === id)?.name || "-";

  const bals = useMemo(() => accountBalances(accounts, ledger), [accounts, ledger]);
  const totalBal = bals.reduce((s, a) => s + a.balance, 0);
  const mRows = ledger.filter(t => (t.date || "").startsWith(month));
  const mIn = mRows.filter(t => t.type === "수입").reduce((s, t) => s + num(t.amount), 0);
  const mOut = mRows.filter(t => t.type === "지출").reduce((s, t) => s + num(t.amount), 0);
  const byCat = (type) => {
    const m = {}; mRows.filter(t => t.type === type).forEach(t => { m[t.category || "미분류"] = (m[t.category || "미분류"] || 0) + num(t.amount); });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  };
  // 향후 60일 자금 흐름 (예정)
  const horizon = (() => { const d = new Date(today()); d.setDate(d.getDate() + 60); return d.toISOString().slice(0, 10); })();
  const upcoming = plans.filter(p => p.done !== "완료" && p.date >= today() && p.date <= horizon).sort((a, b) => a.date.localeCompare(b.date));
  let run = totalBal;
  const projection = upcoming.map(p => { run += p.type === "입금예정" ? num(p.amount) : -num(p.amount); return { ...p, after: run }; });
  const minAfter = projection.reduce((m, p) => Math.min(m, p.after), totalBal);
  const overdue = plans.filter(p => p.done !== "완료" && p.date < today());

  const openLedger = (type, item) => { setLedgerType(item?.type || type); el.open(item); };
  const completePlan = (p) => {
    if (!confirm(`'${p.title}' ${won(p.amount)}을 완료 처리하고 입출금 원장에 기록할까요?`)) return;
    saveL(prev => [{ id: uid(), date: today(), type: p.type === "입금예정" ? "수입" : "지출", accountId: p.accountId || accounts[0]?.id, category: p.type === "입금예정" ? "기타 수입" : "기타 지출", amount: num(p.amount), memo: `[자금계획] ${p.title}`, createdAt: nowStr(), createdBy: userName }, ...prev]);
    saveP(prev => {
      const rest = prev.map(x => x.id === p.id ? { ...x, done: "완료", updatedAt: nowStr() } : x);
      if (p.repeat === "매월") { const d = new Date(p.date); d.setMonth(d.getMonth() + 1); rest.unshift({ ...p, id: uid(), date: d.toISOString().slice(0, 10), done: "예정", createdAt: nowStr() }); }
      return rest;
    });
  };

  const filtered = mRows.filter(t => !q || [t.category, t.counterparty, t.memo, aName(t.accountId)].join(" ").includes(q)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  return (
    <div>
      <SubTabs tabs={[["dash", "💰 자금 현황"], ["ledger", "📒 입출금 원장"], ["plan", "🗓 자금 계획"], ["accounts", "🏦 계좌"]]} value={sub} onChange={setSub} />
      {sub === "dash" && <>
        <SectionHead title="자금 현황"><input type="month" value={month} onChange={e => setMonth(e.target.value)} style={{ ...inp, width: 150 }} /></SectionHead>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10, marginBottom: 12 }}>
          <Stat label="전체 계좌 잔액 (장부)" value={won(totalBal)} color={C.main} sub={`${accounts.length}개 계좌`} />
          <Stat label={`${month} 수입`} value={won(mIn)} color="#2563eb" />
          <Stat label={`${month} 지출`} value={won(mOut)} color="#dc2626" />
          <Stat label="월 순현금흐름" value={won(mIn - mOut)} color={mIn - mOut >= 0 ? "#16a34a" : "#dc2626"} />
          <Stat label="60일 예상 최저잔액" value={won(minAfter)} color={minAfter < 0 ? "#dc2626" : C.ink} sub={minAfter < 0 ? "⚠️ 자금 부족 예상" : "예정 입출금 반영"} />
        </div>
        {overdue.length > 0 && <div style={{ ...card, background: "#fef2f2", borderColor: "#fecaca", marginBottom: 12, fontSize: 12 }}>⏰ 지난 예정 미처리 {overdue.length}건: {overdue.slice(0, 5).map(p => `${p.date} ${p.title}`).join(" · ")}</div>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 10 }}>
          <div style={card}>
            <div style={{ fontWeight: 900, fontSize: 13, marginBottom: 8 }}>🏦 계좌별 잔액</div>
            {bals.length === 0 ? <Empty text="계좌 탭에서 계좌와 기초잔액을 등록하세요." /> : bals.map(a => (
              <div key={a.id} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px dashed #e2e8f0", fontSize: 12 }}>
                <span>{a.name} <span style={{ color: C.sub }}>{a.bank}{a.last4 && ` ·${a.last4}`}</span></span><b style={{ color: a.balance < 0 ? "#dc2626" : C.ink }}>{won(a.balance)}</b>
              </div>))}
          </div>
          {[["지출", "#dc2626", mOut], ["수입", "#2563eb", mIn]].map(([type, col, total]) => (
            <div key={type} style={card}>
              <div style={{ fontWeight: 900, fontSize: 13, marginBottom: 8 }}>{type === "지출" ? "📉" : "📈"} {type} 계정별</div>
              {byCat(type).length === 0 ? <Empty text={`${type} 내역 없음`} /> : byCat(type).map(([cat, v]) => (
                <div key={cat} style={{ marginBottom: 7 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}><span>{cat}</span><b>{won(v)}</b></div>
                  <div style={{ height: 6, background: "#f1f5f9", borderRadius: 3, marginTop: 3 }}><div style={{ width: `${total ? (v / total) * 100 : 0}%`, height: "100%", background: col, borderRadius: 3 }} /></div>
                </div>))}
            </div>))}
          <div style={card}>
            <div style={{ fontWeight: 900, fontSize: 13, marginBottom: 8 }}>🗓 다가오는 입출금 (60일)</div>
            {projection.length === 0 ? <Empty text="자금 계획 탭에 급여·임차료·보조금 교부 등을 등록하세요." /> : projection.slice(0, 10).map(p => (
              <div key={p.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", borderBottom: "1px dashed #e2e8f0", fontSize: 12 }}>
                <span>{p.date.slice(5)} {p.title}</span>
                <span style={{ textAlign: "right" }}><b style={{ color: p.type === "입금예정" ? "#2563eb" : "#dc2626" }}>{p.type === "입금예정" ? "+" : "-"}{won(p.amount)}</b><br /><span style={{ color: p.after < 0 ? "#dc2626" : C.sub, fontSize: 11 }}>잔액 {won(p.after)}</span></span>
              </div>))}
          </div>
        </div>
      </>}
      {sub === "ledger" && <>
        <SectionHead title="입출금 원장">
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} style={{ ...inp, width: 150 }} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="검색 (거래처·적요)" style={{ ...inp, width: 160 }} />
          <button style={btn("#fff", C.ink)} onClick={() => downloadCSV(`입출금원장_${month}`, filtered, [{ k: "date", l: "거래일" }, { k: "type", l: "구분" }, { l: "계좌", v: r => aName(r.accountId) }, { l: "입금계좌", v: r => r.toAccountId ? aName(r.toAccountId) : "" }, { k: "category", l: "계정과목" }, { k: "amount", l: "금액" }, { k: "counterparty", l: "거래처" }, { k: "evidence", l: "증빙" }, { k: "memo", l: "적요" }, { k: "approvalId", l: "결재번호" }])}>⬇ CSV</button>
          {["수입", "지출", "이체"].map(t => <button key={t} style={btn(t === "수입" ? "#2563eb" : t === "지출" ? "#dc2626" : C.main2)} onClick={() => accounts.length ? openLedger(t) : alert("계좌를 먼저 등록하세요.")}>＋ {t}</button>)}
        </SectionHead>
        <Table rows={filtered} cols={[
          { l: "일자", k: "date" }, { l: "구분", r: r => <Pill color={r.type === "수입" ? "#2563eb" : r.type === "지출" ? "#dc2626" : C.main2}>{r.type}</Pill> },
          { l: "계좌", r: r => r.type === "이체" ? `${aName(r.accountId)} → ${aName(r.toAccountId)}` : aName(r.accountId) },
          { l: "계정", k: "category" }, { l: "거래처", k: "counterparty" }, { l: "적요", r: r => <span>{r.memo}{r.approvalId && <Pill color="#7c3aed">결재연동</Pill>}</span> }, { l: "증빙", k: "evidence" },
          { l: "금액", right: true, r: r => <b style={{ color: r.type === "수입" ? "#2563eb" : r.type === "지출" ? "#dc2626" : C.ink }}>{won(r.amount)}</b> },
          { l: "", r: r => <EditBtn onClick={() => openLedger(r.type, r)} /> },
        ]} empty="이번 달 입출금 내역이 없습니다." />
      </>}
      {sub === "plan" && <>
        <SectionHead title="자금 계획 (예정 입출금)">
          <button style={btn()} onClick={() => epl.open()}>＋ 예정 등록</button>
        </SectionHead>
        <Table rows={[...plans].sort((a, b) => (a.done === "완료") - (b.done === "완료") || (a.date || "").localeCompare(b.date || ""))} cols={[
          { l: "예정일", r: r => <span>{r.date} {r.done !== "완료" && <Pill color={ddayColor(dday(r.date))}>{ddayLabel(dday(r.date))}</Pill>}</span> },
          { l: "구분", r: r => <Pill color={r.type === "입금예정" ? "#2563eb" : "#dc2626"}>{r.type}</Pill> }, { l: "내용", k: "title" }, { l: "계좌", r: r => aName(r.accountId) }, { l: "반복", k: "repeat" },
          { l: "금액", right: true, r: r => won(r.amount) },
          { l: "처리", r: r => r.done === "완료" ? <Pill color="#16a34a">완료</Pill> : <button onClick={() => completePlan(r)} style={{ ...btn(C.main), padding: "3px 8px", fontSize: 11 }}>완료→원장</button> },
          { l: "", r: r => <EditBtn onClick={() => epl.open(r)} /> },
        ]} empty="급여일·임차료·대출이자·보조금 교부 예정 등을 등록하면 60일 자금흐름을 예측합니다." />
      </>}
      {sub === "accounts" && <>
        <SectionHead title="계좌 관리"><button style={btn()} onClick={() => ea.open()}>＋ 계좌 등록</button></SectionHead>
        <Table rows={bals} cols={[
          { l: "별칭", r: r => <b>{r.name}</b> }, { l: "은행", k: "bank" }, { l: "끝자리", k: "last4" }, { l: "용도", k: "purpose" },
          { l: "기초", r: r => `${r.openingDate} · ${won(r.openingBalance)}` }, { l: "현재 장부잔액", right: true, r: r => <b>{won(r.balance)}</b> },
          { l: "", r: r => <EditBtn onClick={() => ea.open(r)} /> },
        ]} empty="계좌 전체번호 대신 별칭·끝 4자리만 저장합니다." />
      </>}
      {ea.edit && <FormModal title="계좌" fields={ACCOUNT_FIELDS} initial={ea.edit.isNew ? { openingDate: today() } : ea.edit.item} onSave={ea.commit} onClose={ea.close} onDelete={!ea.edit.isNew && ea.remove} />}
      {el.edit && <LedgerModal el={el} accounts={accounts} type={ledgerType} />}
      {epl.edit && <FormModal title="자금 계획" fields={PLAN_FIELDS(accounts)} initial={epl.edit.isNew ? { date: today(), type: "지급예정", repeat: "없음", done: "예정", accountId: accounts[0]?.id } : epl.edit.item} onSave={epl.commit} onClose={epl.close} onDelete={!epl.edit.isNew && epl.remove} />}
    </div>
  );
}

// 구분(수입/지출/이체)에 따라 입력 항목이 바뀌는 원장 입력창
function LedgerModal({ el, accounts, type }) {
  const initial = el.edit.isNew ? { date: today(), accountId: accounts[0]?.id, evidence: "이체확인증", type } : el.edit.item;
  return (
    <FormModal title={el.edit.isNew ? `${type} 기록` : "입출금 수정"} fields={(f) => LEDGER_FIELDS(accounts, f.type || "지출")} initial={initial}
      onSave={(f) => el.commit(f.type === "이체" ? { ...f, category: "" } : { ...f, toAccountId: "" })}
      onClose={el.close} onDelete={!el.edit.isNew && el.remove} />
  );
}

/* ══════════════════════ 4. 결재관리 ══════════════════════ */
const DOC_KINDS = ["지출결의서", "품의서", "구매요청서", "계약 검토", "휴가·근태", "출장", "일반 기안"];
const DEFAULT_LINE = "변재선 재무이사, 이경연 대표";
const STATUS_COLOR = { 대기: "#64748b", 진행: "#2563eb", 승인: "#16a34a", 반려: "#dc2626", 회수: "#94a3b8" };

function ApprovalPage({ userName, isAdmin }) {
  const [docs, saveD] = useStore(KEYS.approvals);
  const [accounts] = useStore(KEYS.accounts);
  const [, saveL] = useStore(KEYS.ledger);
  const [box, setBox] = useState("todo");
  const [draft, setDraft] = useState(null);
  const [view, setView] = useState(null);
  const [comment, setComment] = useState("");

  const curStep = (d) => (d.steps || []).find(s => s.result === "대기");
  const isMyTurn = (d) => { const s = curStep(d); return d.status !== "반려" && d.status !== "회수" && s && (s.name.includes(userName) || userName.includes(s.name.split(" ").pop())); };
  const lists = {
    todo: docs.filter(isMyTurn),
    mine: docs.filter(d => d.drafter === userName),
    progress: docs.filter(d => d.status === "진행" || d.status === "대기"),
    done: docs.filter(d => d.status === "승인" || d.status === "반려" || d.status === "회수"),
    all: docs,
  };
  const rows = [...lists[box]].sort((a, b) => (b.createdAtISO || "").localeCompare(a.createdAtISO || ""));

  const submit = (f) => {
    const names = String(f.line || "").split(/[,>→]/).map(s => s.trim()).filter(Boolean);
    if (!names.length) { alert("결재선을 입력하세요."); return; }
    const no = `JS-${today().replace(/-/g, "").slice(2)}-${String(docs.filter(d => (d.no || "").includes(today().replace(/-/g, "").slice(2))).length + 1).padStart(3, "0")}`;
    const doc = { ...f, id: uid(), no, drafter: userName, status: "진행", createdAt: nowStr(), createdAtISO: new Date().toISOString(),
      steps: names.map((n, i) => ({ order: i + 1, name: n, result: "대기", at: "", comment: "" })), history: [{ at: nowStr(), who: userName, act: "상신" }] };
    saveD(prev => [doc, ...prev]); setDraft(null);
  };

  const act = (d, result) => {
    if (result === "반려" && !comment.trim()) { alert("반려 사유를 입력하세요."); return; }
    saveD(prev => prev.map(x => {
      if (x.id !== d.id) return x;
      const steps = x.steps.map(s => s === curStep(x) || (s.order === curStep(x)?.order) ? { ...s, result, at: nowStr(), comment, actor: userName } : s);
      const status = result === "반려" ? "반려" : steps.every(s => s.result === "승인") ? "승인" : "진행";
      const stepName = curStep(x)?.name || "";
      const proxy = stepName && !stepName.includes(userName) ? ` (${stepName} 단계 대리)` : "";
      return { ...x, steps, status, history: [...(x.history || []), { at: nowStr(), who: userName, act: result + proxy, comment }] };
    }));
    setComment(""); setView(null);
  };
  const withdraw = (d) => { if (!confirm("결재를 회수할까요?")) return; saveD(prev => prev.map(x => x.id === d.id ? { ...x, status: "회수", history: [...(x.history || []), { at: nowStr(), who: userName, act: "회수" }] } : x)); setView(null); };
  const toLedger = (d) => {
    if (!accounts.length) { alert("자금관리 > 계좌를 먼저 등록하세요."); return; }
    if (!confirm(`'${d.title}' ${won(d.amount)}을 자금관리 지출 원장에 기록할까요?`)) return;
    saveL(prev => [{ id: uid(), date: d.payDate || today(), type: "지출", accountId: accounts[0].id, category: d.category || "기타 지출", amount: num(d.amount), counterparty: d.vendor || "", memo: `[결재 ${d.no}] ${d.title}`, approvalId: d.no, evidence: "이체확인증", createdAt: nowStr(), createdBy: userName }, ...prev]);
    saveD(prev => prev.map(x => x.id === d.id ? { ...x, ledgerLinked: true, history: [...(x.history || []), { at: nowStr(), who: userName, act: "자금원장 반영" }] } : x));
    setView(null);
  };

  const live = view && docs.find(x => x.id === view.id);
  const boxes = [["todo", "📥 내 결재 대기", lists.todo.length], ["mine", "📤 내가 올린 문서", lists.mine.length], ["progress", "⏳ 진행중", lists.progress.length], ["done", "✅ 완료", lists.done.length], ["all", "📚 전체", docs.length]];

  return (
    <div>
      <SectionHead title="전자결재">
        <button style={btn()} onClick={() => setDraft({ kind: "지출결의서", line: DEFAULT_LINE, payDate: today() })}>✍️ 기안 작성</button>
      </SectionHead>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {boxes.map(([k, l, n]) => (
          <button key={k} onClick={() => setBox(k)} style={{ ...btn(box === k ? C.ink : "#fff", box === k ? "#fff" : C.ink) }}>
            {l} <span style={{ marginLeft: 4, padding: "0 6px", borderRadius: 999, background: k === "todo" && n ? "#dc2626" : box === k ? "rgba(255,255,255,.2)" : "#f1f5f9", color: k === "todo" && n ? "#fff" : "inherit" }}>{n}</span>
          </button>))}
      </div>
      <Table rows={rows} cols={[
        { l: "문서번호", k: "no" }, { l: "종류", k: "kind" }, { l: "제목", r: r => <a onClick={() => { setView(r); setComment(""); }} style={{ color: C.main2, fontWeight: 800, cursor: "pointer" }}>{r.title}</a> },
        { l: "기안자", k: "drafter" }, { l: "금액", right: true, r: r => r.amount ? won(r.amount) : "-" },
        { l: "결재선", r: r => <span style={{ fontSize: 11 }}>{(r.steps || []).map((s, i) => <span key={i} style={{ color: s.result === "승인" ? "#16a34a" : s.result === "반려" ? "#dc2626" : s === curStep(r) ? "#2563eb" : C.sub, fontWeight: s === curStep(r) ? 900 : 600 }}>{i ? " → " : ""}{s.name}{s.result === "승인" ? "✓" : s.result === "반려" ? "✕" : ""}</span>)}</span> },
        { l: "상태", r: r => <Pill color={STATUS_COLOR[r.status]}>{r.status}</Pill> }, { l: "상신일", r: r => (r.createdAt || "").split(" ").slice(0, 3).join(" ") },
      ]} empty={box === "todo" ? "결재할 문서가 없습니다." : "문서가 없습니다."} />

      {draft && <FormModal title="기안 작성" initial={draft} onClose={() => setDraft(null)} onSave={submit} fields={[
        { k: "kind", l: "문서 종류", type: "select", req: true, options: DOC_KINDS },
        { k: "title", l: "제목", req: true, full: true },
        { k: "amount", l: "금액 (지출 관련)", type: "money" },
        { k: "category", l: "지출 계정", type: "select", options: OUT_CATS },
        { k: "vendor", l: "거래처" },
        { k: "payDate", l: "지급(희망)일", type: "date" },
        { k: "line", l: "결재선 (쉼표로 순서대로)", req: true, full: true, placeholder: DEFAULT_LINE },
        { k: "body", l: "내용", type: "textarea", req: true, full: true, placeholder: "목적 / 내역 / 산출근거 / 기대효과" },
        { k: "attach", l: "첨부 링크 (웹하드·드라이브)", full: true, placeholder: "https://..." },
      ]} />}

      {live && (
        <div onClick={() => setView(null)} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.55)", zIndex: 10050, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "#fff", borderRadius: 14, width: "100%", maxWidth: 720, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ padding: "14px 18px", borderBottom: `1px solid ${C.line}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div><div style={{ fontSize: 11, color: C.sub }}>{live.no} · {live.kind}</div><div style={{ fontSize: 16, fontWeight: 900 }}>{live.title}</div></div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}><Pill color={STATUS_COLOR[live.status]}>{live.status}</Pill><button onClick={() => window.print()} style={btn("#fff", C.ink)}>🖨</button><button onClick={() => setView(null)} style={btn("#fff", C.ink)}>✕</button></div>
            </div>
            <div style={{ padding: 18 }}>
              {/* 결재란 */}
              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 14, overflowX: "auto" }}>
                <table style={{ borderCollapse: "collapse", fontSize: 11, textAlign: "center" }}><tbody>
                  <tr><td rowSpan={3} style={{ border: "1px solid #94a3b8", padding: "4px 6px", writingMode: "vertical-rl", fontWeight: 800, background: "#f8fafc" }}>결재</td>
                    <td style={{ border: "1px solid #94a3b8", padding: "4px 10px", background: "#f8fafc", fontWeight: 800 }}>기안</td>
                    {live.steps.map((s, i) => <td key={i} style={{ border: "1px solid #94a3b8", padding: "4px 10px", background: "#f8fafc", fontWeight: 800, minWidth: 70 }}>{s.name}</td>)}</tr>
                  <tr><td style={{ border: "1px solid #94a3b8", height: 38, color: C.main, fontWeight: 900 }}>{live.drafter}</td>
                    {live.steps.map((s, i) => <td key={i} style={{ border: "1px solid #94a3b8", height: 38, fontWeight: 900, color: s.result === "승인" ? "#16a34a" : s.result === "반려" ? "#dc2626" : "#cbd5e1" }}>{s.result === "대기" ? "" : s.result}</td>)}</tr>
                  <tr><td style={{ border: "1px solid #94a3b8", fontSize: 10, color: C.sub, padding: 2 }}>{(live.createdAt || "").split(" ").slice(1, 3).join("")}</td>
                    {live.steps.map((s, i) => <td key={i} style={{ border: "1px solid #94a3b8", fontSize: 10, color: C.sub, padding: 2 }}>{s.at ? s.at.split(" ").slice(1, 3).join("") : ""}</td>)}</tr>
                </tbody></table>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 8, fontSize: 12, marginBottom: 12 }}>
                {[["기안자", live.drafter], ["상신일", live.createdAt], ["금액", live.amount ? won(live.amount) : "-"], ["계정", live.category], ["거래처", live.vendor], ["지급일", live.payDate]].filter(x => x[1]).map(([l, v]) => (
                  <div key={l} style={{ background: "#f8fafc", borderRadius: 8, padding: "6px 10px" }}><div style={{ color: C.sub, fontSize: 10, fontWeight: 800 }}>{l}</div><div style={{ fontWeight: 800 }}>{v}</div></div>))}
              </div>
              <div style={{ whiteSpace: "pre-wrap", fontSize: 13, lineHeight: 1.7, border: `1px solid ${C.line}`, borderRadius: 10, padding: 14, minHeight: 80 }}>{live.body}</div>
              {live.attach && <div style={{ marginTop: 8, fontSize: 12 }}>📎 <a href={live.attach} target="_blank" rel="noopener noreferrer">{live.attach}</a></div>}
              <div style={{ marginTop: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 900, marginBottom: 6 }}>🕘 처리 이력</div>
                {(live.history || []).map((h, i) => <div key={i} style={{ fontSize: 12, padding: "4px 0", borderBottom: "1px dashed #e2e8f0" }}><span style={{ color: C.sub }}>{h.at}</span> · <b>{h.who}</b> {h.act}{h.comment && <span style={{ color: C.sub }}> — {h.comment}</span>}</div>)}
              </div>
              {(isMyTurn(live) || (isAdmin && curStep(live) && live.status === "진행")) && (
                <div style={{ marginTop: 14, background: "#f0fdfa", border: "1px solid #99f6e4", borderRadius: 10, padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 6 }}>현재 결재 단계: {curStep(live)?.name}{!isMyTurn(live) && <span style={{ color: "#ea580c" }}> (관리자 대리 처리 — 처리자 {userName}으로 기록)</span>}</div>
                  <textarea value={comment} onChange={e => setComment(e.target.value)} rows={2} placeholder="의견 (반려 시 필수)" style={{ ...inp, resize: "vertical" }} />
                  <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 8 }}>
                    <button onClick={() => act(live, "반려")} style={btn("#dc2626")}>반려</button>
                    <button onClick={() => act(live, "승인")} style={btn("#16a34a")}>승인</button>
                  </div>
                </div>)}
              <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 12 }}>
                {live.drafter === userName && live.status === "진행" && !live.steps.some(s => s.result !== "대기") && <button onClick={() => withdraw(live)} style={btn("#fff", C.ink)}>회수</button>}
                {live.status === "승인" && num(live.amount) > 0 && !live.ledgerLinked && <button onClick={() => toLedger(live)} style={btn(C.main)}>💰 자금 원장에 지출 반영</button>}
                {live.ledgerLinked && <Pill color="#7c3aed">자금 원장 반영됨</Pill>}
              </div>
            </div>
          </div>
        </div>)}
    </div>
  );
}

/* ══════════════════════ 요약 ══════════════════════ */
function SummaryPage({ userName, go }) {
  const [vehicles] = useStore(KEYS.vehicles);
  const [policies] = useStore(KEYS.policies);
  const [accounts] = useStore(KEYS.accounts);
  const [ledger] = useStore(KEYS.ledger);
  const [plans] = useStore(KEYS.plans);
  const [docs] = useStore(KEYS.approvals);
  const expiries = [
    ...vehicles.filter(v => v.status !== "매각/반납").flatMap(v => [["자동차보험", v.insExpire], ["정기검사", v.inspectExpire], ["리스·렌트", v.leaseExpire]].filter(x => x[1]).map(([l, d]) => ({ what: `🚗 ${v.plate} ${l}`, d, to: "vehicle" }))),
    ...policies.map(p => ({ what: `🛡 ${p.kind} · ${p.insurer}`, d: p.end, to: "insurance" })),
    ...plans.filter(p => p.done !== "완료").map(p => ({ what: `💰 ${p.type} ${p.title} ${won(p.amount)}`, d: p.date, to: "fund" })),
  ].map(x => ({ ...x, n: dday(x.d) })).filter(x => x.n != null && x.n <= 45).sort((a, b) => a.n - b.n);
  const bal = accountBalances(accounts, ledger).reduce((s, a) => s + a.balance, 0);
  const m = today().slice(0, 7);
  const mOut = ledger.filter(t => t.type === "지출" && (t.date || "").startsWith(m)).reduce((s, t) => s + num(t.amount), 0);
  const pending = docs.filter(d => d.status === "진행");
  const mine = pending.filter(d => { const s = (d.steps || []).find(x => x.result === "대기"); return s && (s.name.includes(userName) || userName.includes(s.name.split(" ").pop())); });

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10, marginBottom: 12 }}>
        {[["vehicle", "🚗 차량", `${vehicles.filter(v => v.status !== "매각/반납").length}대`, "운행 차량"],
          ["insurance", "🛡 보험", `${policies.filter(p => (dday(p.end) ?? 1) >= 0).length}건`, "유효 계약"],
          ["fund", "💰 자금", won(bal), `이번달 지출 ${won(mOut)}`],
          ["approval", "🖋 결재", `${mine.length}건`, `내 차례 · 진행 ${pending.length}건`]].map(([k, l, v, s]) => (
          <div key={k} onClick={() => go(k)} style={{ ...card, cursor: "pointer" }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: C.sub }}>{l}</div>
            <div style={{ fontSize: 20, fontWeight: 900, marginTop: 4, color: k === "approval" && mine.length ? "#dc2626" : C.ink }}>{v}</div>
            <div style={{ fontSize: 11, color: C.sub, marginTop: 2 }}>{s}</div>
          </div>))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 10 }}>
        <div style={card}>
          <div style={{ fontWeight: 900, fontSize: 13, marginBottom: 8 }}>⏰ 45일 내 만기·예정</div>
          {expiries.length === 0 ? <Empty text="임박한 만기·예정이 없습니다." /> : expiries.map((x, i) => (
            <div key={i} onClick={() => go(x.to)} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "7px 0", borderBottom: "1px dashed #e2e8f0", fontSize: 12, cursor: "pointer" }}>
              <span>{x.what}</span><span style={{ whiteSpace: "nowrap" }}>{x.d} <Pill color={ddayColor(x.n)}>{ddayLabel(x.n)}</Pill></span>
            </div>))}
        </div>
        <div style={card}>
          <div style={{ fontWeight: 900, fontSize: 13, marginBottom: 8 }}>🖋 결재 진행 현황</div>
          {pending.length === 0 ? <Empty text="진행중인 결재가 없습니다." /> : pending.slice(0, 10).map(d => {
            const s = (d.steps || []).find(x => x.result === "대기");
            return <div key={d.id} onClick={() => go("approval")} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "7px 0", borderBottom: "1px dashed #e2e8f0", fontSize: 12, cursor: "pointer" }}>
              <span><b>{d.title}</b> <span style={{ color: C.sub }}>({d.drafter})</span></span><span style={{ whiteSpace: "nowrap", color: "#2563eb", fontWeight: 800 }}>{s?.name} 대기</span>
            </div>;
          })}
        </div>
      </div>
    </div>
  );
}

/* ───────── 탭 ───────── */
function SubTabs({ tabs, value, onChange }) {
  return (
    <div style={{ display: "flex", gap: 4, marginBottom: 12, borderBottom: `1px solid ${C.line}`, overflowX: "auto" }}>
      {tabs.map(([k, l]) => (
        <button key={k} onClick={() => onChange(k)} style={{ padding: "8px 12px", border: "none", background: "transparent", cursor: "pointer", fontSize: 12, fontWeight: 800, whiteSpace: "nowrap",
          color: value === k ? C.main : C.sub, borderBottom: value === k ? `3px solid ${C.main}` : "3px solid transparent" }}>{l}</button>))}
    </div>
  );
}

export default function OfficeAdminModule({ currentUser }) {
  const userName = currentUser?.name || "사용자";
  const initial = (() => { try { const s = window.localStorage.getItem("jamsa_office_tab_collapsed"); return s || "summary"; } catch (e) { return "summary"; } })();
  const [tab, setTabState] = useState(initial);
  const setTab = (t) => { setTabState(t); try { window.localStorage.setItem("jamsa_office_tab_collapsed", t); } catch (e) {} };
  const TABS = [["summary", "📊 요약"], ["vehicle", "🚗 차량관리"], ["insurance", "🛡 보험관리"], ["fund", "💰 자금관리"], ["approval", "🖋 결재관리"]];
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", background: C.bg, fontFamily: "Pretendard, 'Noto Sans KR', system-ui, sans-serif" }}>
      <div style={{ background: `linear-gradient(135deg,${C.main},${C.main2})`, color: "#fff", padding: "10px 16px 0", flexShrink: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div><div style={{ fontSize: 16, fontWeight: 900 }}>🏢 경영지원</div><div style={{ fontSize: 11, opacity: .85 }}>차량 · 보험 · 자금 · 결재 — 클라우드 자동 동기화</div></div>
          <div style={{ fontSize: 11, opacity: .9 }}>{userName}</div>
        </div>
        <div style={{ display: "flex", gap: 2, marginTop: 8, overflowX: "auto" }}>
          {TABS.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} style={{ padding: "8px 14px", border: "none", borderRadius: "8px 8px 0 0", cursor: "pointer", fontSize: 12, fontWeight: 900, whiteSpace: "nowrap",
              background: tab === k ? C.bg : "rgba(255,255,255,.12)", color: tab === k ? C.main : "#fff" }}>{l}</button>))}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>
        <div style={{ maxWidth: 1280, margin: "0 auto" }}>
          {tab === "summary" && <SummaryPage userName={userName} go={setTab} />}
          {tab === "vehicle" && <VehiclePage userName={userName} />}
          {tab === "insurance" && <InsurancePage userName={userName} />}
          {tab === "fund" && <FundPage userName={userName} />}
          {tab === "approval" && <ApprovalPage userName={userName} isAdmin={["ADMIN", "CEO"].includes(String(currentUser?.role || "").toUpperCase())} />}
        </div>
      </div>
    </div>
  );
}
