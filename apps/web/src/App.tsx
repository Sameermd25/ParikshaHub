import React, { useEffect, useState } from 'react';
import {
  Activity,
  Moon,
  Sun,
  ArrowRight,
  FileCheck,
  GraduationCap,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const TOKEN_KEY = 'parikshahub_token';

type Candidate = {
  id: string;
  fullName: string;
  applicationNo: string;
  dob: string;
  preferences: string[];
  payment?: { status: string; amount: number } | null;
  seat?: { day: number; shift: number; centre: { name: string; address: string } } | null;
  admitCards?: Array<{ id: string; version: number; status: string; pdfUrl?: string | null }>;
  result?: { status: string; normalizedMarks: number; rank: number | null; revision: number } | null;
};

type AuthState = { token: string; role: string; candidate: Candidate | null; email?: string };

async function apiRequest(path: string, options: RequestInit = {}, token?: string) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${API}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || 'Request failed');
  return data;
}

function ThemeButton({ theme, onToggle }: { theme: 'light' | 'dark'; onToggle: () => void }) {
  return <button type="button" className="theme-toggle" onClick={onToggle} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}>{theme === 'light' ? <Moon size={16}/> : <Sun size={16}/>}<span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span></button>;
}

function AuthScreen({ onAuthenticated, theme, onToggleTheme }: { onAuthenticated: (auth: AuthState) => void; theme: 'light' | 'dark'; onToggleTheme: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('admin@pariksha.demo');
  const [password, setPassword] = useState('Admin@12345');
  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('2000-01-01');
  const [preferences, setPreferences] = useState('Hyderabad, Rangareddy, Medchal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      let data: any;
      if (mode === 'login') {
        data = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
        });
      } else {
        const districts = preferences.split(',').map((item) => item.trim()).filter(Boolean);
        if (new Set(districts).size !== 3 || districts.length !== 3) {
          throw new Error('Enter exactly three different district preferences, separated by commas.');
        }
        data = await apiRequest('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            password,
            fullName: fullName.trim(),
            dob,
            preferences: districts,
            disability: false,
            feeWaiver: false,
            requiresGroundFloor: false,
            requiresScribe: false,
          }),
        });
      }
      if (!data.token) throw new Error('The server did not return an access token.');
      const auth: AuthState = {
        token: data.token,
        role: data.role || 'CANDIDATE',
        candidate: data.candidate || null,
        email: email.trim().toLowerCase(),
      };
      localStorage.setItem(TOKEN_KEY, auth.token);
      onAuthenticated(auth);
    } catch (err: any) {
      setError(err.message || 'Unable to sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page" data-theme={theme}>
      <section className="auth-intro">
        <div className="auth-brand"><span className="logo">P</span><span><b>ParikshaHub</b><small>EXAM OPERATIONS PLATFORM</small></span></div>
        <div className="intro-copy">
          <span className="eyebrow">ONE PLATFORM · EVERY EXAM STAGE</span>
          <h1>Examinations, managed with clarity.</h1>
          <p>A single workspace for candidate applications, payments, centre allocation, admit cards, evaluation and results.</p>
          <div className="intro-points">
            <div><ShieldCheck size={18}/><span>Role-based access for administrators and candidates</span></div>
            <div><Activity size={18}/><span>Live operational overview and exam workflows</span></div>
            <div><FileCheck size={18}/><span>Traceable scoring and result publication</span></div>
          </div>
        </div>
        <small className="intro-foot">LOCAL DEMO ENVIRONMENT · DO NOT USE DEMO ACCOUNTS IN PRODUCTION</small>
      </section>

      <section className="auth-panel-wrap">
        <div className="auth-panel"><div className="auth-theme-row"><ThemeButton theme={theme} onToggle={onToggleTheme}/></div>
          <div className="auth-heading">
            <div className="auth-mark"><KeyRound size={20}/></div>
            <span className="eyebrow">SECURE PORTAL ACCESS</span>
            <h2>{mode === 'login' ? 'Welcome back' : 'Create candidate account'}</h2>
            <p>{mode === 'login' ? 'Sign in to continue to your ParikshaHub workspace.' : 'Register to start your examination application.'}</p>
          </div>

          <div className="auth-tabs">
            <button type="button" className={mode === 'login' ? 'selected' : ''} onClick={() => { setMode('login'); setError(''); }}>Sign in</button>
            <button type="button" className={mode === 'register' ? 'selected' : ''} onClick={() => { setMode('register'); setEmail(''); setPassword(''); setFullName(''); setError(''); }}>Candidate registration</button>
          </div>

          <form className="auth-form" onSubmit={submit}>
            {mode === 'register' && <label>Full name<input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" autoComplete="name" required/></label>}
            <label>Email address<span className="input-wrap"><Mail size={16}/><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="username" required/></span></label>
            <label>Password<span className="input-wrap"><KeyRound size={16}/><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required/></span></label>
            {mode === 'register' && <>
              <label>Date of birth<input type="date" value={dob} onChange={(e) => setDob(e.target.value)} required/></label>
              <label>District preferences <small>(enter exactly 3, separated by commas)</small><input value={preferences} onChange={(e) => setPreferences(e.target.value)} placeholder="Hyderabad, Rangareddy, Medchal" required/></label>
            </>}
            {error && <div className="auth-error" role="alert">{error}</div>}
            <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in to ParikshaHub' : 'Create candidate account'}<ArrowRight size={17}/></button>
          </form>

          {mode === 'login' && <div className="demo-credentials">
            <b>Demo access</b>
            <div><span>Administrator</span><code>admin@pariksha.demo</code><code>Admin@12345</code></div>
            <div><span>Candidate</span><code>candidate@pariksha.demo</code><code>Candidate@123</code></div>
            <small>Use either demo account to explore the local platform.</small>
          </div>}
          <div className="auth-switch">{mode === 'login' ? <>New candidate? <button type="button" onClick={() => { setMode('register'); setEmail(''); setPassword(''); }}>Create an account <UserPlus size={14}/></button></> : <>Already registered? <button type="button" onClick={() => { setMode('login'); setError(''); }}>Sign in instead</button></>}</div>
        </div>
      </section>
    </div>
  );
}

function CandidatePortal({ auth, onLogout, theme, onToggleTheme }: { auth: AuthState; onLogout: () => void; theme: 'light' | 'dark'; onToggleTheme: () => void }) {
  const [candidate, setCandidate] = useState<Candidate | null>(auth.candidate);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function refresh() {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/api/me', {}, auth.token);
      setCandidate(data.candidate);
    } catch (err: any) {
      setError(err.message || 'Unable to load your application.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { refresh(); }, []);

  async function simulatePayment() {
    if (!candidate) return;
    setMessage(''); setError('');
    try {
      await apiRequest(`/api/payments/simulate/${candidate.id}`, { method: 'POST', body: JSON.stringify({ gatewayReference: `DEMO-${Date.now()}` }) }, auth.token);
      setMessage('Demo payment marked as received.');
      await refresh();
    } catch (err: any) { setError(err.message || 'Payment simulation failed.'); }
  }

  async function requestCard() {
    if (!candidate) return;
    setMessage(''); setError('');
    try {
      await apiRequest(`/api/candidates/${candidate.id}/admit-card`, { method: 'POST', body: JSON.stringify({}) }, auth.token);
      setMessage('Admit card request queued. Refresh in a moment to check its status.');
      await refresh();
    } catch (err: any) { setError(err.message || 'Unable to request admit card.'); }
  }

  return <div className="candidate-page" data-theme={theme}>
    <header className="candidate-top"><div className="auth-brand"><span className="logo">P</span><span><b>ParikshaHub</b><small>CANDIDATE PORTAL</small></span></div><div className="candidate-header-actions"><ThemeButton theme={theme} onToggle={onToggleTheme}/><button className="logout-btn" onClick={onLogout}><LogOut size={16}/> Sign out</button></div></header>
    <main className="candidate-main">
      <div className="candidate-welcome"><div><span className="eyebrow">CANDIDATE WORKSPACE</span><h1>Hello, {candidate?.fullName || 'Candidate'}</h1><p>Track your examination application and important updates here.</p></div><button className="refresh" onClick={refresh} disabled={loading}><RefreshCw size={16}/> Refresh</button></div>
      {error && <div className="error">{error}</div>}{message && <div className="success-message">{message}</div>}
      {candidate && <>
        <section className="candidate-id-card"><div><small>APPLICATION NUMBER</small><strong>{candidate.applicationNo}</strong></div><span className="candidate-status">{candidate.payment?.status || 'APPLICATION RECEIVED'}</span></section>
        <div className="candidate-cards">
          <article><Wallet/><span>Payment status</span><b>{candidate.payment?.status || 'Pending'}</b><small>₹{candidate.payment?.amount ?? 500} application fee</small>{candidate.payment?.status === 'PENDING' && <button onClick={simulatePayment}>Simulate demo payment</button>}</article>
          <article><MapPin/><span>Centre allocation</span><b>{candidate.seat?.centre?.name || 'Not allocated yet'}</b><small>{candidate.seat ? `Day ${candidate.seat.day} · Shift ${candidate.seat.shift}` : 'Allocation appears after payment and admin allocation.'}</small></article>
          <article><FileCheck/><span>Admit card</span><b>{candidate.admitCards?.[0]?.status || 'Not generated'}</b><small>{candidate.admitCards?.[0] ? `Version ${candidate.admitCards[0].version}` : 'Available after centre allocation.'}</small>{candidate.seat && <button onClick={requestCard}>Request admit card</button>}</article>
          <article><GraduationCap/><span>Examination result</span><b>{candidate.result?.status || 'Not published'}</b><small>{candidate.result?.status === 'PUBLISHED' ? `Marks ${candidate.result.normalizedMarks} · Rank ${candidate.result.rank ?? '—'}` : 'Your result will appear here after publication.'}</small></article>
        </div>
        <section className="panel candidate-details"><h2>Application details</h2><div><span>Registered email</span><b>{auth.email || '—'}</b></div><div><span>Date of birth</span><b>{candidate.dob?.slice(0, 10) || '—'}</b></div><div><span>District preferences</span><b>{candidate.preferences?.join(' · ') || '—'}</b></div></section>
      </>}
    </main>
  </div>;
}

function AdminDashboard({ auth, onLogout, theme, onToggleTheme }: { auth: AuthState; onLogout: () => void; theme: 'light' | 'dark'; onToggleTheme: () => void }) {
  const [data, setData] = useState<any>(null);
  const [appNo, setAppNo] = useState('');
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState('Overview');
  const [allocationRun, setAllocationRun] = useState<any>(null);
  const [allocationBusy, setAllocationBusy] = useState(false);
  const [allocationError, setAllocationError] = useState('');
  const [moduleData, setModuleData] = useState<any>({});
  const [moduleBusy, setModuleBusy] = useState(false);
  const [moduleError, setModuleError] = useState('');
  const [candidateQuery, setCandidateQuery] = useState('');
  const [scanCandidateId, setScanCandidateId] = useState('');
  const [scanBatchKey, setScanBatchKey] = useState(`BATCH-${new Date().toISOString().slice(0,10)}`);
  const [scanAnswers, setScanAnswers] = useState('{"1":"A","2":"A"}');
  const [scanFile, setScanFile] = useState<File | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [answerShift, setAnswerShift] = useState('1');
  const [answerKeyJson, setAnswerKeyJson] = useState('');
  const [publishBusy, setPublishBusy] = useState(false);
  const [resultPublishBusy, setResultPublishBusy] = useState(false);
  const [publishTime, setPublishTime] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0,16));
  const tabs = ['Overview', 'Candidates', 'Payments', 'Allocation', 'Admit cards', 'Scanning & scoring', 'Results', 'Audit trail'];

  async function refresh() {
    setLoading(true);
    try { setData(await apiRequest('/api/admin/overview', {}, auth.token)); setError(''); }
    catch (err: any) { setError(err.message || 'Unable to load admin overview.'); }
    finally { setLoading(false); }
  }
  async function loadModule(selected = tab, query = '') {
    const routes: Record<string, string> = {
      Candidates: `/api/admin/candidates${query ? `?q=${encodeURIComponent(query)}` : ''}`,
      Payments: '/api/admin/payments',
      'Admit cards': '/api/admin/admit-cards',
      'Scanning & scoring': '/api/admin/scanning/sheets',
      Results: '/api/admin/results',
      'Audit trail': '/api/admin/audit',
    };
    const route = routes[selected];
    if (!route) return;
    setModuleBusy(true); setModuleError('');
    try { setModuleData(await apiRequest(route, {}, auth.token)); }
    catch (err: any) { setModuleError(err.message || `Unable to load ${selected.toLowerCase()}.`); }
    finally { setModuleBusy(false); }
  }
  useEffect(() => { refresh(); }, []);
  useEffect(() => { if (tab !== 'Overview' && tab !== 'Allocation') loadModule(tab); }, [tab]);

  async function lookup(event: React.FormEvent) {
    event.preventDefault(); setResult(null); setError('');
    try { setResult(await apiRequest(`/api/results/${encodeURIComponent(appNo)}`)); }
    catch (err: any) { setError(err.message || 'Result lookup failed.'); }
  }
  async function runSeatAllocation() {
    setAllocationBusy(true); setAllocationError(''); setAllocationRun(null);
    try { const response = await apiRequest('/api/admin/allocation/run', { method: 'POST', body: JSON.stringify({}) }, auth.token); setAllocationRun(response); await refresh(); }
    catch (err: any) { setAllocationError(err.message || 'Seat allocation could not be completed.'); }
    finally { setAllocationBusy(false); }
  }
  async function requestAdminAdmitCard(candidateId: string) {
    setModuleError('');
    try {
      await apiRequest(`/api/candidates/${candidateId}/admit-card`, { method: 'POST', body: JSON.stringify({}) }, auth.token);
      setModuleError('Admit card generation queued. Refresh this page shortly to check the PDF status.');
      await loadModule(tab === 'Admit cards' ? 'Admit cards' : 'Candidates', candidateQuery);
    } catch (err: any) { setModuleError(err.message || 'Could not request admit card. Ensure the candidate has an allocated seat.'); }
  }
  async function scoreSheet(sheetId: string) {
    setModuleError('');
    try { await apiRequest(`/api/scoring/${sheetId}`, { method: 'POST', body: JSON.stringify({}) }, auth.token); await loadModule('Scanning & scoring'); }
    catch (err: any) { setModuleError(err.message || 'Could not queue scoring.'); }
  }
  async function uploadScan(event: React.FormEvent) {
    event.preventDefault(); setScanBusy(true); setModuleError('');
    try {
      if (!scanFile) throw new Error('Choose an answer-sheet image first.');
      const answers = JSON.parse(scanAnswers);
      const imageBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = () => reject(new Error('Could not read the selected image.'));
        reader.readAsDataURL(scanFile);
      });
      await apiRequest('/api/scanning/upload', { method: 'POST', body: JSON.stringify({ candidateId: scanCandidateId.trim(), batchKey: scanBatchKey.trim(), hubId: 'LOCAL-ADMIN', answers, imageBase64, mimeType: scanFile.type || 'image/jpeg' }) }, auth.token);
      setScanFile(null); await loadModule('Scanning & scoring');
    } catch (err: any) { setModuleError(err.message || 'Upload failed. Check candidate ID and answer JSON.'); }
    finally { setScanBusy(false); }
  }
  async function publishAnswerKey(event: React.FormEvent) {
    event.preventDefault(); setPublishBusy(true); setModuleError('');
    try { const answers = JSON.parse(answerKeyJson); if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw new Error('Answer key must be a JSON object.'); const missing = Array.from({ length: 150 }, (_, i) => String(i + 1)).filter((q) => !Object.prototype.hasOwnProperty.call(answers, q)); if (missing.length) throw new Error(`Answer key is incomplete: add question numbers ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''} (150 questions required).`); await apiRequest(`/api/admin/answer-keys/${answerShift}/publish`, { method: 'POST', body: JSON.stringify({ answers }) }, auth.token); await loadModule('Scanning & scoring'); setModuleError('Answer key published; scoring jobs queued for eligible sheets.'); }
    catch (err: any) { setModuleError(err.message || 'Could not publish answer key. Check the JSON.'); }
    finally { setPublishBusy(false); }
  }
  async function publishResultsNow() {
    if (resultPublishBusy) return;
    setResultPublishBusy(true); setModuleError('');
    try {
      const response = await apiRequest('/api/admin/results/publish', { method: 'POST', body: JSON.stringify({ announcedAt: new Date(publishTime).toISOString() }) }, auth.token);
      setModuleError(response.alreadyPublished
        ? 'Results are already published. No duplicate result, revision, or audit event was created.'
        : `Results published successfully (${response.published} candidate${response.published === 1 ? '' : 's'}).`);
      await loadModule('Results'); await refresh();
    } catch (err: any) { setModuleError(err.message || 'Result publication failed. Ensure all eligible sheets are scored.'); }
    finally { setResultPublishBusy(false); }
  }
  async function downloadCard(cardId: string) {
    try {
      const response = await fetch(`${API}/api/admit-cards/${cardId}/download`, { headers: { Authorization: `Bearer ${auth.token}` } });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || 'Admit card PDF is not ready.'); }
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `admit-card-${cardId}.pdf`; anchor.click(); URL.revokeObjectURL(url);
    } catch (err: any) { setModuleError(err.message || 'Download failed.'); }
  }
  const stats = [
    ['Applications', data?.candidates ?? '—', Users], ['Payments received', data?.paid ?? '—', Wallet],
    ['Seats allocated', data?.allocated ?? '—', MapPin], ['Sheets scored', `${data?.scored ?? '—'} / ${data?.sheets ?? '—'}`, FileCheck],
    ['Published results', data?.results ?? '—', ShieldCheck],
  ];
  const table = (headers: string[], rows: any[][]) => <div className="admin-table-wrap"><table className="admin-table"><thead><tr>{headers.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.length ? rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell ?? '—'}</td>)}</tr>) : <tr><td colSpan={headers.length}>No records found.</td></tr>}</tbody></table></div>;
  const candidates = moduleData.candidates || [];
  const centres = moduleData.centres || [];
  const sheets = moduleData.sheets || [];
  const payments = moduleData.payments || [];
  const cards = moduleData.admitCards || [];
  const eligibleCandidates = moduleData.eligibleCandidates || [];
  const results = moduleData.results || [];
  const events = moduleData.events || [];

  return <div className="shell" data-theme={theme}>
    <aside><div className="brand"><div className="logo">P</div><div><b>ParikshaHub</b><small>EXAM OPERATIONS</small></div></div><nav>{tabs.map((item) => <button className={tab === item ? 'active' : ''} onClick={() => setTab(item)} key={item}>{item}</button>)}</nav><div className="sidebottom"><span className="dot"/> All systems operational<small>Demo environment · v1.0</small></div></aside>
    <main><header><div><small>SSRB / ADMIN CONSOLE</small><h1>{tab}</h1><p>Manage the examination lifecycle from one reliable workspace.</p></div><div className="header-actions"><ThemeButton theme={theme} onToggle={onToggleTheme}/><span className="signed-in">{auth.email || 'Administrator'}</span><button className="refresh" onClick={() => tab === 'Overview' || tab === 'Allocation' ? refresh() : loadModule(tab)} disabled={loading || moduleBusy}><RefreshCw size={16}/> Refresh</button><button className="logout-btn" onClick={onLogout}><LogOut size={16}/> Sign out</button></div></header>
      {error && <div className="error">{error}</div>}{moduleError && <div className={(moduleError.toLowerCase().includes('published') || moduleError.includes('queued.')) ? 'success-message' : 'error'}>{moduleError}</div>}
      {tab === 'Overview' ? <><div className="stats">{stats.map(([name, value, Icon]: any) => <article className="stat" key={name}><div className="stathead">{name}<Icon size={18}/></div><strong>{value}</strong><small>Live platform count</small></article>)}</div><div className="grid"><section className="panel"><div className="panelhead"><div><h2>Result lookup</h2><p>Public candidate result read model</p></div><Search size={19}/></div><form onSubmit={lookup} className="lookup"><input placeholder="Enter application number (PH-...)" value={appNo} onChange={(e) => setAppNo(e.target.value)} required/><button>Find result</button></form>{result && <div className="result"><b>{result.applicationNo}</b><strong>{result.marks} marks</strong><span>Rank #{result.rank} · Revision {result.revision}</span></div>}</section><section className="panel"><div className="panelhead"><div><h2>Platform health</h2><p>Core service availability</p></div><Activity size={19}/></div>{['API & candidate service', 'PostgreSQL database', 'Redis job queue', 'Background worker', 'Frontend application'].map((item) => <div className="health" key={item}><span>{item}</span><b><i/> Operational</b></div>)}</section></div><section className="panel flow"><h2>Examination lifecycle</h2><div className="steps">{['Application', 'Fee payment', 'Seat allocation', 'Admit card', 'Answer sheets', 'Scoring', 'Final result'].map((item, index) => <div key={item}><span>{String(index + 1).padStart(2, '0')}</span><b>{item}</b></div>)}</div></section></>
      : tab === 'Candidates' ? <section className="panel"><div className="panelhead"><div><h2>Registered candidates</h2><p>Candidate accounts, applications and current examination progress</p></div><Users size={20}/></div><form className="lookup" onSubmit={(e) => { e.preventDefault(); loadModule('Candidates', candidateQuery); }}><input placeholder="Search name, email or application number" value={candidateQuery} onChange={(e) => setCandidateQuery(e.target.value)}/><button>Search</button></form>{moduleBusy ? <p className="muted">Loading candidates…</p> : table(['Candidate','Candidate ID','Application no.','Email','Payment','Centre','Admit card','Result','Action'], candidates.map((c: any) => [c.fullName,c.id,c.applicationNo,c.user?.email,c.payment?.status,c.seat?.centre?.name,c.admitCards?.[0]?.status,c.result?.status,c.seat && c.admitCards?.[0]?.status !== 'VALID' ? <button className="small-action" onClick={()=>requestAdminAdmitCard(c.id)}>Generate card</button> : '—']))}</section>
      : tab === 'Payments' ? <section className="panel"><div className="panelhead"><div><h2>Payment register</h2><p>Demo payment records and gateway references (read-only)</p></div><Wallet size={20}/></div>{moduleBusy ? <p className="muted">Loading payments…</p> : table(['Application no.','Candidate','Email','Amount','Status','Gateway reference','Updated'], payments.map((p: any) => [p.candidate?.applicationNo,p.candidate?.fullName,p.candidate?.user?.email,`₹${p.amount}`,p.status,p.gatewayReference,p.updatedAt ? new Date(p.updatedAt).toLocaleString() : '—']))}</section>
      : tab === 'Allocation' ? <><section className="panel allocation-panel"><div className="panelhead"><div><h2>Run examination centre allocation</h2><p>Assign eligible paid or fee-waived candidates using district preferences and accessibility requirements.</p></div><MapPin size={20}/></div><div className="allocation-metrics"><article><span>Paid applications</span><b>{data?.paid ?? '—'}</b></article><article><span>Already allocated</span><b>{data?.allocated ?? '—'}</b></article><article><span>Pending paid applications</span><b>{data ? Math.max(0, data.paid - data.allocated) : '—'}</b></article></div><div className="allocation-note">Candidates are allocated in application order. The allocator follows district preferences and centre capacity. Re-running does not duplicate existing allocations.</div>{allocationError && <div className="error">{allocationError}</div>}<button className="allocation-run" onClick={runSeatAllocation} disabled={allocationBusy}>{allocationBusy ? 'Allocating seats…' : 'Run seat allocation'}</button>{allocationRun && <div className="allocation-result"><div className="allocation-result-head"><h3>Allocation completed</h3><span>{allocationRun.assigned} assigned · {allocationRun.unassigned} unassigned</span></div>{table(['Application no.','Centre','Exam day','Shift'], (allocationRun.assignments || []).map((a: any) => [a.applicationNo || a.candidateId,a.centre,a.day,a.shift]))}</div>}</section><section className="panel"><div className="panelhead"><div><h2>Examination centres</h2><p>Seeded centre capacity by district</p></div><MapPin size={20}/></div><button className="secondary-action" onClick={async()=>{setModuleData(await apiRequest('/api/admin/centres',{},auth.token));}}>Load centres</button>{centres.length > 0 && table(['Centre','District','Address','Total seats','Ground-floor','Scribe','Allocations'], centres.map((c: any) => [c.name,c.district,c.address,c.totalSeats,c.groundFloorSeats,c.scribeSeats,c._count?.allocations]))}</section></>
      : tab === 'Admit cards' ? <><section className="panel"><div className="panelhead"><div><h2>Generate admit cards</h2><p>Only candidates with an allocated examination centre are eligible. Generation runs in the background.</p></div><FileCheck size={20}/></div>{moduleBusy ? <p className="muted">Loading eligible candidates…</p> : table(['Application no.','Candidate','Email','Centre','Latest card','Action'], eligibleCandidates.map((c: any) => { const latest = c.admitCards?.[0]; const busy = latest && ['QUEUED','PROCESSING'].includes(latest.status); const valid = latest?.status === 'VALID'; return [c.applicationNo,c.fullName,c.user?.email,c.seat?.centre?.name,latest ? `v${latest.version} · ${latest.status}` : 'Not generated',valid ? 'Already generated' : busy ? 'Generation queued' : <button className="small-action" onClick={() => requestAdminAdmitCard(c.id)}>Generate card</button>]; }))}</section><section className="panel"><div className="panelhead"><div><h2>Admit card register</h2><p>Generated card versions and processing status</p></div><FileCheck size={20}/></div>{moduleBusy ? <p className="muted">Loading admit cards…</p> : table(['Application no.','Candidate','Version','Status','Centre','Created','PDF'], cards.map((c: any) => [c.candidate?.applicationNo,c.candidate?.fullName,c.version,c.status,c.candidate?.seat?.centre?.name,c.createdAt ? new Date(c.createdAt).toLocaleString() : '—',c.status === 'VALID' ? <button className="small-action" onClick={() => downloadCard(c.id)}>Download</button> : 'Not ready']))}</section></>
      : tab === 'Scanning & scoring' ? <><section className="panel"><div className="panelhead"><div><h2>Upload answer sheet</h2><p>Upload a scanned image with the extracted answer map for a registered candidate.</p></div><FileCheck size={20}/></div><form className="admin-form" onSubmit={uploadScan}><label>Candidate ID<input value={scanCandidateId} onChange={(e)=>setScanCandidateId(e.target.value)} placeholder="Paste candidate ID from Candidates" required/></label><label>Batch key<input value={scanBatchKey} onChange={(e)=>setScanBatchKey(e.target.value)} required/></label><label>Answer sheet image<input type="file" accept="image/*" onChange={(e)=>setScanFile(e.target.files?.[0] || null)} required/></label><label>Extracted answers (JSON)<textarea rows={4} value={scanAnswers} onChange={(e)=>setScanAnswers(e.target.value)}/></label><button className="allocation-run" disabled={scanBusy}>{scanBusy ? 'Uploading…' : 'Upload answer sheet'}</button></form></section><section className="panel"><div className="panelhead"><div><h2>Answer key</h2><p>Publish a versioned answer key for a shift; eligible sheets are queued for re-scoring.</p></div><ShieldCheck size={20}/></div><form className="admin-form" onSubmit={publishAnswerKey}><label>Shift<select value={answerShift} onChange={(e)=>setAnswerShift(e.target.value)}><option value="1">Shift 1</option><option value="2">Shift 2</option><option value="3">Shift 3</option></select></label><label>Answer key JSON <small>Include all question numbers 1–150. Example: <code>{'{"1":{"correct":"A"},"2":{"correct":"B"}}'}</code> …</small><textarea rows={5} value={answerKeyJson} onChange={(e)=>setAnswerKeyJson(e.target.value)} placeholder="Paste the complete 150-question answer key JSON" required/></label><button className="allocation-run" disabled={publishBusy}>{publishBusy ? 'Publishing…' : 'Publish answer key'}</button></form></section><section className="panel"><div className="panelhead"><div><h2>Scanned answer sheets</h2><p>Queue scoring for uploaded sheets</p></div><FileCheck size={20}/></div>{moduleBusy ? <p className="muted">Loading sheets…</p> : table(['Application no.','Candidate','Shift','Status','Raw marks','Wrong answers','Action'], sheets.map((s: any) => [s.candidate?.applicationNo,s.candidate?.fullName,s.candidate?.seat?.shift || 'Unallocated',s.status,s.rawMarks,s.wrongAnswers,s.status !== 'SCORED' ? <button className="small-action" onClick={()=>scoreSheet(s.id)}>Queue scoring</button> : 'Scored']))}</section></>
      : tab === 'Results' ? <><section className="panel"><div className="panelhead"><div><h2>Publish examination results</h2><p>Publication is blocked until every eligible answer sheet has been scored.</p></div><GraduationCap size={20}/></div><div className="publish-controls"><label>Publication time<input type="datetime-local" value={publishTime} onChange={(e)=>setPublishTime(e.target.value)}/></label><button className="allocation-run" disabled={resultPublishBusy} onClick={publishResultsNow}>{resultPublishBusy ? 'Publishing…' : 'Publish results now'}</button></div></section><section className="panel"><div className="panelhead"><div><h2>Published results</h2><p>Ranked candidate result list</p></div><GraduationCap size={20}/></div>{moduleBusy ? <p className="muted">Loading results…</p> : table(['Rank','Application no.','Candidate','Email','Raw marks','Normalized marks','Revision','Status'], results.map((r: any) => [r.rank,r.candidate?.applicationNo,r.candidate?.fullName,r.candidate?.user?.email,r.rawMarks,r.normalizedMarks,r.revision,r.status]))}</section></>
      : tab === 'Audit trail' ? <section className="panel"><div className="panelhead"><div><h2>Administrative audit trail</h2><p>Recent state-changing events recorded by the platform</p></div><Activity size={20}/></div>{moduleBusy ? <p className="muted">Loading audit events…</p> : table(['Time','Action','Entity type','Entity ID','Details'], events.map((e: any) => [e.createdAt ? new Date(e.createdAt).toLocaleString() : '—',e.action,e.entityType,e.entityId,JSON.stringify(e.details)]))}</section>
      : null}
      <footer>ParikshaHub · Built for correctness under retries, concurrency and failure.</footer>
    </main>
  </div>;
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (localStorage.getItem('parikshahub_theme') as 'light' | 'dark') || 'light');
  function toggleTheme() { setTheme((current) => { const next = current === 'light' ? 'dark' : 'light'; localStorage.setItem('parikshahub_theme', next); return next; }); }
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) { setChecking(false); return; }
    apiRequest('/api/me', {}, token)
      .then((data) => setAuth({ token, role: data.user?.role || 'CANDIDATE', candidate: data.candidate || null, email: data.user?.email }))
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setChecking(false));
  }, []);

  function logout() {
    localStorage.removeItem(TOKEN_KEY);
    setAuth(null);
  }

  if (checking) return <div className="app-loading"><div className="logo">P</div><span>Checking your session…</span></div>;
  if (!auth) return <AuthScreen onAuthenticated={setAuth} theme={theme} onToggleTheme={toggleTheme}/>;
  if (auth.role === 'ADMIN') return <AdminDashboard auth={auth} onLogout={logout} theme={theme} onToggleTheme={toggleTheme}/>;
  if (auth.role === 'CANDIDATE') return <CandidatePortal auth={auth} onLogout={logout} theme={theme} onToggleTheme={toggleTheme}/>;
  return <div className="unsupported-role"><h1>Department access</h1><p>This frontend demo currently provides administrator and candidate workspaces.</p><button className="logout-btn" onClick={logout}><LogOut size={16}/> Sign out</button></div>;
}
