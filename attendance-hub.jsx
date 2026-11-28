// 🕐 출퇴근관리 모듈 (#attend) — 패널 안에서 직원 출퇴근을 함께 관리
// 데이터: Supabase public.staff / public.attendance (BLE /attendance, 모바일 /m2 와 같은 테이블 공유)
// 근무기준·휴가: localStorage jamsa_attend_* → entry.jsx 가 kv_store 로 자동 동기화
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";

/* ───────── 설정 저장소 ───────── */
const K_RULES = "jamsa_attend_rules";
const K_LEAVES = "jamsa_attend_leaves";
const DEFAULT_RULES = { start: "09:30", end: "17:30", grace: 10, closedDays: [1], perStaff: {} }; // 월요일 휴관

const readJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v ?? d; } catch (e) { return d; } };
function useLocal(key, def) {
  const [v, setV] = useState(() => readJSON(key, def));
  useEffect(() => {
    const re = () => setV(readJSON(key, def));
    window.addEventListener("storage", re); window.addEventListener("focus", re);
    return () => { window.removeEventListener("storage", re); window.removeEventListener("focus", re); };
    // eslint-disable-next-line
  }, [key]);
  const save = useCallback((u) => setV(prev => {
    const next = typeof u === "function" ? u(prev) : u;
    try { localStorage.setItem(key, JSON.stringify(next)); } catch (e) { alert("저장 실패: " + e.message); }
    return next;
  }), [key]);
  return [v, save];
}

/* ───────── 시간 유틸 (KST) ───────── */
const kstDate = (d = new Date()) => new Date(new Date(d).toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
const ymd = (d) => { const x = kstDate(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const hm = (d) => d ? kstDate(d).toTimeString().slice(0, 5) : "";
const todayYmd = () => ymd(new Date());
const toMin = (s) => { const [h, m] = String(s || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const minOfDay = (d) => { const x = kstDate(d); return x.getHours() * 60 + x.getMinutes(); };
const fmtH = (min) => min > 0 ? `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}m` : "-";
const kstIso = (date, time) => new Date(`${date}T${time || "00:00"}:00+09:00`).toISOString();
const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
const dow = (date) => new Date(`${date}T12:00:00+09:00`).getUTCDay();
const daysOfMonth = (ym) => { const [y, m] = ym.split("-").map(Number); const n = new Date(y, m, 0).getDate(); return Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`); };
// 근로기준법 §54 휴게: 4h 이상 30분, 8h 이상 1시간
const breakFor = (span) => span >= 480 ? 60 : span >= 240 ? 30 : 0;
const isVoid = (r) => /^\[무효\]/.test(r?.note || "");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const LEAVE_TYPES = [
  { k: "연차", c: "#2563eb", paid: true }, { k: "반차", c: "#0891b2", paid: true }, { k: "병가", c: "#9333ea", paid: false },
  { k: "공가", c: "#0d9488", paid: true }, { k: "휴무", c: "#64748b", paid: false }, { k: "결근", c: "#dc2626", paid: false },
];
const leaveColor = (t) => (LEAVE_TYPES.find(x => x.k === t) || {}).c || "#64748b";

/* ───────── 근태 판정 ───────── */
function ruleFor(rules, staffId) { return { ...rules, ...(rules.perStaff?.[staffId] || {}) }; }
function judge(rec, rule) {
  if (!rec) return null;
  const inM = minOfDay(rec.checked_in_at);
  const outM = rec.checked_out_at ? minOfDay(rec.checked_out_at) : null;
  const late = Math.max(0, inM - toMin(rule.start) - Number(rule.grace || 0));
  const early = outM != null ? Math.max(0, toMin(rule.end) - outM) : 0;
  const end = rec.checked_out_at ? new Date(rec.checked_out_at) : new Date();
  const span = Math.max(0, (end - new Date(rec.checked_in_at)) / 60000);
  const work = Math.max(0, span - breakFor(span));
  const over = outM != null ? Math.max(0, outM - toMin(rule.end)) : 0;
  return { late, early, work, over, open: !rec.checked_out_at };
}

/* ───────── 공통 UI ───────── */
const C = { main: "#059669", main2: "#0891b2", ink: "#0f172a", sub: "#64748b", line: "#e2e8f0", bg: "#f1f5f9" };
const card = { background: "#fff", border: `1px solid ${C.line}`, borderRadius: 12, padding: 14 };
const btn = (bg = C.main, fg = "#fff") => ({ padding: "7px 12px", borderRadius: 8, border: bg === "#fff" ? `1px solid ${C.line}` : "none", background: bg, color: fg, fontSize: 12, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" });
const inp = { padding: "7px 9px", borderRadius: 8, border: `1px solid ${C.line}`, fontSize: 13, fontFamily: "inherit", background: "#fff", boxSizing: "border-box" };
const th = { padding: "7px 8px", fontSize: 11, color: C.sub, fontWeight: 800, textAlign: "left", borderBottom: `1px solid ${C.line}`, whiteSpace: "nowrap", background: "#f8fafc", position: "sticky", top: 0 };
const td = { padding: "7px 8px", fontSize: 12, borderBottom: "1px solid #f1f5f9", whiteSpace: "nowrap" };
const Pill = ({ color, children }) => <span style={{ display: "inline-block", padding: "2px 8px", borderRadius: 999, background: color + "1a", color, fontSize: 11, fontWeight: 800, whiteSpace: "nowrap" }}>{children}</span>;
const Stat = ({ label, value, color = C.ink }) => (
  <div style={{ ...card, padding: "10px 12px", minWidth: 0 }}>
    <div style={{ fontSize: 11, color: C.sub, fontWeight: 700 }}>{label}</div>
    <div style={{ fontSize: 22, fontWeight: 900, color, marginTop: 2 }}>{value}</div>
  </div>
);
function Modal({ title, onClose, children }) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.55)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ ...card, width: "100%", maxWidth: 440, maxHeight: "90vh", overflowY: "auto", padding: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ fontSize: 15, fontWeight: 900 }}>{title}</div>
          <button onClick={onClose} style={btn("#fff", C.ink)}>닫기</button>
        </div>
        {children}
      </div>
    </div>
  );
}
const Field = ({ label, children }) => <label style={{ display: "block", marginBottom: 10 }}><div style={{ fontSize: 11, fontWeight: 800, color: C.sub, marginBottom: 4 }}>{label}</div>{children}</label>;

function downloadCSV(name, header, rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "﻿" + [header.map(esc).join(","), ...rows.map(r => r.map(esc).join(","))].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `${name}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ───────── Supabase 데이터 훅 ───────── */
function useAttendanceData(rangeFrom) {
  const [sb, setSb] = useState(() => window.__supabase || null);
  const [staff, setStaff] = useState([]);
  const [depts, setDepts] = useState([]);
  const [recs, setRecs] = useState([]);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [lastAt, setLastAt] = useState(null);

  useEffect(() => { // entry.jsx 가 늦게 붙여주는 경우 대기
    if (sb) return;
    const t = setInterval(() => { if (window.__supabase) { setSb(window.__supabase); clearInterval(t); } }, 500);
    return () => clearInterval(t);
  }, [sb]);

  const load = useCallback(async () => {
    if (!sb) return;
    try {
      const [s, d, a] = await Promise.all([
        sb.from("staff").select("*").order("name"),
        sb.from("beacon_dept").select("*").order("id"),
        sb.from("attendance").select("*").gte("checked_in_at", kstIso(rangeFrom, "00:00")).order("checked_in_at", { ascending: false }).limit(5000),
      ]);
      if (s.error) throw s.error; if (a.error) throw a.error;
      setStaff(s.data || []); setDepts(d.data || []); setRecs(a.data || []);
      setErr(""); setLastAt(new Date());
    } catch (e) { setErr(e.message || String(e)); }
    finally { setLoading(false); }
  }, [sb, rangeFrom]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    let ch = null;
    try { if (sb) ch = sb.channel("attend-hub").on("postgres_changes", { event: "*", schema: "public", table: "attendance" }, () => load()).subscribe(); } catch (e) {}
    return () => { clearInterval(t); try { if (ch) sb.removeChannel(ch); } catch (e) {} };
  }, [load, sb]);

  return { sb, staff, depts, recs, err, loading, lastAt, reload: load };
}

/* ═════════════ 1) 오늘 출퇴근 보드 ═════════════ */
function TodayBoard({ data, rules, leaves, userName }) {
  const { sb, staff, depts, recs, reload } = data;
  const [busy, setBusy] = useState(null);
  const [now, setNow] = useState(new Date());
  const [q, setQ] = useState("");
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  const today = todayYmd();
  const closedToday = (rules.closedDays || []).includes(dow(today));
  const active = staff.filter(s => s.active !== false && s.is_active !== false);
  const deptName = (id) => (depts.find(d => d.id === id) || {}).name || "";

  const rows = active.map(s => {
    const mine = recs.filter(r => r.staff_id === s.id && r.work_date === today && !isVoid(r)).sort((a, b) => new Date(a.checked_in_at) - new Date(b.checked_in_at));
    const first = mine[0]; const last = mine[mine.length - 1];
    const open = mine.find(r => !r.checked_out_at);
    const leave = leaves.find(l => l.staffId === s.id && l.date === today);
    const rule = ruleFor(rules, s.id);
    const j = first ? judge({ ...first, checked_out_at: open ? null : last.checked_out_at }, rule) : null;
    let st = "미출근", color = "#94a3b8";
    if (open) { st = "근무중"; color = "#059669"; }
    else if (first) { st = "퇴근"; color = "#2563eb"; }
    else if (leave) { st = leave.type; color = leaveColor(leave.type); }
    else if (!closedToday && minOfDay(now) > toMin(rule.start) + Number(rule.grace || 0)) { st = "미출근(지각)"; color = "#dc2626"; }
    const work = mine.reduce((sum, r) => { const sp = Math.max(0, ((r.checked_out_at ? new Date(r.checked_out_at) : now) - new Date(r.checked_in_at)) / 60000); return sum + sp; }, 0);
    return { s, first, last, open, leave, rule, j, st, color, work: Math.max(0, work - breakFor(work)) };
  }).filter(r => !q || r.s.name.includes(q));

  const cnt = (f) => rows.filter(f).length;
  const punch = async (row, kind) => {
    if (!sb) return alert("서버 연결 전입니다. 잠시 후 다시 시도하세요.");
    const label = kind === "in" ? "출근" : "퇴근";
    if (!confirm(`${row.s.name}님 ${label} 처리할까요?\n${hm(new Date())}`)) return;
    setBusy(row.s.id);
    try {
      if (kind === "in") {
        const { error } = await sb.from("attendance").insert({ staff_id: row.s.id, source: "panel", note: `패널 출근 (${userName})`, device_name: "jamsa-panel" });
        if (error) throw error;
      } else {
        const { error } = await sb.from("attendance").update({ checked_out_at: new Date().toISOString() }).eq("id", row.open.id);
        if (error) throw error;
      }
      await reload();
    } catch (e) { alert(`${label} 실패: ${e.message}`); }
    finally { setBusy(null); }
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, color: C.ink }}>{hm(now)}</div>
          <div style={{ fontSize: 12, color: C.sub }}>{today} ({WEEK[dow(today)]}) · 기준 {rules.start}~{rules.end} · 지각유예 {rules.grace}분</div>
        </div>
        {closedToday && <Pill color="#ea580c">오늘은 휴관일 — 출근자만 집계</Pill>}
        <input placeholder="이름 검색" value={q} onChange={e => setQ(e.target.value)} style={{ ...inp, marginLeft: "auto", width: 140 }} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(110px,1fr))", gap: 8, marginBottom: 14 }}>
        <Stat label="전체 직원" value={rows.length} />
        <Stat label="근무중" value={cnt(r => r.st === "근무중")} color="#059669" />
        <Stat label="퇴근" value={cnt(r => r.st === "퇴근")} color="#2563eb" />
        <Stat label="지각" value={cnt(r => r.j?.late > 0)} color="#ea580c" />
        <Stat label="미출근" value={cnt(r => r.st.startsWith("미출근"))} color="#dc2626" />
        <Stat label="휴가·휴무" value={cnt(r => !!r.leave && !r.first)} color="#7c3aed" />
      </div>
      {rows.length === 0 && <div style={{ ...card, textAlign: "center", color: C.sub }}>등록된 직원이 없습니다 — ⚙️ 근무기준·직원 탭에서 직원을 추가하세요.</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 10 }}>
        {rows.map(r => (
          <div key={r.s.id} style={{ ...card, borderTop: `4px solid ${r.color}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 900 }}>{r.s.name}</div>
                <div style={{ fontSize: 11, color: C.sub }}>{deptName(r.s.dept_id)}{r.s.is_part_time ? " · 알바" : ""}</div>
              </div>
              <Pill color={r.color}>{r.st}</Pill>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 4, margin: "10px 0", fontSize: 12 }}>
              <div><div style={{ color: C.sub, fontSize: 10 }}>출근</div><b>{r.first ? hm(r.first.checked_in_at) : "--:--"}</b></div>
              <div><div style={{ color: C.sub, fontSize: 10 }}>퇴근</div><b>{r.first && !r.open && r.last.checked_out_at ? hm(r.last.checked_out_at) : "--:--"}</b></div>
              <div><div style={{ color: C.sub, fontSize: 10 }}>실근무</div><b>{fmtH(r.work)}</b></div>
            </div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", minHeight: 20, marginBottom: 8 }}>
              {r.j?.late > 0 && <Pill color="#ea580c">지각 {r.j.late}분</Pill>}
              {r.j && !r.j.open && r.j.early > 0 && <Pill color="#ca8a04">조퇴 {r.j.early}분</Pill>}
              {r.j && !r.j.open && r.j.over > 0 && <Pill color="#7c3aed">연장 {r.j.over}분</Pill>}
              {r.first?.source && <Pill color="#64748b">{r.first.source}</Pill>}
            </div>
            {r.open
              ? <button disabled={busy === r.s.id} onClick={() => punch(r, "out")} style={{ ...btn("#2563eb"), width: "100%", padding: 11, fontSize: 14 }}>🏠 퇴근하기</button>
              : <button disabled={busy === r.s.id} onClick={() => punch(r, "in")} style={{ ...btn(C.main), width: "100%", padding: 11, fontSize: 14 }}>{r.first ? "🔁 재출근" : "✅ 출근하기"}</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ═════════════ 2) 월별 근태표 ═════════════ */
function MonthSheet({ data, rules, leaves }) {
  const { staff, recs } = data;
  const [ym, setYm] = useState(todayYmd().slice(0, 7));
  const days = daysOfMonth(ym);
  const today = todayYmd();
  const active = staff.filter(s => s.active !== false && s.is_active !== false);

  const table = useMemo(() => active.map(s => {
    const rule = ruleFor(rules, s.id);
    const t = { days: 0, late: 0, lateMin: 0, early: 0, absent: 0, leave: 0, work: 0, over: 0, open: 0 };
    const cells = days.map(d => {
      const mine = recs.filter(r => r.staff_id === s.id && r.work_date === d && !isVoid(r)).sort((a, b) => new Date(a.checked_in_at) - new Date(b.checked_in_at));
      const lv = leaves.find(l => l.staffId === s.id && l.date === d);
      if (mine.length) {
        const first = mine[0], last = mine[mine.length - 1];
        const j = judge({ ...first, checked_out_at: last.checked_out_at }, rule);
        t.days++; if (j.late > 0) { t.late++; t.lateMin += j.late; } if (!j.open && j.early > 0) t.early++;
        t.work += j.work; t.over += j.over; if (j.open && d < today) t.open++;
        return { kind: "work", j, inT: hm(first.checked_in_at), outT: last.checked_out_at ? hm(last.checked_out_at) : "" };
      }
      if (lv) { if (lv.type === "결근") t.absent++; else t.leave++; return { kind: "leave", type: lv.type }; }
      if (d < today && d >= (rules.trackFrom || today) && !(rules.closedDays || []).includes(dow(d)) && (!s.hired_at || d >= s.hired_at)) { t.absent++; return { kind: "absent" }; }
      return { kind: (rules.closedDays || []).includes(dow(d)) ? "closed" : "none" };
    });
    return { s, cells, t };
  }), [active, recs, leaves, rules, days, today]);

  const exportCSV = () => {
    downloadCSV(`근태표_${ym}`,
      ["이름", "출근일수", "지각(회)", "지각(분)", "조퇴(회)", "결근(일)", "휴가(일)", "실근무(시간)", "연장(시간)", ...days.map(d => d.slice(8))],
      table.map(({ s, cells, t }) => [s.name, t.days, t.late, t.lateMin, t.early, t.absent, t.leave, (t.work / 60).toFixed(1), (t.over / 60).toFixed(1),
        ...cells.map(c => c.kind === "work" ? `${c.inT}-${c.outT || "?"}` : c.kind === "leave" ? c.type : c.kind === "absent" ? "결근" : "")]));
  };
  const shift = (n) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); setYm(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); };

  return (
    <div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <button onClick={() => shift(-1)} style={btn("#fff", C.ink)}>◀</button>
        <input type="month" value={ym} onChange={e => e.target.value && setYm(e.target.value)} style={inp} />
        <button onClick={() => shift(1)} style={btn("#fff", C.ink)}>▶</button>
        <span style={{ fontSize: 11, color: C.sub }}>미기록 근무일은 결근으로 집계(집계 시작일 {rules.trackFrom} 이후 · 휴관일·입사 전 제외) · 휴게시간 자동 차감(4h→30분, 8h→1시간)</span>
        <button onClick={exportCSV} style={{ ...btn(), marginLeft: "auto" }}>⬇ 급여용 CSV</button>
      </div>
      <div style={{ ...card, padding: 0, overflow: "auto", maxHeight: "62vh" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr>
            <th style={{ ...th, left: 0, zIndex: 2 }}>이름</th>
            {["출근", "지각", "조퇴", "결근", "휴가", "실근무", "연장"].map(h => <th key={h} style={th}>{h}</th>)}
            {days.map(d => <th key={d} style={{ ...th, textAlign: "center", color: dow(d) === 0 ? "#dc2626" : dow(d) === 6 ? "#2563eb" : C.sub }}>{d.slice(8)}<br />{WEEK[dow(d)]}</th>)}
          </tr></thead>
          <tbody>
            {table.map(({ s, cells, t }) => (
              <tr key={s.id}>
                <td style={{ ...td, fontWeight: 800, position: "sticky", left: 0, background: "#fff" }}>{s.name}</td>
                <td style={td}>{t.days}일</td>
                <td style={{ ...td, color: t.late ? "#ea580c" : C.sub }}>{t.late}회{t.lateMin ? ` (${t.lateMin}분)` : ""}</td>
                <td style={{ ...td, color: t.early ? "#ca8a04" : C.sub }}>{t.early}회</td>
                <td style={{ ...td, color: t.absent ? "#dc2626" : C.sub }}>{t.absent}일</td>
                <td style={td}>{t.leave}일</td>
                <td style={{ ...td, fontWeight: 800 }}>{fmtH(t.work)}</td>
                <td style={td}>{fmtH(t.over)}{t.open ? <span title="퇴근 미기록" style={{ color: "#dc2626" }}> ⚠{t.open}</span> : null}</td>
                {cells.map((c, i) => (
                  <td key={i} title={c.kind === "work" ? `${c.inT}~${c.outT || "퇴근 미기록"} · ${fmtH(c.j.work)}` : ""}
                    style={{ ...td, textAlign: "center", fontSize: 10, padding: "5px 3px", minWidth: 36,
                      background: c.kind === "work" ? (c.j.late ? "#fff7ed" : "#ecfdf5") : c.kind === "absent" ? "#fef2f2" : c.kind === "closed" ? "#f8fafc" : "#fff" }}>
                    {c.kind === "work" && <><b style={{ color: c.j.late ? "#ea580c" : "#047857" }}>{c.inT}</b><br /><span style={{ color: c.outT ? C.sub : "#dc2626" }}>{c.outT || "?"}</span></>}
                    {c.kind === "leave" && <b style={{ color: leaveColor(c.type) }}>{c.type}</b>}
                    {c.kind === "absent" && <b style={{ color: "#dc2626" }}>결근</b>}
                    {c.kind === "closed" && <span style={{ color: "#cbd5e1" }}>휴관</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ═════════════ 3) 기록 관리 (수기 입력·정정) ═════════════ */
function RecordsPage({ data, canManage, userName }) {
  const { sb, staff, recs, reload } = data;
  const [from, setFrom] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 14); return ymd(d); });
  const [to, setTo] = useState(todayYmd());
  const [sid, setSid] = useState("");
  const [edit, setEdit] = useState(null);
  const name = (id) => (staff.find(s => s.id === id) || {}).name || `#${id}`;
  const list = recs.filter(r => r.work_date >= from && r.work_date <= to && (!sid || String(r.staff_id) === sid));
  const openPast = recs.filter(r => !r.checked_out_at && r.work_date < todayYmd() && !isVoid(r));

  const save = async () => {
    const e = edit;
    if (!e.staff_id || !e.date || !e.inT) return alert("직원·날짜·출근시간은 필수입니다.");
    if (!e.reason?.trim()) return alert("정정 사유를 입력하세요. (근로기준법 §42 기록 보존)");
    const payload = {
      checked_in_at: kstIso(e.date, e.inT),
      checked_out_at: e.outT ? kstIso(e.outT < e.inT ? ymd(new Date(new Date(kstIso(e.date, "12:00")).getTime() + 86400000)) : e.date, e.outT) : null,
    };
    const stamp = `${todayYmd()} ${userName}: ${e.reason.trim()}`;
    try {
      if (e.id) {
        const prev = recs.find(r => r.id === e.id);
        const was = `원래 ${hm(prev.checked_in_at)}~${prev.checked_out_at ? hm(prev.checked_out_at) : "?"}`;
        const base = String(prev.note || "").replace(/^\[무효\]\s*/, "");
        const note = `${e.void ? "[무효] " : ""}${base ? base + " | " : ""}정정(${stamp}, ${was})`;
        const { error } = await sb.from("attendance").update({ ...payload, note }).eq("id", e.id);
        if (error) throw error;
      } else {
        const { error } = await sb.from("attendance").insert({ staff_id: Number(e.staff_id), ...payload, source: "manual", note: `수기등록(${stamp})`, device_name: "jamsa-panel" });
        if (error) throw error;
      }
      setEdit(null); reload();
    } catch (x) { alert("저장 실패: " + x.message); }
  };

  return (
    <div>
      {openPast.length > 0 && (
        <div style={{ ...card, borderColor: "#fecaca", background: "#fef2f2", marginBottom: 10, fontSize: 12 }}>
          ⚠ 퇴근 미기록 {openPast.length}건 — {openPast.slice(0, 6).map(r => `${name(r.staff_id)}(${r.work_date})`).join(", ")}{openPast.length > 6 ? " 외" : ""} · 아래 목록에서 ✏️ 정정하세요.
        </div>
      )}
      <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
        <input type="date" value={from} onChange={e => setFrom(e.target.value)} style={inp} /> ~
        <input type="date" value={to} onChange={e => setTo(e.target.value)} style={inp} />
        <select value={sid} onChange={e => setSid(e.target.value)} style={inp}>
          <option value="">전체 직원</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button onClick={() => downloadCSV(`출퇴근기록_${from}_${to}`, ["날짜", "이름", "출근", "퇴근", "실근무(분)", "출처", "메모"],
          list.map(r => { const sp = r.checked_out_at ? (new Date(r.checked_out_at) - new Date(r.checked_in_at)) / 60000 : 0; return [r.work_date, name(r.staff_id), hm(r.checked_in_at), hm(r.checked_out_at), Math.round(Math.max(0, sp - breakFor(sp))), r.source, r.note]; }))}
          style={btn("#fff", C.ink)}>⬇ CSV</button>
        {canManage && <button onClick={() => setEdit({ staff_id: sid || "", date: todayYmd(), inT: "09:30", outT: "17:30", reason: "" })} style={{ ...btn(), marginLeft: "auto" }}>＋ 수기 등록</button>}
      </div>
      <div style={{ ...card, padding: 0, overflow: "auto", maxHeight: "60vh" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr>{["날짜", "이름", "출근", "퇴근", "실근무", "출처", "메모", ""].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={8} style={{ ...td, textAlign: "center", color: C.sub, padding: 24 }}>기록이 없습니다</td></tr>}
            {list.map(r => {
              const sp = Math.max(0, ((r.checked_out_at ? new Date(r.checked_out_at) : new Date()) - new Date(r.checked_in_at)) / 60000);
              return (
                <tr key={r.id} style={{ opacity: isVoid(r) ? 0.45 : 1, textDecoration: isVoid(r) ? "line-through" : "none" }}>
                  <td style={td}>{r.work_date} ({WEEK[dow(r.work_date)]})</td>
                  <td style={{ ...td, fontWeight: 800 }}>{name(r.staff_id)}</td>
                  <td style={td}>{hm(r.checked_in_at)}</td>
                  <td style={{ ...td, color: r.checked_out_at ? C.ink : "#dc2626" }}>{r.checked_out_at ? hm(r.checked_out_at) : "미기록"}</td>
                  <td style={td}>{fmtH(sp - breakFor(sp))}</td>
                  <td style={td}><Pill color="#64748b">{r.source || "-"}</Pill></td>
                  <td style={{ ...td, whiteSpace: "normal", maxWidth: 320, fontSize: 11, color: C.sub }}>{r.note}</td>
                  <td style={td}>{canManage && <button onClick={() => setEdit({ id: r.id, staff_id: r.staff_id, date: r.work_date, inT: hm(r.checked_in_at), outT: hm(r.checked_out_at), reason: "", void: isVoid(r) })} style={btn("#fff", C.ink)}>✏️</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!canManage && <div style={{ fontSize: 11, color: C.sub, marginTop: 8 }}>기록 정정은 관리자·팀장만 가능합니다. 상단 📝 정정 버튼으로 정정 요청을 보내세요.</div>}
      {edit && (
        <Modal title={edit.id ? "출퇴근 기록 정정" : "출퇴근 수기 등록"} onClose={() => setEdit(null)}>
          <Field label="직원">
            <select disabled={!!edit.id} value={edit.staff_id} onChange={e => setEdit({ ...edit, staff_id: e.target.value })} style={{ ...inp, width: "100%" }}>
              <option value="">선택</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="근무일"><input type="date" value={edit.date} onChange={e => setEdit({ ...edit, date: e.target.value })} style={{ ...inp, width: "100%" }} /></Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <Field label="출근"><input type="time" value={edit.inT} onChange={e => setEdit({ ...edit, inT: e.target.value })} style={{ ...inp, width: "100%" }} /></Field>
            <Field label="퇴근 (비우면 근무중)"><input type="time" value={edit.outT} onChange={e => setEdit({ ...edit, outT: e.target.value })} style={{ ...inp, width: "100%" }} /></Field>
          </div>
          <Field label="사유 (필수 · 기록에 남음)"><input value={edit.reason} onChange={e => setEdit({ ...edit, reason: e.target.value })} placeholder="예: 퇴근 태그 누락, 본인 확인" style={{ ...inp, width: "100%" }} /></Field>
          {edit.id && <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, marginBottom: 12 }}><input type="checkbox" checked={!!edit.void} onChange={e => setEdit({ ...edit, void: e.target.checked })} /> 이 기록을 무효 처리 (중복·오태그 — 집계에서 제외, 기록은 보존)</label>}
          <button onClick={save} style={{ ...btn(), width: "100%", padding: 10 }}>저장</button>
        </Modal>
      )}
    </div>
  );
}

/* ═════════════ 4) 휴가·결근 ═════════════ */
function LeavePage({ data, leaves, setLeaves, canManage, userName }) {
  const { staff } = data;
  const [f, setF] = useState({ staffId: "", from: todayYmd(), to: todayYmd(), type: "연차", memo: "" });
  const [ym, setYm] = useState(todayYmd().slice(0, 7));
  const name = (id) => (staff.find(s => s.id === id) || {}).name || `#${id}`;
  const add = () => {
    if (!f.staffId) return alert("직원을 선택하세요.");
    if (f.to < f.from) return alert("기간을 확인하세요.");
    const items = []; let d = f.from;
    while (d <= f.to) { items.push({ id: uid(), staffId: Number(f.staffId), date: d, type: f.type, memo: f.memo, by: userName, at: new Date().toISOString() }); d = ymd(new Date(new Date(kstIso(d, "12:00")).getTime() + 86400000)); }
    setLeaves(prev => [...prev.filter(l => !(l.staffId === Number(f.staffId) && items.some(i => i.date === l.date))), ...items]);
    setF({ ...f, memo: "" });
  };
  const list = leaves.filter(l => l.date.startsWith(ym)).sort((a, b) => a.date.localeCompare(b.date));
  const yearUse = (id) => leaves.filter(l => l.staffId === id && l.date.startsWith(todayYmd().slice(0, 4))).reduce((s, l) => s + (l.type === "연차" ? 1 : l.type === "반차" ? 0.5 : 0), 0);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(260px,340px) 1fr", gap: 12, alignItems: "start" }}>
      <div style={card}>
        <div style={{ fontWeight: 900, marginBottom: 10 }}>휴가·결근 등록</div>
        {!canManage ? <div style={{ fontSize: 12, color: C.sub }}>관리자·팀장만 등록할 수 있습니다.</div> : <>
          <Field label="직원"><select value={f.staffId} onChange={e => setF({ ...f, staffId: e.target.value })} style={{ ...inp, width: "100%" }}><option value="">선택</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <Field label="시작"><input type="date" value={f.from} onChange={e => setF({ ...f, from: e.target.value, to: e.target.value > f.to ? e.target.value : f.to })} style={{ ...inp, width: "100%" }} /></Field>
            <Field label="종료"><input type="date" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} style={{ ...inp, width: "100%" }} /></Field>
          </div>
          <Field label="구분"><div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>{LEAVE_TYPES.map(t => <button key={t.k} onClick={() => setF({ ...f, type: t.k })} style={btn(f.type === t.k ? t.c : "#fff", f.type === t.k ? "#fff" : C.ink)}>{t.k}</button>)}</div></Field>
          <Field label="메모"><input value={f.memo} onChange={e => setF({ ...f, memo: e.target.value })} style={{ ...inp, width: "100%" }} /></Field>
          <button onClick={add} style={{ ...btn(), width: "100%", padding: 10 }}>등록</button>
        </>}
        <div style={{ marginTop: 14, fontWeight: 800, fontSize: 12 }}>{todayYmd().slice(0, 4)}년 연차 사용</div>
        {staff.filter(s => s.active !== false).map(s => <div key={s.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "4px 0", borderBottom: "1px solid #f1f5f9" }}><span>{s.name}</span><b>{yearUse(s.id)}일</b></div>)}
      </div>
      <div style={card}>
        <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 10 }}>
          <b>월별 내역</b><input type="month" value={ym} onChange={e => e.target.value && setYm(e.target.value)} style={inp} />
        </div>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr>{["날짜", "이름", "구분", "메모", "등록", ""].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={6} style={{ ...td, textAlign: "center", color: C.sub, padding: 20 }}>내역 없음</td></tr>}
            {list.map(l => (
              <tr key={l.id}>
                <td style={td}>{l.date} ({WEEK[dow(l.date)]})</td><td style={{ ...td, fontWeight: 800 }}>{name(l.staffId)}</td>
                <td style={td}><Pill color={leaveColor(l.type)}>{l.type}</Pill></td><td style={{ ...td, whiteSpace: "normal" }}>{l.memo}</td>
                <td style={{ ...td, fontSize: 11, color: C.sub }}>{l.by}</td>
                <td style={td}>{canManage && <button onClick={() => confirm("삭제할까요?") && setLeaves(prev => prev.filter(x => x.id !== l.id))} style={btn("#fff", "#dc2626")}>삭제</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ═════════════ 5) 근무기준 · 직원 ═════════════ */
function SettingsPage({ data, rules, setRules, canManage }) {
  const { sb, staff, depts, reload } = data;
  const [nf, setNf] = useState({ name: "", dept_id: "", phone: "", is_part_time: false, hired_at: "" });
  const link = window.location.origin + "/m2";
  const addStaff = async () => {
    if (!nf.name.trim()) return alert("이름을 입력하세요.");
    const row = { name: nf.name.trim(), dept_id: nf.dept_id ? Number(nf.dept_id) : null, phone: nf.phone || null, is_part_time: nf.is_part_time, hired_at: nf.hired_at || null, active: true, is_active: true };
    const { error } = await sb.from("staff").insert(row);
    if (error) return alert("추가 실패: " + error.message);
    setNf({ name: "", dept_id: "", phone: "", is_part_time: false, hired_at: "" }); reload();
  };
  const toggle = async (s) => {
    const on = !(s.active !== false && s.is_active !== false);
    if (!confirm(`${s.name} — ${on ? "재직 처리" : "퇴사/비활성 처리"}할까요? (기록은 보존)`)) return;
    const { error } = await sb.from("staff").update({ active: on, is_active: on }).eq("id", s.id);
    if (error) alert(error.message); else reload();
  };
  const setPer = (id, k, v) => setRules(r => ({ ...r, perStaff: { ...(r.perStaff || {}), [id]: { ...(r.perStaff?.[id] || {}), [k]: v } } }));
  const clearPer = (id) => setRules(r => { const p = { ...(r.perStaff || {}) }; delete p[id]; return { ...r, perStaff: p }; });

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={card}>
        <div style={{ fontWeight: 900, marginBottom: 10 }}>📱 직원 본인 휴대폰 출퇴근</div>
        <div style={{ fontSize: 12, color: C.sub, marginBottom: 8 }}>아래 주소를 직원 카톡방에 공유하면 각자 휴대폰(기기 등록)으로 출퇴근 → 이 화면에 실시간 반영됩니다.</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <code style={{ padding: "7px 10px", background: C.bg, borderRadius: 8, fontSize: 13 }}>{link}</code>
          <button onClick={() => { navigator.clipboard?.writeText(link); alert("복사했습니다."); }} style={btn()}>주소 복사</button>
          <a href="/m2" target="_blank" rel="noopener" style={{ ...btn("#fff", C.ink), textDecoration: "none" }}>열기 ↗</a>
          <a href="/attendance" target="_blank" rel="noopener" style={{ ...btn("#fff", C.ink), textDecoration: "none" }}>BLE 출퇴근 화면 ↗</a>
        </div>
      </div>

      <div style={card}>
        <div style={{ fontWeight: 900, marginBottom: 10 }}>⏰ 기본 근무기준</div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <Field label="출근"><input disabled={!canManage} type="time" value={rules.start} onChange={e => setRules({ ...rules, start: e.target.value })} style={inp} /></Field>
          <Field label="퇴근"><input disabled={!canManage} type="time" value={rules.end} onChange={e => setRules({ ...rules, end: e.target.value })} style={inp} /></Field>
          <Field label="지각 유예(분)"><input disabled={!canManage} type="number" min={0} value={rules.grace} onChange={e => setRules({ ...rules, grace: Number(e.target.value) || 0 })} style={{ ...inp, width: 90 }} /></Field>
          <Field label="결근 집계 시작일"><input disabled={!canManage} type="date" value={rules.trackFrom || ""} onChange={e => setRules({ ...rules, trackFrom: e.target.value })} style={inp} /></Field>
          <Field label="휴관일(결근 미집계)">
            <div style={{ display: "flex", gap: 3 }}>{WEEK.map((w, i) => { const on = (rules.closedDays || []).includes(i); return <button key={i} disabled={!canManage} onClick={() => setRules({ ...rules, closedDays: on ? rules.closedDays.filter(x => x !== i) : [...(rules.closedDays || []), i] })} style={{ ...btn(on ? "#ea580c" : "#fff", on ? "#fff" : C.ink), padding: "6px 8px" }}>{w}</button>; })}</div>
          </Field>
        </div>
      </div>

      <div style={card}>
        <div style={{ fontWeight: 900, marginBottom: 10 }}>👥 직원 명단 · 개인별 근무시간</div>
        <div style={{ overflow: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead><tr>{["이름", "부서", "구분", "연락처", "입사일", "개인 출근", "개인 퇴근", "상태", ""].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {staff.map(s => {
                const on = s.active !== false && s.is_active !== false; const p = rules.perStaff?.[s.id] || {};
                return (
                  <tr key={s.id} style={{ opacity: on ? 1 : 0.5 }}>
                    <td style={{ ...td, fontWeight: 800 }}>{s.name}</td>
                    <td style={td}>{(depts.find(d => d.id === s.dept_id) || {}).name || "-"}</td>
                    <td style={td}>{s.is_part_time ? "알바" : "정직원"}</td>
                    <td style={td}>{s.phone || "-"}</td>
                    <td style={td}>{s.hired_at || "-"}</td>
                    <td style={td}><input disabled={!canManage} type="time" value={p.start || ""} placeholder={rules.start} onChange={e => setPer(s.id, "start", e.target.value)} style={inp} /></td>
                    <td style={td}><input disabled={!canManage} type="time" value={p.end || ""} onChange={e => setPer(s.id, "end", e.target.value)} style={inp} /></td>
                    <td style={td}><Pill color={on ? "#059669" : "#94a3b8"}>{on ? "재직" : "비활성"}</Pill></td>
                    <td style={td}>{canManage && <>
                      {(p.start || p.end) && <button onClick={() => clearPer(s.id)} style={{ ...btn("#fff", C.sub), marginRight: 4 }}>기본값</button>}
                      <button onClick={() => toggle(s)} style={btn("#fff", on ? "#dc2626" : C.main)}>{on ? "비활성" : "재직"}</button>
                    </>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {canManage && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12, alignItems: "center" }}>
            <input placeholder="이름" value={nf.name} onChange={e => setNf({ ...nf, name: e.target.value })} style={{ ...inp, width: 110 }} />
            <select value={nf.dept_id} onChange={e => setNf({ ...nf, dept_id: e.target.value })} style={inp}><option value="">부서</option>{depts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
            <input placeholder="연락처" value={nf.phone} onChange={e => setNf({ ...nf, phone: e.target.value })} style={{ ...inp, width: 130 }} />
            <input type="date" title="입사일" value={nf.hired_at} onChange={e => setNf({ ...nf, hired_at: e.target.value })} style={inp} />
            <label style={{ fontSize: 12, display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={nf.is_part_time} onChange={e => setNf({ ...nf, is_part_time: e.target.checked })} />알바</label>
            <button onClick={addStaff} style={btn()}>＋ 직원 추가</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ═════════════ 메인 ═════════════ */
const TABS = [
  { k: "today", l: "📍 오늘 출퇴근" }, { k: "month", l: "📅 월별 근태표" }, { k: "records", l: "🗂 기록·정정" },
  { k: "leave", l: "🏖 휴가·결근" }, { k: "settings", l: "⚙️ 근무기준·직원" },
];

export default function AttendanceHub({ currentUser, canManage = false }) {
  const [tab, setTab] = useState("today");
  const [rules, setRules] = useLocal(K_RULES, DEFAULT_RULES);
  const [leaves, setLeaves] = useLocal(K_LEAVES, []);
  const rangeFrom = useMemo(() => { const d = new Date(); d.setMonth(d.getMonth() - 12, 1); return ymd(d); }, []);
  const data = useAttendanceData(rangeFrom);
  const r = { ...DEFAULT_RULES, ...(rules || {}) };
  const userName = currentUser?.name || "사용자";
  useEffect(() => { if (!rules?.trackFrom) setRules(prev => ({ ...DEFAULT_RULES, ...(prev || {}), trackFrom: todayYmd() })); }, []); // eslint-disable-line

  return (
    <div style={{ height: "100%", overflowY: "auto", background: C.bg, fontFamily: "Pretendard, -apple-system, sans-serif", color: C.ink }}>
      <div style={{ maxWidth: 1400, margin: "0 auto", padding: "16px 14px 40px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 20, fontWeight: 900 }}>🕐 출퇴근관리</div>
            <div style={{ fontSize: 11, color: C.sub }}>패널·휴대폰(/m2)·BLE 비콘 출퇴근이 한 곳에 모입니다 {data.lastAt && `· ${hm(data.lastAt)} 갱신`}</div>
          </div>
          <button onClick={data.reload} style={{ ...btn("#fff", C.ink), marginLeft: "auto" }}>↻ 새로고침</button>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
          {TABS.map(t => <button key={t.k} onClick={() => setTab(t.k)} style={btn(tab === t.k ? C.main : "#fff", tab === t.k ? "#fff" : C.ink)}>{t.l}</button>)}
        </div>
        {data.err && <div style={{ ...card, borderColor: "#fecaca", background: "#fef2f2", color: "#b91c1c", fontSize: 12, marginBottom: 10 }}>⚠ 서버 조회 오류: {data.err}</div>}
        {!data.sb && <div style={{ ...card, fontSize: 12, color: C.sub, marginBottom: 10 }}>서버(Supabase) 연결 대기 중… 로그인 상태를 확인하세요.</div>}
        {data.loading && data.sb ? <div style={{ ...card, textAlign: "center", color: C.sub }}>불러오는 중…</div> : <>
          {tab === "today" && <TodayBoard data={data} rules={r} leaves={leaves} userName={userName} />}
          {tab === "month" && <MonthSheet data={data} rules={r} leaves={leaves} />}
          {tab === "records" && <RecordsPage data={data} canManage={canManage} userName={userName} />}
          {tab === "leave" && <LeavePage data={data} leaves={leaves} setLeaves={setLeaves} canManage={canManage} userName={userName} />}
          {tab === "settings" && <SettingsPage data={data} rules={r} setRules={(u) => setRules(prev => typeof u === "function" ? u({ ...DEFAULT_RULES, ...prev }) : u)} canManage={canManage} />}
        </>}
      </div>
    </div>
  );
}
