import { enrolledDuring } from '../utils/studentStatus';
import { isBeforeStudentEnrollment, isClassClosed, isClassLessonPaused, isStudentExempt } from '../utils/studentPause';
import { EducationMailButton } from './EducationMail';
import ContentEmpty from './common/ContentEmpty';
import PersonAvatar from './common/PersonAvatar';
import { ATTENDANCE_LABELS, attendanceStatus } from '../utils/attendanceImport';
/**
 * AttendanceGridTab.js — v4
 * - Cột rộng hơn, dễ đọc
 * - Hover menu có "bridge" invisible → không bị mất khi di chuột
 * - Không còn panel HP bên trái (đã bỏ ở LessonsPage)
 * - Lưu đầy đủ: studentAttendance + studentScores + studentEvaluations + status + completedAt
 */
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Tooltip, Button, Input, InputNumber, message, Select, Badge, Tabs, DatePicker, Alert } from 'antd';
import { LockFilled, PlusOutlined, EditFilled } from '@ant-design/icons';
import {
    SaveOutlined, UserOutlined, ThunderboltOutlined, CalendarOutlined,
} from '../theme/outlinedIcons';
import { doc, updateDoc, getDocs, collection, query, where, writeBatch, deleteField } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { callClaude } from '../utils/aiProvider';
import { sanitizeAIHtml } from '../utils/sanitizeAI';
import { STUDENT_STATUS_META, isStudentActiveInClass } from '../utils/studentStatus';
import moment from 'moment';
import dayjs from 'dayjs';

const { TextArea } = Input;
const { Option } = Select;

// ── Tokens ───────────────────────────────────────────────────────────────────
const C = {
    indigo:'#6366f1', indigoBg:'#eef2ff',
    emerald:'#10b981', emeraldBg:'#ecfdf5',
    amber:'#f59e0b',   amberBg:'#fffbeb',
    red:'#ef4444',     redBg:'#fef2f2',
    blue:'#3b82f6',    blueBg:'#eff6ff',
    purple:'#8b5cf6',  purpleBg:'#f5f3ff',
    s9:'#0f172a', s7:'#334155', s6:'#475569', s5:'#64748b',
    s4:'#94a3b8', s3:'#cbd5e1', s2:'#e2e8f0', s1:'#f1f5f9', s0:'#f8fafc',
};

const ATT = {
    present:         { label:'Có mặt',  short:'✓', color:C.emerald, bg:C.emeraldBg, border:'#6ee7b7' },
    late:            { label:'Trễ',     short:'⏱', color:C.amber,   bg:C.amberBg,   border:'#fcd34d' },
    absent:          { label:'Vắng',    short:'✗', color:C.red,     bg:C.redBg,     border:'#fca5a5' },
    with_permission: { label:'Có phép', short:'P', color:C.blue,    bg:C.blueBg,    border:'#93c5fd' },
};

const TAGS = {
    thaiDo:   ['Tích cực, hăng hái','Chủ động, ham học hỏi','Hòa nhã, thân thiện','Còn rụt rè','Cần tập trung hơn'],
    kyNang:   ['Kỹ năng tốt','Tư duy logic khá','Cần cải thiện tốc độ','Còn lúng túng','Trình bày tốt'],
    kienThuc: ['Nắm vững kiến thức','Hiểu bài, vận dụng được','Cần ôn tập thêm','Chưa nắm chắc'],
};

const AV_COLORS = [
    ['#6366f1','#8b5cf6'],['#10b981','#059669'],['#f59e0b','#d97706'],
    ['#8b5cf6','#ec4899'],['#06b6d4','#0891b2'],['#ec4899','#db2777'],
];

const scoreColor = s => {
    if (s == null) return C.s4;
    if (s >= 8)   return C.emerald;
    if (s >= 6.5) return C.blue;
    if (s >= 5)   return C.amber;
    return C.red;
};

const buildPrompt = (name, status, score, note, thaiDo, kyNang, kienThuc) =>
    `Đóng vai giáo viên. Viết nhận xét buổi học (~200 chữ) cho học sinh ${name}.
Trạng thái: ${ATTENDANCE_LABELS[attendanceStatus(status)]}. Điểm: ${score??'Chưa chấm'}/10.
Ghi chú: "${note||''}". Thái độ: ${thaiDo||'—'}. Kỹ năng: ${kyNang||'—'}. Kiến thức: ${kienThuc||'—'}.
Xưng "Thầy", gọi tên HS, phân tích điểm + thái độ, kết bằng lời động viên.
Dùng <b> từ khoá, <i> lời dặn. HTML thuần, KHÔNG markdown.`;

// ── CSS ──────────────────────────────────────────────────────────────────────
const CSS = `

.atg { font-family:var(--cd-font-body); }

/* ── Table wrapper — scroll ngang nếu nhiều cột ── */
.atg-scroll { overflow-x:auto; }
.atg-wrap {
  border-radius:14px; border:1px solid ${C.s2}; background:#fff;
  box-shadow:0 2px 12px rgba(15,23,42,.07);
  min-width:100%;
  /* KHÔNG đặt max-width — để table tự rộng theo nội dung */
}

/* ── Table layout ── */
.atg-tbl { border-collapse:collapse; width:100%; table-layout:fixed; }

/* Cột tên học sinh — sticky, rộng vừa phải */
.atg-col-name {
  position:sticky; left:0; z-index:2; background:#fff;
  width:200px; min-width:200px;
  border-right:1px solid ${C.s1};
}
.atg-th-name {
  position:sticky; left:0; z-index:3; background:${C.s0};
  border-right:1px solid ${C.s2};
  width:200px; min-width:200px;
}

/* Cột buổi học — đủ rộng để đọc được ngày */
.atg-th-sess { background:${C.s0}; border-bottom:2px solid ${C.s2}; padding:10px 8px; text-align:center; width:80px; min-width:80px; }
.atg-th-date { font-size:12.5px; font-weight:800; color:${C.s9}; display:block; }
.atg-th-dow  { font-size:10px;   font-weight:600; color:${C.s4}; display:block; margin-top:1px; }
.atg-th-num  { font-size:9.5px;  font-weight:800; color:${C.indigo}; background:#eef2ff; border-radius:20px; padding:1px 7px; margin-top:3px; display:inline-block; }

/* Cột tổng kết */
.atg-th-sum { background:${C.s0}; border-bottom:2px solid ${C.s2}; border-left:2px solid ${C.s1}; padding:10px 6px; text-align:center; width:80px; min-width:80px; }

/* data cells */
.atg-td-name { border-bottom:1px solid ${C.s1}; padding:11px 14px; text-align:left; }
.atg-td-sess { border-bottom:1px solid ${C.s1}; text-align:center; vertical-align:middle; padding:8px 4px; }
.atg-td-sum  { border-bottom:1px solid ${C.s1}; border-left:2px solid ${C.s1}; text-align:center; vertical-align:middle; padding:8px 4px; }

/* ── Cell bubble ── */
.atg-cell {
  position:relative; display:inline-flex; align-items:center; justify-content:center;
  width:42px; height:42px; border-radius:12px; cursor:pointer; transition:background .12s;
  font-size:15px; font-weight:900;
}
.atg-mark {
  width:100%; height:100%; padding:0; border:0; border-radius:inherit;
  display:inline-flex; align-items:center; justify-content:center; cursor:pointer;
  font:inherit; color:inherit; background:transparent;
}
.atg-mark:focus-visible, .atg-menu-btn:focus-visible, .atg-more:focus-visible {
  outline:2px solid ${C.indigo}; outline-offset:2px;
}
.atg-more {
  display:none; position:absolute; right:-5px; top:-6px; width:22px; height:22px;
  border:1px solid ${C.s2}; border-radius:50%; background:#fff; color:${C.s7};
  padding:0; font-weight:700; cursor:pointer;
}
.atg-cell:has(:focus-visible) .atg-more { display:block; }
@media (hover:none) { .atg-more { display:block; } }

.atg-empty {
  width:42px; height:42px; border-radius:12px;
  border:2px dashed ${C.s3}; display:inline-flex; align-items:center;
  justify-content:center; cursor:pointer; color:${C.s3};
  transition:all .12s; font-size:14px; position:relative;
}
.atg-empty:hover { color:${C.indigo}; border-color:${C.indigo}; background:#eef2ff; }

.atg-lock {
  width:42px; height:42px; border-radius:12px; border:2px solid ${C.s1};
  display:inline-flex; align-items:center; justify-content:center;
  color:${C.s2}; cursor:not-allowed; background:${C.s0};
}
.atg-lock-label {
  display:inline-flex; align-items:center; padding:3px 7px;
  border:1px solid ${C.s2}; border-radius:999px;
  color:${C.s6}; background:${C.s0}; cursor:default;
  font-size:11px; font-weight:600; line-height:1.25; white-space:nowrap;
}
.atg-lock-label--leave {
  color:${STUDENT_STATUS_META.paused.color}; background:${STUDENT_STATUS_META.paused.bg};
  border-color:${STUDENT_STATUS_META.paused.border};
}

/* ── Hover menu ── */
.atg-menu {
  position:absolute;
  bottom:calc(100% + 6px); /* sat vào hơn — 6px thay vì 10px */
  left:50%; transform:translateX(-50%);
  background:#fff; border-radius:30px; padding:5px 8px;
  box-shadow:0 6px 24px rgba(0,0,0,.15); border:1px solid ${C.s2};
  display:flex; gap:4px; white-space:nowrap; z-index:40;
  /* Bridge bên dưới menu để kết nối với cell */
}
.atg-menu::after {
  content:''; position:absolute;
  top:100%; left:0; right:0; height:10px; /* bridge xuống cell */
  background:transparent;
}
.atg-menu-btn {
  width:32px; height:32px; border-radius:50%; border:2px solid transparent;
  cursor:pointer; display:flex; align-items:center; justify-content:center;
  font-size:13px; font-weight:900; transition:all .1s;
}
.atg-menu-btn:hover { transform:scale(1.15); }

/* điểm nhỏ góc dưới phải của cell */
.atg-score-dot {
  pointer-events:none;
  position:absolute; bottom:2px; right:3px;
  font-size:8px; font-weight:900; line-height:1;
  font-family:'JetBrains Mono',monospace;
}

/* ── Student info ── */
.atg-name { font-size:13px; font-weight:700; color:${C.s9}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:150px; }
.atg-code { font-size:10.5px; color:${C.s4}; font-weight:600; margin-top:2px; }
.atg-av   { width:32px; height:32px; border-radius:9px; display:inline-flex; align-items:center;
  justify-content:center; font-weight:900; font-size:13px; color:#fff; flex-shrink:0; }

/* ── Row hover ── */
.atg-tbl tbody tr:hover td { background:${C.s0} !important; }
.atg-tbl tbody tr:hover .atg-col-name { background:${C.s0} !important; }

/* ── Footer row ── */
.atg-foot { background:${C.s0}; padding:7px 4px; text-align:center; border-top:2px solid ${C.s2}; font-size:11px; font-weight:800; }

/* ── Tag pills ── */
.atg-pill { font-size:10px; font-weight:800; border-radius:20px; padding:1px 7px; display:inline-block; }

/* ── Detail panel (slide up) ── */
.atg-overlay {
  position:fixed; inset:0; z-index:200;
  display:flex; align-items:flex-end;
  background:rgba(15,23,42,.4); backdrop-filter:blur(4px);
}
.atg-panel {
  width:100%; max-height:90vh; background:#fff;
  border-radius:20px 20px 0 0; display:flex; flex-direction:column;
  overflow:hidden; box-shadow:0 -8px 40px rgba(15,23,42,.2);
  animation:panelUp .26s cubic-bezier(.16,1,.3,1) both;
}
@keyframes panelUp { from{transform:translateY(100%)} to{transform:translateY(0)} }
.atg-panel-head { padding:16px 20px; border-bottom:1px solid ${C.s1}; display:flex; align-items:center; gap:12px; flex-shrink:0; }
.atg-panel-body { padding:18px 20px 20px; overflow-y:auto; flex:1; }
.atg-panel-foot { padding:12px 20px; border-top:1px solid ${C.s1}; display:flex; justify-content:flex-end; gap:10px; flex-shrink:0; }

/* att pick buttons */
.atg-att { padding:8px 16px; border-radius:24px; font-weight:700; font-size:13px; cursor:pointer; transition:all .12s; border:2px solid transparent; }
/* score quick chips */
.atg-chip { border:1.5px solid ${C.s2}; border-radius:8px; padding:7px 0; font-weight:800; font-size:14px;
  cursor:pointer; background:#fff; color:${C.s6}; font-family:'JetBrains Mono',monospace;
  transition:all .12s; width:100%; }
.atg-sec { font-size:10px; font-weight:800; color:${C.s4}; text-transform:uppercase; letter-spacing:.07em; margin-bottom:8px; }
`;

// ── DetailPanel ───────────────────────────────────────────────────────────────
function DetailPanel({ open, onClose, lesson, student, onSaved }) {
    const [status,   setStatus]   = useState('unmarked');
    const [score,    setScore]    = useState(null);
    const [note,     setNote]     = useState('');
    const [thaiDo,   setThaiDo]   = useState('');
    const [kyNang,   setKyNang]   = useState('');
    const [kienThuc, setKienThuc] = useState('');
    const [extra,    setExtra]    = useState('');
    const [lessonDate, setLessonDate] = useState(null); // dayjs object
    const [saving,   setSaving]   = useState(false);
    const [aiLoad,   setAiLoad]   = useState(false);
    const [msgApi, ctx]           = message.useMessage();

    useEffect(() => {
        if (!open || !lesson || !student) return;
        const sk = student.key;
        setStatus(attendanceStatus(lesson.studentAttendance?.[sk]));
        setScore(lesson.studentScores?.[sk] ?? null);
        const raw = lesson.studentEvaluations?.[sk] || '';
        setNote(raw.replace(/<[^>]+>/g, ''));
        setLessonDate(lesson.date ? dayjs(lesson.date) : null);
        setThaiDo(''); setKyNang(''); setKienThuc(''); setExtra('');
    }, [open, lesson, student]);

    const handleAI = async () => {
        setAiLoad(true);
        try {
            const text = sanitizeAIHtml(await callClaude(buildPrompt('người học', status, score, extra, thaiDo, kyNang, kienThuc), 1024)).replace(/<[^>]+>/g,'');
            setNote(text);
            msgApi.success('AI đã tạo nhận xét!');
        } catch(e) { msgApi.error('Lỗi AI: '+e.message); }
        finally { setAiLoad(false); }
    };

    const handleSave = async () => {
        if (!lesson?.key || !student?.key) return;
        setSaving(true);
        try {
            const sk = student.key;
            const newDate = lessonDate ? lessonDate.format('YYYY-MM-DD') : lesson.date;
            const dateChanged = newDate !== lesson.date;

            // 1. Update buổi này (attendance + score + evaluation + date + status)
            await updateDoc(doc(db, 'lessons', lesson.key), {
                [`studentAttendance.${sk}`]:  status === 'unmarked' ? deleteField() : status,
                [`studentScores.${sk}`]:      ['absent', 'with_permission'].includes(status) ? null : score ?? null,
                [`studentEvaluations.${sk}`]: note ? `<p>${note}</p>` : '',
                date:        newDate,
                ...(status !== 'unmarked' && { status: 'completed', completedAt: lesson.completedAt || new Date() }),
            });

            // 2. Nếu ngày thay đổi → cascade +7 ngày cho các buổi sau trong cùng lớp
            if (dateChanged && lesson.classId) {
                const snap = await getDocs(
                    query(collection(db, 'lessons'),
                        where('classId', '==', lesson.classId))
                );
                // Lọc buổi sau buổi hiện tại (buoi > lesson.buoi, HOẶC cùng buoi nhưng key khác → không có case này)
                const laterLessons = snap.docs
                    .map(d => ({ key: d.id, ...d.data() }))
                    .filter(l => l.key !== lesson.key && (l.buoi > lesson.buoi ||
                        (l.hocPhan > lesson.hocPhan && l.hocPhan === lesson.hocPhan)))
                    .sort((a, b) => {
                        if (a.hocPhan !== b.hocPhan) return a.hocPhan - b.hocPhan;
                        return a.buoi - b.buoi;
                    });

                if (laterLessons.length > 0) {
                    // Tính offset ngày thay đổi
                    const oldDate = lesson.date ? dayjs(lesson.date) : null;
                    const dayDiff = oldDate ? lessonDate.diff(oldDate, 'day') : 0;

                    if (dayDiff !== 0) {
                        const batch = writeBatch(db);
                        laterLessons.forEach(l => {
                            if (!l.date) return;
                            const newD = dayjs(l.date).add(dayDiff, 'day').format('YYYY-MM-DD');
                            batch.update(doc(db, 'lessons', l.key), { date: newD });
                        });
                        await batch.commit();
                        msgApi.success(`Đã cập nhật ngày cho ${laterLessons.length} buổi tiếp theo!`);
                    }
                }
            }

            if (!dateChanged) msgApi.success('Đã lưu!');
            onSaved?.();
            onClose();
        } catch(e) { msgApi.error('Lỗi: '+e.message); }
        finally { setSaving(false); }
    };

    if (!open || !lesson || !student) return null;
    const isAbsent = ['absent','with_permission'].includes(status);
    const [c1, c2] = AV_COLORS[0];

    return (
        <div className="atg-overlay" onClick={e => e.target===e.currentTarget && onClose()}>
            {ctx}
            <div className="atg-panel">
                {/* head */}
                <div className="atg-panel-head">
                    <PersonAvatar name={student.displayName} photoURL={student.photoURL} size={40} style={{
                        background:`linear-gradient(135deg,${c1},${c2})`,
                        color:'#fff',fontWeight:700,fontSize:17}} />
                    <div style={{flex:1,minWidth:0}}>
                        <div style={{fontWeight:700,fontSize:15,color:C.s9}}>{student.displayName}</div>
                        <div style={{fontSize:11.5,color:C.s4,marginTop:1}}>
                            Buổi {lesson.buoi}
                            {lesson.date && ` · ${moment(lesson.date).format('DD/MM/YYYY')}`}
                            {lesson.hocPhan && ` · HP ${lesson.hocPhan}`}
                        </div>
                    </div>
                    <button onClick={onClose} style={{border:'none',background:'none',cursor:'pointer',fontSize:22,color:C.s4,lineHeight:1,padding:'0 4px'}}>×</button>
                </div>

                {/* body */}
                <div className="atg-panel-body">
                    <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:24}}>
                        {/* LEFT */}
                        <div style={{display:'flex',flexDirection:'column',gap:18}}>
                            {/* Ngày học */}
                            <div>
                                <div className="atg-sec">Ngày học</div>
                                <div style={{display:'flex',alignItems:'center',gap:10}}>
                                    <DatePicker
                                        value={lessonDate}
                                        onChange={setLessonDate}
                                        format="DD/MM/YYYY"
                                        style={{borderRadius:10,fontWeight:700,fontSize:13,height:38}}
                                        suffixIcon={<CalendarOutlined style={{color:C.indigo}}/>}
                                        allowClear={false}
                                    />
                                    {lessonDate && lesson.date && lessonDate.format('YYYY-MM-DD') !== lesson.date && (
                                        <div style={{fontSize:11,color:C.amber,fontWeight:700,background:C.amberBg,
                                            borderRadius:16,padding:'3px 10px',whiteSpace:'nowrap'}}>
                                             Các buổi sau sẽ dịch theo
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Attendance */}
                            <div>
                                <div className="atg-sec">Trạng thái</div>
                                <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                                    {Object.entries(ATT).map(([val,cfg]) => (
                                        <button key={val} type="button" className="atg-att" aria-pressed={status === val} onClick={() => setStatus(val)}
                                            style={{background:status===val?cfg.bg:'#fff',
                                                color:status===val?cfg.color:C.s6,
                                                borderColor:status===val?cfg.color:C.s2,
                                                boxShadow:status===val?`0 2px 8px ${cfg.color}25`:'none'}}>
                                            {cfg.label}
                                        </button>
                                    ))}
                                    <button type="button" className="atg-att" aria-pressed={status === 'unmarked'}
                                        onClick={() => setStatus('unmarked')}>{ATTENDANCE_LABELS.unmarked}</button>
                                </div>
                            </div>

                            {/* Score */}
                            {!isAbsent && (
                                <div>
                                    <div className="atg-sec">Điểm số</div>
                                    <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:10}}>
                                        <InputNumber min={0} max={10} step={0.5} value={score} onChange={setScore}
                                            placeholder="—" style={{width:100,borderRadius:10,
                                                fontWeight:700,fontSize:22,color:scoreColor(score)}} />
                                        {score != null && (
                                            <span style={{fontFamily:"var(--ui-font, Inter, sans-serif)",fontSize:24,
                                                fontWeight:700,color:scoreColor(score)}}>{score}<span style={{fontSize:14,opacity:.5}}>/10</span></span>
                                        )}
                                    </div>
                                    <div style={{display:'grid',gridTemplateColumns:'repeat(5,1fr)',gap:6}}>
                                        {[8,8.5,9,9.5,10].map(v => (
                                            <button key={v} className="atg-chip"
                                                onClick={() => setScore(v)}
                                                style={{color:score===v?scoreColor(v):C.s5,
                                                    borderColor:score===v?scoreColor(v):C.s2,
                                                    background:score===v?`${scoreColor(v)}12`:'#fff'}}>
                                                {v}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* AI tags */}
                            {!isAbsent && (
                                <div>
                                    <div className="atg-sec">Đánh giá nhanh cho AI</div>
                                    <div style={{display:'flex',flexDirection:'column',gap:7}}>
                                        {[
                                            {ph:"Thái độ…",  val:thaiDo,   set:setThaiDo,   tags:TAGS.thaiDo},
                                            {ph:"Kỹ năng…", val:kyNang,   set:setKyNang,   tags:TAGS.kyNang},
                                            {ph:"Kiến thức…",val:kienThuc, set:setKienThuc, tags:TAGS.kienThuc},
                                        ].map(f => (
                                            <Select key={f.ph} placeholder={f.ph} allowClear size="small"
                                                value={f.val||undefined} onChange={f.set}
                                                style={{borderRadius:8,width:'100%'}}>
                                                {f.tags.map(t=><Option key={t} value={t}>{t}</Option>)}
                                            </Select>
                                        ))}
                                        <Input.TextArea rows={2} value={extra} onChange={e=>setExtra(e.target.value)}
                                            placeholder="Ghi chú nhanh cho AI…"
                                            style={{borderRadius:8,resize:'none',fontSize:12,marginTop:2}} />
                                        <Button icon={<ThunderboltOutlined />} loading={aiLoad} onClick={handleAI} size="middle"
                                            style={{borderRadius:10,fontWeight:700,border:'none',height:38,
                                                background:`linear-gradient(135deg,${C.purple},${C.indigo})`,color:'#fff'}}>
                                            {aiLoad ? 'Đang tạo…' : 'AI tạo nhận xét'}
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* RIGHT — nhận xét */}
                        <div style={{display:'flex',flexDirection:'column',gap:8}}>
                            <div className="atg-sec">Nhận xét chi tiết</div>
                            <TextArea value={note} onChange={e=>setNote(e.target.value)}
                                rows={isAbsent ? 6 : 13}
                                placeholder={isAbsent ? 'Lý do vắng hoặc lời nhắn…' : 'AI sẽ điền vào đây, hoặc nhập tay…'}
                                style={{borderRadius:10,resize:'none',fontSize:13,flex:1}}
                                maxLength={2000} showCount />
                        </div>
                    </div>
                </div>

                {/* foot */}
                <div className="atg-panel-foot">
                    <Button onClick={onClose} style={{borderRadius:10,fontWeight:700}}>Hủy</Button>
                    <Button icon={<SaveOutlined />} loading={saving} onClick={handleSave}
                        style={{borderRadius:10,fontWeight:700,height:38,padding:'0 24px',border:'none',color:'#fff',
                            background:`linear-gradient(135deg,${C.indigo},${C.purple})`}}>
                        Lưu
                    </Button>
                </div>
            </div>
        </div>
    );
}

// ── CellMenu — hiện khi hover ─────────────────────────────────────────────────
function CellMenu({ lesson, studentKey, current, onQuick, onDetail, onClear }) {
    return (
        <div className="atg-menu">
            {Object.entries(ATT).map(([val,cfg]) => (
                <Tooltip key={val} title={cfg.label} placement="top">
                    <button className="atg-menu-btn"
                        type="button" aria-label={cfg.label}
                        style={{background:current===val?cfg.bg:C.s0,color:cfg.color,
                            borderColor:current===val?cfg.color:'transparent'}}
                        onClick={()=>onQuick(lesson,studentKey,val)}>
                        {cfg.short}
                    </button>
                </Tooltip>
            ))}
            {onDetail && <Tooltip title="Chi tiết & điểm" placement="top">
                <button className="atg-menu-btn"
                    type="button" aria-label="Chi tiết & điểm"
                    style={{background:C.purpleBg,color:C.purple,borderColor:'transparent'}}
                    onClick={onDetail}>
                    <EditFilled style={{fontSize:12}}/>
                </button>
            </Tooltip>}
            {onClear && current && <Tooltip title="Xóa điểm danh" placement="top">
                <button className="atg-menu-btn" type="button" aria-label="Xóa điểm danh" onClick={onClear}>—</button>
            </Tooltip>}
        </div>
    );
}

// ── Cell ─────────────────────────────────────────────────────────────────────
const attendanceMenuDelay = 2000;

function Cell({ lesson, student, excused, beforeEnrollment, classPaused, classClosed, pending, onQuick, onDetail, readOnly, onClear }) {
    const [menuOpen, setMenuOpen] = useState(false);
    const menuTimer = useRef(null);
    const cancelMenuTimer = useCallback(() => {
        clearTimeout(menuTimer.current);
        menuTimer.current = null;
    }, []);
    useEffect(() => cancelMenuTimer, [cancelMenuTimer]);
    const closeMenu = () => {
        cancelMenuTimer();
        setMenuOpen(false);
    };
    const isPast = lesson.date
        ? moment(lesson.date).isSameOrBefore(moment(), 'day')
        : false;
    const status = pending ? pending.status : lesson.studentAttendance?.[student.key];
    const score  = lesson.studentScores?.[student.key];
    const cfg    = ATT[status];

    if (classPaused) return <span className="atg-lock-label" title="Không cần điểm danh trong thời gian tạm đóng">Tạm đóng</span>;
    if (lesson.status === 'canceled') return <span className="atg-lock-label">Đã hủy</span>;
    if (beforeEnrollment) return <span className="atg-lock-label" title="Buổi học trước ngày học viên vào lớp">Chưa vào lớp</span>;
    if (excused) return <span className="atg-lock-label atg-lock-label--leave" title="Miễn điểm danh trong thời gian bảo lưu">{STUDENT_STATUS_META.paused.label}</span>;

    if (!isPast) return (
        <span className="atg-lock" title="Chưa đến buổi này">
            <LockFilled style={{fontSize:12}}/>
        </span>
    );

    if (classClosed || readOnly) return <span className="atg-cell" style={{color:cfg?.color,background:cfg?.bg}}
        title={classClosed ? "Lớp đang tạm đóng" : cfg?.label || "Chưa điểm danh"}>{cfg?.short || '—'}</span>;

    const action = onDetail && (status === 'late' || status === 'with_permission') ? 'Chi tiết & điểm' : status === 'present' ? 'Ghi vắng' : 'Ghi có mặt';
    return (
        <div className="atg-cell" style={{background:cfg?.bg}}
            onPointerLeave={event => { if (event.pointerType !== 'touch') closeMenu(); }}
            onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) closeMenu(); }}
            onKeyDown={event => { if (event.key === 'Escape') closeMenu(); }}>
            <button type="button" className={cfg ? 'atg-mark' : 'atg-mark atg-empty'} style={{color:cfg?.color}}
                aria-label={`${student.displayName} · Buổi ${lesson.buoi} · ${cfg?.label || 'Chưa điểm danh'} · ${action}`}
                onPointerEnter={event => {
                    if (event.pointerType === 'touch' || menuOpen) return;
                    cancelMenuTimer();
                    menuTimer.current = setTimeout(() => setMenuOpen(true), attendanceMenuDelay);
                }}
                onPointerLeave={cancelMenuTimer}
                onClick={() => {
                    closeMenu();
                    if (onDetail && (status === 'late' || status === 'with_permission')) onDetail();
                    else onQuick(lesson, student.key);
                }}>
                {cfg ? cfg.short : <PlusOutlined aria-hidden="true" style={{fontSize:13}}/>}
            </button>
            {score != null && (
                <span className="atg-score-dot" style={{color:scoreColor(score)}}>{score}</span>
            )}
            <button type="button" className="atg-more" aria-label="Tùy chọn điểm danh" aria-expanded={menuOpen}
                onClick={() => { cancelMenuTimer(); setMenuOpen(open => !open); }}>…</button>
            {menuOpen && <CellMenu lesson={lesson} studentKey={student.key} current={status}
                onQuick={(...args) => { closeMenu(); onQuick(...args); }}
                onDetail={onDetail && (() => { closeMenu(); onDetail(); })}
                onClear={onClear && (() => { closeMenu(); onClear(); })}/>}
        </div>
    );
}

// ── Main ─────────────────────────────────────────────────────────────────────
export default function AttendanceGridTab({ lessons, members, classData, sessionOnly = false, warningInToolbar = false, delegated }) {
    const [panel,  setPanel]  = useState({ open:false, lesson:null, student:null });
    const [savingCount, setSavingCount] = useState(0);
    const pendingMarks = useRef(new Map());
    // Mặc định ẩn HS Bảo lưu/Nghỉ học khỏi bảng điểm danh — GV bật lại khi cần
    // xem/đối chiếu lịch sử điểm danh cũ của những HS đó.
    const [showInactive, setShowInactive] = useState(false);

    const students = useMemo(() =>
        (classData?.studentIds || [])
            .filter(id => showInactive || Boolean(classData?.studentStatuses?.[id]?.leave) || isStudentActiveInClass(classData, id))
            .map(id => members.students?.find(s => s.key === id))
            .filter(Boolean),
        [classData, members.students, showInactive]
    );
    const hiddenInactiveCount = useMemo(() =>
        (classData?.studentIds || []).filter(id => !classData?.studentStatuses?.[id]?.leave && !isStudentActiveInClass(classData, id)).length,
        [classData]
    );

    // Group bởi hocPhan (khi nhận toàn bộ buổi học)
    const hpGroups = useMemo(() => {
        const g = {};
        lessons.forEach(l => {
            const hp = String(l.hocPhan || '?');
            if (!g[hp]) g[hp] = [];
            g[hp].push(l);
        });
        Object.keys(g).forEach(hp => g[hp].sort((a,b) => (a.buoi||0)-(b.buoi||0)));
        return g;
    }, [lessons]);
    const hpKeys = useMemo(() => Object.keys(hpGroups).sort((a,b)=>+a-+b), [hpGroups]);

    const handleQuick = useCallback(async (lesson, studentKey, value) => {
        if (classData?.attendanceRequired === false) return;
        if (delegated) {
            delegated.onMark(studentKey, value === undefined ? (lesson.studentAttendance?.[studentKey] === 'present' ? 'absent' : 'present') : value);
            return;
        }
        const key = JSON.stringify([lesson.key, studentKey]);
        const previousMark = pendingMarks.current.get(key);
        const previous = previousMark ? previousMark.status : lesson.studentAttendance?.[studentKey];
        const pending = { status: value === undefined ? (previous === 'present' ? 'absent' : 'present') : value };
        pendingMarks.current.set(key, pending);
        setSavingCount(count => count + 1);
        try {
            await updateDoc(doc(db,'lessons',lesson.key), {
                [`studentAttendance.${studentKey}`]: pending.status === null ? deleteField() : pending.status,
            });
        } catch(e) { message.error('Lỗi: '+e.message); }
        finally {
            if (pendingMarks.current.get(key) === pending) pendingMarks.current.delete(key);
            setSavingCount(count => count - 1);
        }
    }, [classData?.attendanceRequired, delegated]);

    if (classData?.attendanceRequired === false) return <ContentEmpty description="Lớp này không yêu cầu điểm danh." />;

    if (!students.length && hiddenInactiveCount > 0) return (
        <div style={{padding:'60px 0',textAlign:'center'}}>
            <ContentEmpty description="Tất cả học sinh trong lớp đang Bảo lưu/Nghỉ học"/>
            <label style={{marginTop:14,display:'inline-flex',alignItems:'center',gap:6,fontSize:12.5,fontWeight:700,color:C.indigo,cursor:'pointer'}}>
                <input type="checkbox" checked={showInactive} onChange={e=>setShowInactive(e.target.checked)} style={{cursor:'pointer'}}/>
                Hiện {hiddenInactiveCount} HS Bảo lưu/Nghỉ học
            </label>
        </div>
    );
    if (!students.length) return <ContentEmpty description="Lớp chưa có học sinh" style={{padding:'60px 0'}}/>;
    if (!lessons.length)  return <ContentEmpty description="Chưa có buổi học nào" style={{padding:'60px 0'}}/>;

    const classClosed = isClassClosed(classData);
    const renderGrid = (hp, hpLessons) => {
        const roster = students.filter(st => enrolledDuring(classData, st.key, hpLessons));
        if (!roster.length) return <ContentEmpty description="Không có học viên trong giai đoạn này" />;
        return (
        <div style={{position:'relative'}}>
            {!sessionOnly && !warningInToolbar && !classClosed && /^[1-9]\d*$/.test(hp) && <EducationMailButton key={hpLessons[0].key} kind="attendance"
                resourceId={hpLessons[0].key} style={{ marginBottom: 14 }}>
                Gửi cảnh báo vắng học · HP {hp}
            </EducationMailButton>}
            {savingCount > 0 && (
                <div style={{position:'absolute',top:-36,right:0,zIndex:10,
                    background:'#fff',borderRadius:16,padding:'3px 12px',
                    border:`1px solid ${C.indigoBg}`,fontSize:11,fontWeight:700,color:C.indigo,
                    boxShadow:"var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))"}}>
                    Đang lưu…
                </div>
            )}
            {/* scroll ngang bao quanh bảng */}
            <div className="atg-scroll">
                <div className="atg-wrap">
                    <table className="atg-tbl">
                        <colgroup>
                            <col style={{width:200}}/>
                            {hpLessons.map(l => <col key={l.key} style={{width:80}}/>)}
                            <col style={{width:80}}/>
                        </colgroup>
                        <thead>
                            <tr>
                                <th className="atg-th-name" style={{padding:'10px 14px',textAlign:'left',borderBottom:`2px solid ${C.s2}`}}>
                                    <span style={{fontSize:10,fontWeight:700,color:C.s4,textTransform:'uppercase',letterSpacing:'.07em',display:'flex',alignItems:'center',gap:5}}>
                                        <UserOutlined/> Học sinh ({roster.length})
                                    </span>
                                </th>
                                {hpLessons.map(l => (
                                    <th key={l.key} className="atg-th-sess">
                                        <span className="atg-th-date">{l.date ? moment(l.date).format('DD/MM') : '—'}</span>
                                        <span className="atg-th-dow">{l.date ? `T${moment(l.date).isoWeekday()+1}` : ''}</span>
                                        <span className="atg-th-num">B{l.buoi}</span>
                                    </th>
                                ))}
                                <th className="atg-th-sum">
                                    <span style={{fontSize:10,fontWeight:700,color:C.s5,display:'block'}}>Tổng</span>
                                    <span style={{fontSize:9,color:C.s4}}>có mặt / ⌀</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {roster.map((st, idx) => {
                                const [c1,c2] = AV_COLORS[idx % AV_COLORS.length];
                                const eligibleLessons = hpLessons.filter(l => l.status !== 'canceled' && !isClassLessonPaused(classData, l)
                                    && !isStudentExempt(classData, st.key, l));
                                const pCount  = eligibleLessons.filter(l=>['present','late'].includes(l.studentAttendance?.[st.key])).length;
                                const aCount  = eligibleLessons.filter(l=>l.studentAttendance?.[st.key]==='absent').length;
                                const pmCount = eligibleLessons.filter(l=>l.studentAttendance?.[st.key]==='with_permission').length;
                                const marked = pCount + aCount + pmCount;
                                const scores  = eligibleLessons.map(l=>l.studentScores?.[st.key]).filter(s=>s!=null);
                                const avg     = scores.length ? (scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(1) : null;

                                return (
                                    <tr key={st.key}>
                                        <td className="atg-td-name atg-col-name">
                                            <div style={{display:'flex',alignItems:'center',gap:9}}>
                                                <PersonAvatar name={st.displayName} photoURL={st.photoURL} className="atg-av" size={32}
                                                    style={{background:`linear-gradient(135deg,${c1},${c2})`}} />
                                                <div>
                                                    <div className="atg-name">{st.displayName}</div>
                                                    <div className="atg-code">{st.studentCode||st.email?.split('@')[0]||''}</div>
                                                </div>
                                            </div>
                                        </td>
                                        {hpLessons.map(l => (
                                            <td key={l.key} className="atg-td-sess">
                                                <Cell lesson={l} student={st} excused={isStudentExempt(classData, st.key, l)}
                                                    beforeEnrollment={isBeforeStudentEnrollment(classData, st.key, l)}
                                                    classClosed={classClosed} classPaused={isClassLessonPaused(classData, l)}
                                                    pending={pendingMarks.current.get(JSON.stringify([l.key, st.key]))}
                                                    onQuick={handleQuick}
                                                    readOnly={delegated?.readOnly}
                                                    onClear={() => handleQuick(l, st.key, null)}
                                                    onDetail={delegated ? undefined : () => setPanel({open:true,lesson:l,student:st})}/>
                                            </td>
                                        ))}
                                        {/* summary */}
                                        <td className="atg-td-sum">
                                            <div style={{display:'flex',flexDirection:'column',gap:3,alignItems:'center'}}>
                                                <span className="atg-pill" style={{color:C.emerald,background:C.emeraldBg}}>
                                                    {marked ? `${pCount}/${marked}` : '—'}
                                                </span>
                                                {aCount  > 0 && <span className="atg-pill" style={{color:C.red,  background:C.redBg }}>V:{aCount}</span>}
                                                {pmCount > 0 && <span className="atg-pill" style={{color:C.blue, background:C.blueBg}}>P:{pmCount}</span>}
                                                {avg && <span className="atg-pill" style={{color:scoreColor(+avg),background:`${scoreColor(+avg)}15`,fontFamily:"var(--ui-font, Inter, sans-serif)"}}>⌀{avg}</span>}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                            {/* footer */}
                            <tr>
                                <td className="atg-foot" style={{textAlign:'left',paddingLeft:14,color:C.s6}}>
                                    Cả lớp
                                </td>
                                {hpLessons.map(l => {
                                    const eligible = roster.filter(s => !isStudentExempt(classData, s.key, l));
                                    const att  = eligible.filter(s=>['present','late'].includes(l.studentAttendance?.[s.key])).length;
                                    const done = eligible.filter(s => attendanceStatus(l.studentAttendance?.[s.key]) !== 'unmarked').length;
                                    return (
                                        <td key={l.key} className="atg-foot">
                                            {done === 0
                                                ? <span style={{color:C.s3}}>—</span>
                                                : <span style={{color:att===done?C.emerald:C.amber}}>{att}/{done}</span>}
                                        </td>
                                    );
                                })}
                                <td className="atg-foot"/>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );

    };

    return (
        <div className="atg">
            <style dangerouslySetInnerHTML={{__html:CSS}}/>

            {classClosed && <Alert showIcon type="warning" style={{ marginBottom: 14 }}
                message="Lớp đang tạm đóng. Điểm danh và cảnh báo vắng học đã tạm dừng." />}

            {/* Legend */}
            <div className="cd-attendance-legend" style={{display:'flex',gap:8,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
                {Object.entries(ATT).map(([k,v]) => (
                    <span key={k} style={{fontSize:11.5,fontWeight:700,color:v.color,background:v.bg,
                        borderRadius:16,padding:'3px 10px',border:`1px solid ${v.border}40`}}>
                        {v.short} {v.label}
                    </span>
                ))}
                <span style={{fontSize:11,color:C.s4,fontWeight:600,marginLeft:4}}>
                    Tỷ lệ tính trên số lượt đã điểm danh. Bấm ô trống để ghi Có mặt hoặc chọn … để mở tùy chọn.
                </span>
                {hiddenInactiveCount > 0 && (
                    <label style={{marginLeft:'auto',display:'flex',alignItems:'center',gap:6,fontSize:11.5,fontWeight:700,color:C.s4,cursor:'pointer',userSelect:'none'}}>
                        <input type="checkbox" checked={showInactive} onChange={e=>setShowInactive(e.target.checked)} style={{cursor:'pointer'}}/>
                        Hiện cả {hiddenInactiveCount} HS Bảo lưu/Nghỉ học
                    </label>
                )}
            </div>

            {/* Tabs HP nếu có nhiều HP */}
            {hpKeys.length <= 1 ? (
                renderGrid(hpKeys[0], hpGroups[hpKeys[0]] || lessons)
            ) : (
                <Tabs type="card" size="small"
                    items={hpKeys.map(hp => ({
                        key: hp,
                        label: (
                            <span style={{fontWeight:700}}>
                                HP {hp}
                                <Badge count={hpGroups[hp].length}
                                    style={{marginLeft:6,background:C.indigo,fontSize:9,height:16,lineHeight:'16px'}}/>
                            </span>
                        ),
                        children: <div style={{paddingTop:12}}>{renderGrid(hp, hpGroups[hp])}</div>,
                    }))}
                />
            )}

            {/* Detail panel */}
            {!delegated && <DetailPanel
                open={panel.open && !classClosed && !isClassLessonPaused(classData, panel.lesson)}
                onClose={()=>setPanel({open:false,lesson:null,student:null})}
                lesson={panel.lesson}
                student={panel.student}
                onSaved={()=>{}}
            />}
        </div>
    );
}
