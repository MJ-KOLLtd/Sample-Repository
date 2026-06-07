// src/components/Calendar.jsx
import React, { useState, useMemo, useEffect } from 'react';

import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, doc, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';

// Read config injected by Astro page (window.__FIREBASE_CONFIG__)
const firebaseConfig = typeof window !== 'undefined' && window.__FIREBASE_CONFIG__
  ? window.__FIREBASE_CONFIG__
  : {};

const appId = typeof window !== 'undefined' && window.__APP_ID__
  ? window.__APP_ID__
  : 'content-calendar-app';

// Prevent re-initializing Firebase on hot reload
const firebaseApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);

// ─── DATA & CONFIG ──────────────────────────────────────────────────────────

const PLATFORMS = {
  Facebook:    { color: 'text-blue-600',   bgColor: 'bg-blue-50',    borderColor: 'border-blue-200' },
  Instagram:   { color: 'text-pink-600',   bgColor: 'bg-pink-50',    borderColor: 'border-pink-200' },
  TikTok:      { color: 'text-slate-900',  bgColor: 'bg-slate-100',  borderColor: 'border-slate-300' },
  LinkedIn:    { color: 'text-sky-600',    bgColor: 'bg-sky-50',     borderColor: 'border-sky-200' },
  Website:     { color: 'text-emerald-600',bgColor: 'bg-emerald-50', borderColor: 'border-emerald-200' },
  Reddit:      { color: 'text-orange-600', bgColor: 'bg-orange-50',  borderColor: 'border-orange-200' },
  Quora:       { color: 'text-red-700',    bgColor: 'bg-red-50',     borderColor: 'border-red-200' },
  'X (Twitter)':{ color:'text-slate-800',  bgColor: 'bg-slate-50',   borderColor: 'border-slate-400' },
  YouTube:     { color: 'text-red-600',    bgColor: 'bg-red-50',     borderColor: 'border-red-200' },
  Pinterest:   { color: 'text-red-700',    bgColor: 'bg-red-50',     borderColor: 'border-red-200' },
  Newsletter:  { color: 'text-purple-600', bgColor: 'bg-purple-50',  borderColor: 'border-purple-200' },
};

const BRANDS       = ['CEALS', 'CELogic', 'MRDI', 'Other'];
const CONTENT_TYPES = ['Static Image', 'Carousel', 'Short-form Video', 'Long-form Video', 'Article/Blog', 'Thread', 'Other'];
const STATUSES     = ['Draft', 'For Review', 'Scheduled', 'Published'];

const HIGHLIGHT_COLORS = [
  { id: 'red',     class: 'border-red-400',     bgOnly: 'bg-red-50',     label: 'Event / Urgent' },
  { id: 'blue',    class: 'border-blue-400',    bgOnly: 'bg-blue-50',    label: 'Paid Media' },
  { id: 'emerald', class: 'border-emerald-400', bgOnly: 'bg-emerald-50', label: 'Campaign Launch' },
  { id: 'amber',   class: 'border-amber-400',   bgOnly: 'bg-amber-50',   label: 'Holiday / Promo' },
  { id: 'purple',  class: 'border-purple-400',  bgOnly: 'bg-purple-50',  label: 'Other Milestone' },
];

// ─── HELPERS ────────────────────────────────────────────────────────────────

const getDaysInMonth  = (y, m) => new Date(y, m + 1, 0).getDate();
const getFirstDayOfMonth = (y, m) => { let d = new Date(y, m, 1).getDay(); return d === 0 ? 6 : d - 1; };
const formatDateStr   = (y, m, d) => `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
const todayStr        = () => { const t = new Date(); return formatDateStr(t.getFullYear(), t.getMonth(), t.getDate()); };
const getDisplayBrand = (post) => post.brand === 'Other' && post.customBrand ? post.customBrand : post.brand;

const PlatformIcon = ({ name, size = 16 }) => {
  const icons = {
    Facebook:    'f',  Instagram:  '📷', TikTok:   '▶',  LinkedIn:    'in',
    Website:     '🌐', Reddit:     '💬', Quora:    '?',  'X (Twitter)':'𝕏',
    YouTube:     '▶',  Pinterest:  '📌', Newsletter:'✉',
  };
  const styles = PLATFORMS[name] || {};
  return (
    <span
      className={`inline-flex items-center justify-center rounded-md text-[9px] font-black border border-white shadow-sm select-none
        ${styles.bgColor || 'bg-slate-100'} ${styles.color || 'text-slate-500'}`}
      style={{ width: size, height: size, fontSize: size * 0.5 }}
      title={name}
    >
      {icons[name] || name[0]}
    </span>
  );
};

// ─── MAIN COMPONENT ─────────────────────────────────────────────────────────

export default function Calendar() {
  const today = new Date();
  const [user,          setUser]          = useState(null);
  const [loading,       setLoading]       = useState(true);
  const [currentDate,   setCurrentDate]   = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [posts,         setPosts]         = useState([]);
  const [dayHighlights, setDayHighlights] = useState([]);
  const [calendars,     setCalendars]     = useState([]);
  const [activeCalId,   setActiveCalId]   = useState('default-cal');
  const [unlockedCals,  setUnlockedCals]  = useState(['default-cal']);

  // UI state
  const [isFormOpen,       setIsFormOpen]       = useState(false);
  const [selectedDay,      setSelectedDay]      = useState(null);   // { dateStr, label }
  const [dayPosts,         setDayPosts]         = useState(null);
  const [activePost,       setActivePost]       = useState(null);
  const [postToDelete,     setPostToDelete]     = useState(null);
  const [isEditingTitle,   setIsEditingTitle]   = useState(false);
  const [editedTitle,      setEditedTitle]      = useState('');
  const [editedPassword,   setEditedPassword]   = useState('');
  const [showPwd,          setShowPwd]          = useState(false);
  const [verifyingCal,     setVerifyingCal]     = useState(null);
  const [authInput,        setAuthInput]        = useState('');
  const [authError,        setAuthError]        = useState(false);
  const [commentText,      setCommentText]      = useState('');
  const [editingComment,   setEditingComment]   = useState(null);

  const [formData, setFormData] = useState({
    id: null, title: '', platforms: [], brand: 'CEALS', customBrand: '',
    type: 'Static Image', customType: '', status: 'Draft',
    date: '', time: '12:00', assetLink: '', description: '', comments: [],
  });

  const year      = currentDate.getFullYear();
  const month     = currentDate.getMonth();
  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const daysInMonth   = getDaysInMonth(year, month);
  const firstDayIndex = getFirstDayOfMonth(year, month);

  const calendarDays = useMemo(() => {
    const days = [];
    for (let i = 0; i < firstDayIndex; i++) days.push(null);
    for (let i = 1; i <= daysInMonth; i++) days.push(i);
    return days;
  }, [daysInMonth, firstDayIndex]);

  // ── Firebase Auth ──────────────────────────────────────────────────────────

  useEffect(() => {
    signInAnonymously(auth).catch(console.error);
    return onAuthStateChanged(auth, (u) => setUser(u));
  }, []);

  // ── Firestore listeners ────────────────────────────────────────────────────

  useEffect(() => {
    if (!user) return;

    const calRef = collection(db, 'artifacts', appId, 'public', 'data', 'calendars');
    const unsubCals = onSnapshot(calRef, (snap) => {
      const cals = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      if (cals.length === 0) {
        setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'calendars', 'default-cal'), {
          name: 'Content Command Center', createdAt: Date.now(), password: '',
        });
      } else {
        setCalendars(cals.sort((a, b) => a.createdAt - b.createdAt));
      }
    });

    const unsubPosts = onSnapshot(
      collection(db, 'artifacts', appId, 'public', 'data', 'posts'),
      (snap) => { setPosts(snap.docs.map(d => ({ id: d.id, ...d.data() }))); setLoading(false); }
    );

    const unsubHl = onSnapshot(
      collection(db, 'artifacts', appId, 'public', 'data', 'dayHighlights'),
      (snap) => setDayHighlights(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    );

    return () => { unsubCals(); unsubPosts(); unsubHl(); };
  }, [user]);

  const activePosts = useMemo(
    () => posts.filter(p => (p.calendarId || 'default-cal') === activeCalId),
    [posts, activeCalId]
  );
  const activeHighlights = useMemo(
    () => dayHighlights.filter(h => h.calendarId === activeCalId),
    [dayHighlights, activeCalId]
  );

  // Sync detail views with live data
  useEffect(() => {
    if (dayPosts && selectedDay) {
      const updated = activePosts.filter(p => p.date === selectedDay.dateStr);
      if (JSON.stringify(updated) !== JSON.stringify(dayPosts)) setDayPosts(updated);
    }
    if (activePost) {
      const found = activePosts.find(p => p.id === activePost.id);
      if (!found) setActivePost(null);
      else if (JSON.stringify(found) !== JSON.stringify(activePost)) setActivePost(found);
    }
  }, [activePosts]);

  // ── Handlers ───────────────────────────────────────────────────────────────

  const openForm = (dateStr = '', post = null) => {
    if (post) {
      setFormData({ ...post, platforms: post.platforms || (post.platform ? [post.platform] : []), comments: post.comments || [] });
    } else {
      setFormData({ id: null, title: '', platforms: [], brand: 'CEALS', customBrand: '', type: 'Static Image', customType: '', status: 'Draft', date: dateStr || formatDateStr(year, month, 1), time: '12:00', assetLink: '', description: '', comments: [] });
    }
    setIsFormOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.platforms?.length) return;
    const id = formData.id || crypto.randomUUID();
    await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'posts', id), { ...formData, id, calendarId: activeCalId });
    setIsFormOpen(false);
  };

  const openDay = (day) => {
    const dateStr = formatDateStr(year, month, day);
    setSelectedDay({ dateStr, label: `${monthNames[month]} ${day}, ${year}` });
    setDayPosts(activePosts.filter(p => p.date === dateStr));
  };

  const switchCal = async (e) => {
    const val = e.target.value;
    if (val === 'NEW') {
      const id = crypto.randomUUID();
      await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'calendars', id), { name: 'Untitled Calendar', createdAt: Date.now(), password: '' });
      setActiveCalId(id);
      setUnlockedCals(prev => [...prev, id]);
      setEditedTitle('Untitled Calendar');
      setEditedPassword('');
      setIsEditingTitle(true);
    } else {
      const target = calendars.find(c => c.id === val);
      if (target?.password && !unlockedCals.includes(val)) {
        setVerifyingCal(target); setAuthInput(''); setAuthError(false);
      } else {
        setActiveCalId(val);
      }
    }
  };

  const verifyPassword = (e) => {
    e.preventDefault();
    if (authInput === verifyingCal.password) {
      setUnlockedCals(prev => [...prev, verifyingCal.id]);
      setActiveCalId(verifyingCal.id);
      setVerifyingCal(null);
    } else { setAuthError(true); }
  };

  const saveTitle = async () => {
    if (editedTitle.trim()) {
      await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'calendars', activeCalId), { name: editedTitle.trim(), password: editedPassword.trim() }, { merge: true });
    }
    setIsEditingTitle(false);
  };

  const handleComment = async (action, commentId = null, text = '') => {
    if (!activePost) return;
    let comments = [...(activePost.comments || [])];
    if (action === 'ADD' && commentText.trim()) {
      comments.push({ id: crypto.randomUUID(), text: commentText, userId: user?.uid, userName: `User-${user?.uid.substring(0,4)}`, timestamp: Date.now() });
      setCommentText('');
    } else if (action === 'DELETE') {
      comments = comments.filter(c => c.id !== commentId);
    } else if (action === 'EDIT' && text.trim()) {
      comments = comments.map(c => c.id === commentId ? { ...c, text, edited: true } : c);
      setEditingComment(null);
    }
    await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'posts', activePost.id), { ...activePost, comments });
  };

  const setHighlight = async (dateStr, colorId) => {
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'dayHighlights', `${activeCalId}_${dateStr}`);
    if (!colorId) await deleteDoc(ref);
    else await setDoc(ref, { calendarId: activeCalId, date: dateStr, color: colorId });
  };

  // ── RENDER ─────────────────────────────────────────────────────────────────

  if (loading) return (
    <div className="h-screen flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
        <p className="text-sm font-bold text-slate-400 tracking-widest uppercase">Connecting…</p>
      </div>
    </div>
  );

  const activeCal = calendars.find(c => c.id === activeCalId);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 p-4 md:p-8 flex flex-col gap-6">

      {/* ── POST DETAIL VIEW ─────────────────────────────────────────────── */}
      {activePost ? (
        <div className="max-w-4xl mx-auto w-full space-y-5">
          <div className="flex justify-between items-center">
            <button onClick={() => setActivePost(null)} className="flex items-center gap-2 bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-300 px-4 py-2 rounded-xl text-sm font-bold shadow-sm transition-all">
              ← Back
            </button>
            <div className="flex gap-2">
              <button onClick={() => openForm(activePost.date, activePost)} className="px-4 py-2 bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-600 hover:text-white rounded-xl text-sm font-bold transition-all">✏️ Edit</button>
              <button onClick={() => setPostToDelete(activePost.id)} className="px-4 py-2 bg-white border border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-600 hover:bg-red-50 rounded-xl text-sm font-bold transition-all">🗑 Delete</button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border shadow-sm p-8 space-y-8">
            <div className="flex justify-between items-start gap-4 flex-wrap">
              <div>
                <div className="flex gap-2 mb-3 flex-wrap">
                  {(activePost.platforms || []).map(p => (
                    <span key={p} className={`px-3 py-1 rounded-full text-xs font-bold border ${PLATFORMS[p]?.bgColor} ${PLATFORMS[p]?.color} ${PLATFORMS[p]?.borderColor}`}>{p}</span>
                  ))}
                </div>
                <h1 className="text-3xl font-black tracking-tight text-slate-900">{activePost.title}</h1>
                <p className="mt-2 text-sm text-slate-400 font-bold">{activePost.date} · {activePost.time} · {getDisplayBrand(activePost)}</p>
              </div>
              <span className="px-4 py-2 bg-slate-100 border rounded-full text-xs font-black uppercase tracking-widest text-slate-500">{activePost.status}</span>
            </div>

            <div className="grid md:grid-cols-3 gap-8 border-t pt-8">
              <div className="md:col-span-2">
                <p className="text-xs font-black uppercase tracking-widest text-slate-400 mb-3">Description / Brief</p>
                <div className="bg-slate-50 border rounded-xl p-5 text-slate-700 text-sm leading-relaxed whitespace-pre-wrap min-h-[160px]">
                  {activePost.description || 'No brief provided.'}
                </div>
              </div>
              <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-5 space-y-4">
                <p className="text-xs font-black uppercase tracking-widest text-indigo-400">Asset Link</p>
                {activePost.assetLink
                  ? <a href={activePost.assetLink} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 w-full bg-indigo-600 hover:bg-indigo-700 text-white py-3 rounded-xl font-bold text-sm transition-all shadow-md">🔗 Open Link</a>
                  : <p className="text-xs text-indigo-300 text-center py-4 italic">No link provided</p>
                }
              </div>
            </div>

            {/* Comments */}
            <div className="border-t pt-8 space-y-5">
              <p className="text-xs font-black uppercase tracking-widest text-slate-400">Discussion</p>
              <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                {!(activePost.comments?.length) ? (
                  <p className="text-center py-6 text-slate-300 text-sm italic">No comments yet.</p>
                ) : (
                  [...(activePost.comments)].sort((a,b) => a.timestamp - b.timestamp).map(c => (
                    <div key={c.id} className={`flex flex-col ${c.userId === user?.uid ? 'items-end' : 'items-start'}`}>
                      <p className="text-[10px] text-slate-300 font-bold px-1 mb-1">{c.userName} · {new Date(c.timestamp).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</p>
                      <div className={`relative group p-3 rounded-2xl max-w-[80%] text-sm ${c.userId === user?.uid ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
                        {editingComment === c.id ? (
                          <textarea autoFocus className="bg-white/10 text-white outline-none text-sm p-1 rounded resize-none w-48"
                            defaultValue={c.text}
                            onBlur={e => handleComment('EDIT', c.id, e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), handleComment('EDIT', c.id, e.target.value))}
                          />
                        ) : (
                          <>
                            <p className="whitespace-pre-wrap">{c.text}</p>
                            <div className={`absolute top-0 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity ${c.userId === user?.uid ? '-left-16' : '-right-16'}`}>
                              <button onClick={() => setEditingComment(c.id)} className="p-1 hover:bg-slate-200 rounded text-slate-400">✏️</button>
                              <button onClick={() => handleComment('DELETE', c.id)} className="p-1 hover:bg-red-50 rounded text-red-400">🗑</button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="flex gap-3 bg-slate-50 border rounded-2xl p-2">
                <textarea
                  placeholder="Write a comment…"
                  className="flex-1 bg-transparent outline-none p-2 text-sm resize-none min-h-[40px]"
                  value={commentText}
                  onChange={e => setCommentText(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), handleComment('ADD'))}
                />
                <button onClick={() => handleComment('ADD')} disabled={!commentText.trim()}
                  className="self-end p-2 bg-indigo-600 text-white rounded-xl w-10 h-10 flex items-center justify-center hover:bg-indigo-700 disabled:opacity-40 transition-all">
                  ➤
                </button>
              </div>
            </div>
          </div>
        </div>

      /* ── MAIN CALENDAR VIEW ─────────────────────────────────────────────── */
      ) : (
        <div className="max-w-7xl mx-auto w-full space-y-5">

          {/* Header */}
          <div className="bg-white border rounded-2xl shadow-sm p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              {isEditingTitle ? (
                <div className="space-y-2">
                  <input autoFocus className="text-2xl font-black border-b-2 border-indigo-500 outline-none bg-transparent w-full max-w-xs"
                    value={editedTitle} onChange={e => setEditedTitle(e.target.value)} />
                  <div className="flex gap-2 items-center">
                    <input type={showPwd ? 'text' : 'password'} placeholder="Password (optional)"
                      className="px-3 py-2 bg-slate-50 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-indigo-500 w-44"
                      value={editedPassword} onChange={e => setEditedPassword(e.target.value)} />
                    <button type="button" onClick={() => setShowPwd(!showPwd)} className="text-slate-400 text-xs font-bold">{showPwd ? 'Hide' : 'Show'}</button>
                    <button onClick={saveTitle} className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-bold">Save</button>
                    <button onClick={() => setIsEditingTitle(false)} className="text-slate-400 text-sm">Cancel</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => { setEditedTitle(activeCal?.name || ''); setEditedPassword(activeCal?.password || ''); setIsEditingTitle(true); }}
                  className="flex items-center gap-2 group text-left">
                  <h1 className="text-2xl font-black tracking-tight group-hover:text-indigo-600 transition-colors">
                    {activeCal?.name || 'Loading…'}
                    {activeCal?.password && <span className="ml-2 text-slate-300 text-base">🔒</span>}
                  </h1>
                  <span className="text-slate-300 group-hover:text-indigo-400 text-sm transition-colors">✏️</span>
                </button>
              )}
              <div className="flex items-center gap-3 mt-2 flex-wrap">
                <span className="flex items-center gap-1.5 bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded-full border border-emerald-200">
                  <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                  Live Sync
                </span>
                <div className="h-4 w-px bg-slate-200" />
                <select value={activeCalId} onChange={switchCal}
                  className="text-xs bg-slate-50 border rounded-lg px-2 py-1 outline-none focus:ring-2 focus:ring-indigo-400 font-bold cursor-pointer">
                  {calendars.map(c => <option key={c.id} value={c.id}>{c.password ? '🔒 ' : ''}{c.name}</option>)}
                  <option disabled>──────</option>
                  <option value="NEW">+ New Calendar</option>
                </select>
              </div>
            </div>
            <button onClick={() => openForm()} className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl font-black shadow-lg shadow-indigo-200 transition-all text-sm">
              + Add Content
            </button>
          </div>

          {/* Month nav */}
          <div className="bg-white border rounded-xl shadow-sm p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button onClick={() => setCurrentDate(new Date(year, month - 1, 1))} className="p-2 hover:bg-slate-100 rounded-full transition-all font-bold">‹</button>
              <h2 className="text-xl font-black w-52 text-center tracking-tight">{monthNames[month]} {year}</h2>
              <button onClick={() => setCurrentDate(new Date(year, month + 1, 1))} className="p-2 hover:bg-slate-100 rounded-full transition-all font-bold">›</button>
            </div>
            <button onClick={() => setCurrentDate(new Date(today.getFullYear(), today.getMonth(), 1))}
              className="text-xs font-black text-slate-400 hover:text-indigo-600 transition-colors uppercase tracking-widest">Today</button>
          </div>

          {/* Calendar grid */}
          <div className="bg-white rounded-2xl border shadow-sm overflow-hidden">
            <div className="grid grid-cols-7 bg-slate-50 border-b">
              {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => (
                <div key={d} className="py-3 text-center text-[10px] font-black text-slate-400 uppercase tracking-widest">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-px bg-slate-200" style={{ gridAutoRows: '130px' }}>
              {calendarDays.map((day, idx) => {
                if (!day) return <div key={`e${idx}`} className="bg-slate-50/40" />;
                const ds   = formatDateStr(year, month, day);
                const dp   = activePosts.filter(p => p.date === ds).sort((a,b) => a.time.localeCompare(b.time));
                const hl   = activeHighlights.find(h => h.date === ds);
                const hlStyle = hl ? HIGHLIGHT_COLORS.find(c => c.id === hl.color) : null;
                const isToday = ds === todayStr();

                return (
                  <div key={`d${day}-${idx}`} onClick={() => openDay(day)}
                    className={`${hlStyle?.bgOnly || 'bg-white'} p-1.5 cursor-pointer hover:opacity-90 transition-all relative flex flex-col border-t-4 ${hlStyle?.class || 'border-transparent'} ${isToday ? 'ring-2 ring-inset ring-indigo-500 z-10' : ''}`}>
                    <div className="flex justify-between items-center mb-1 px-0.5">
                      <span className={`text-xs font-black ${isToday ? 'text-indigo-600' : 'text-slate-600'}`}>{day}</span>
                      {dp.length > 0 && <span className="text-[9px] font-bold text-slate-300">{dp.length}</span>}
                    </div>
                    <div className="flex-1 overflow-hidden space-y-0.5">
                      {dp.slice(0, 3).map(p => (
                        <div key={p.id} className="text-[8px] bg-white border border-slate-100 rounded px-1 py-0.5 flex items-center gap-1 shadow-sm truncate font-bold leading-tight">
                          <span className="text-slate-300 shrink-0">{p.time}</span>
                          <div className="flex shrink-0">
                            {(p.platforms || []).slice(0,2).map(pl => <PlatformIcon key={pl} name={pl} size={10} />)}
                          </div>
                          <span className="truncate text-slate-600">{p.title}</span>
                        </div>
                      ))}
                      {dp.length > 3 && <p className="text-[8px] text-slate-300 font-bold px-1">+{dp.length - 3} more</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── DAY MODAL ────────────────────────────────────────────────────── */}
      {dayPosts && !activePost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]">
            <div className="p-5 border-b flex justify-between items-center">
              <div>
                <h3 className="font-black text-lg">{selectedDay?.label}</h3>
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{dayPosts.length} items</p>
              </div>
              <button onClick={() => setDayPosts(null)} className="p-2 hover:bg-slate-100 rounded-full transition-all text-slate-400">✕</button>
            </div>
            {/* Highlight picker */}
            <div className="px-5 py-3 border-b bg-slate-50 flex items-center gap-3 flex-wrap">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Highlight:</span>
              <button onClick={() => setHighlight(selectedDay?.dateStr, null)} className="w-6 h-6 rounded-full border bg-white text-slate-300 flex items-center justify-center text-xs font-bold hover:border-slate-400 transition-all" title="Clear">×</button>
              {HIGHLIGHT_COLORS.map(c => (
                <button key={c.id} onClick={() => setHighlight(selectedDay?.dateStr, c.id)}
                  className={`w-6 h-6 rounded-full border-2 transition-all hover:scale-110 ${c.bgOnly} ${activeHighlights.find(h => h.date === selectedDay?.dateStr)?.color === c.id ? 'border-indigo-500 scale-110 shadow-md' : 'border-transparent'}`}
                  title={c.label}
                />
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/40">
              {dayPosts.length === 0
                ? <p className="text-center py-12 text-slate-300 font-bold">No content here yet.</p>
                : dayPosts.sort((a,b) => a.time.localeCompare(b.time)).map(p => (
                  <div key={p.id} onClick={() => { setActivePost(p); setDayPosts(null); }}
                    className="bg-white border rounded-xl p-4 flex items-center gap-4 cursor-pointer hover:border-indigo-300 hover:shadow-md transition-all group">
                    <div className="flex shrink-0">
                      {(p.platforms || []).slice(0,3).map(pl => <PlatformIcon key={pl} name={pl} size={24} />)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-black text-sm truncate">{p.title}</p>
                      <p className="text-[10px] text-slate-400 font-bold">{p.time} · {getDisplayBrand(p)} · {(p.platforms||[]).join(', ')}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {(p.comments?.length > 0) && <span className="text-[10px] bg-indigo-50 text-indigo-500 px-2 py-0.5 rounded-full font-bold border border-indigo-100">💬 {p.comments.length}</span>}
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={e => { e.stopPropagation(); openForm(selectedDay?.dateStr, p); }} className="p-2 hover:bg-indigo-50 rounded-lg text-indigo-400 text-xs">✏️</button>
                        <button onClick={e => { e.stopPropagation(); setPostToDelete(p.id); }} className="p-2 hover:bg-red-50 rounded-lg text-red-400 text-xs">🗑</button>
                      </div>
                    </div>
                  </div>
                ))
              }
              <button onClick={() => { openForm(selectedDay?.dateStr); setDayPosts(null); }}
                className="w-full py-4 border-2 border-dashed border-slate-200 rounded-xl text-slate-300 font-bold hover:text-indigo-500 hover:border-indigo-200 hover:bg-indigo-50/50 transition-all text-sm">
                + Add Content
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── FORM MODAL ───────────────────────────────────────────────────── */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <form onSubmit={handleSubmit} className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="p-5 border-b bg-slate-50 flex justify-between items-center">
              <h3 className="font-black">{formData.id ? 'Edit Content' : 'Schedule Content'}</h3>
              <button type="button" onClick={() => setIsFormOpen(false)} className="p-2 hover:bg-slate-100 rounded-full text-slate-400">✕</button>
            </div>
            <div className="p-6 space-y-5 overflow-y-auto">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Title / Hook</label>
                <input required placeholder="Enter hook or title…" className="w-full p-3 bg-slate-50 border rounded-xl font-bold outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  value={formData.title} onChange={e => setFormData({...formData, title: e.target.value})} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Date</label>
                  <input type="date" required className="w-full p-3 bg-slate-50 border rounded-xl font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                    value={formData.date} onChange={e => setFormData({...formData, date: e.target.value})} />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Time</label>
                  <input type="time" required className="w-full p-3 bg-slate-50 border rounded-xl font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                    value={formData.time} onChange={e => setFormData({...formData, time: e.target.value})} />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Platforms (pick one or more)</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {Object.keys(PLATFORMS).map(p => {
                    const sel = (formData.platforms || []).includes(p);
                    const s   = PLATFORMS[p];
                    return (
                      <button key={p} type="button"
                        onClick={() => setFormData(prev => ({ ...prev, platforms: prev.platforms.includes(p) ? prev.platforms.filter(x => x !== p) : [...prev.platforms, p] }))}
                        className={`flex items-center gap-2 p-2 rounded-xl border text-xs font-bold transition-all ${sel ? `${s.bgColor} ${s.borderColor} ${s.color} ring-2 ring-indigo-400/20` : 'bg-white border-slate-200 text-slate-400 hover:border-slate-300'}`}>
                        <PlatformIcon name={p} size={18} />
                        {p}
                        {sel && <span className="ml-auto">✓</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Brand</label>
                  <div className="flex gap-2">
                    <select className={`p-3 bg-slate-50 border rounded-xl font-bold outline-none ${formData.brand === 'Other' ? 'w-1/2' : 'w-full'}`}
                      value={formData.brand} onChange={e => setFormData({...formData, brand: e.target.value})}>
                      {BRANDS.map(b => <option key={b}>{b}</option>)}
                    </select>
                    {formData.brand === 'Other' && (
                      <input placeholder="Specify…" className="w-1/2 p-3 bg-white border rounded-xl font-bold outline-none"
                        value={formData.customBrand} onChange={e => setFormData({...formData, customBrand: e.target.value})} />
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Status</label>
                  <select className="w-full p-3 bg-slate-50 border rounded-xl font-bold outline-none"
                    value={formData.status} onChange={e => setFormData({...formData, status: e.target.value})}>
                    {STATUSES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Asset / Drive Link</label>
                <input placeholder="Paste link here…" className="w-full p-3 bg-slate-50 border rounded-xl font-bold outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                  value={formData.assetLink} onChange={e => setFormData({...formData, assetLink: e.target.value})} />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Description / Brief</label>
                <textarea rows={4} placeholder="What's the story? Any graphic notes or keyword targets?"
                  className="w-full p-3 bg-slate-50 border rounded-xl text-sm resize-none outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-medium"
                  value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} />
              </div>
            </div>
            <div className="p-5 border-t bg-slate-50 flex justify-end gap-3">
              <button type="button" onClick={() => setIsFormOpen(false)} className="px-5 py-2 text-slate-400 hover:text-slate-600 font-bold transition-all">Cancel</button>
              <button type="submit" disabled={!formData.platforms?.length}
                className="bg-indigo-600 text-white px-8 py-2.5 rounded-xl font-black shadow-lg hover:bg-indigo-700 transition-all disabled:opacity-40">
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── PASSWORD MODAL ───────────────────────────────────────────────── */}
      {verifyingCal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/80 backdrop-blur-md p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-8 space-y-6 text-center">
            <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center mx-auto text-3xl">🔒</div>
            <div>
              <h3 className="text-xl font-black">Protected Workspace</h3>
              <p className="text-sm text-slate-400 mt-1 font-bold">"{verifyingCal.name}"</p>
            </div>
            <form onSubmit={verifyPassword} className="space-y-4">
              <input autoFocus type="password" placeholder="Enter password"
                className={`w-full p-3 bg-slate-50 border rounded-xl font-bold text-center outline-none transition-all ${authError ? 'border-red-500 ring-2 ring-red-100' : 'focus:ring-2 focus:ring-indigo-500'}`}
                value={authInput} onChange={e => { setAuthInput(e.target.value); setAuthError(false); }} />
              {authError && <p className="text-xs text-red-500 font-bold">Incorrect password.</p>}
              <div className="flex gap-3">
                <button type="button" onClick={() => setVerifyingCal(null)} className="flex-1 py-3 text-slate-400 font-bold">Cancel</button>
                <button type="submit" className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-black hover:bg-indigo-700 transition-all shadow-lg">Unlock</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── DELETE CONFIRM ───────────────────────────────────────────────── */}
      {postToDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white p-8 rounded-2xl shadow-2xl text-center space-y-4 w-full max-w-sm">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto text-3xl">🗑</div>
            <h3 className="font-black text-2xl">Delete this post?</h3>
            <p className="text-sm text-slate-400 font-bold">This is permanent and affects all users in real-time.</p>
            <div className="flex gap-3 pt-2">
              <button onClick={() => setPostToDelete(null)} className="flex-1 py-3 font-bold text-slate-400 hover:bg-slate-100 rounded-xl transition-all">Cancel</button>
              <button onClick={async () => { await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'posts', postToDelete)); setPostToDelete(null); setActivePost(null); }}
                className="flex-1 py-3 bg-red-600 text-white rounded-xl font-black hover:bg-red-700 transition-all shadow-lg">Delete</button>
            </div>
          </div>
        </div>
      )}

      <footer className="text-center text-[10px] text-slate-200 font-black tracking-widest uppercase mt-auto pt-8">
        Content Command Center · Built by MJ Habal
      </footer>
    </div>
  );
}
