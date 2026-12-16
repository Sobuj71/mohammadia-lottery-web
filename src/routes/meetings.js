// Regular meetings and the tasks given to SRs in them.
// Admin: plans / saves meetings (with a snapshot of the numbers, to compare next time), gives tasks, checks them off.
// SR: sees only their own tasks, marks them Pending / Doing / Done and writes a progress note. Nobody can touch another SR's task.
import { srCanon } from '../sr-names.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STATUS = ['Pending', 'Doing', 'Done'];
const KINDS = ['due', 'visit', 'slab', 'target', 'other'];
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const jsonText = (v, n) => { try { const t = JSON.stringify(v == null ? null : v); return t.length <= n ? t : ''; } catch (_) { return ''; } };
const parse = (t, d) => { try { return t ? JSON.parse(t) : d; } catch (_) { return d; } };

export const mapMeeting = (m, withSnapshot) => ({
  id: m.id, date: m.meet_date, title: m.title || '', agenda: m.agenda || '', notes: m.notes || '', attendees: parse(m.attendees, []), status: m.status || 'Planned',
  snapshot: withSnapshot ? parse(m.snapshot, null) : undefined, createdBy: m.created_by || '', updatedAt: m.updated_at || ''
});
export const mapTask = (t) => ({
  id: t.id, meetingId: t.meeting_id || '', sr: t.sr, title: t.title, details: t.details || '', kind: t.kind || 'other', dueDate: t.due_date || '',
  goal: Number(t.goal) || 0, unit: t.unit || '', shopKeys: parse(t.shop_keys, []), baseline: parse(t.baseline, {}), status: t.status || 'Pending',
  progress: Number(t.progress) || 0, srNote: t.sr_note || '', adminOk: !!t.admin_ok, adminNote: t.admin_note || '', createdAt: t.created_at || '',
  updatedBy: t.updated_by || '', updatedAt: t.updated_at || '', doneAt: t.done_at || ''
});

export async function handleMeetingRoutes({ request, path, isPost, db, json, audit, user, actor, adminOnly }) {
  if (!path.startsWith('/api/meeting/') && !path.startsWith('/api/task/')) return null;
  const { canon, names } = await srCanon(db);
  const now = new Date().toISOString();

  if (path === '/api/meeting/state' && request.method === 'GET') {
    const mR = await db.prepare('SELECT * FROM meetings ORDER BY meet_date DESC, created_at DESC LIMIT 80').all();
    const tR = await db.prepare('SELECT * FROM meeting_tasks ORDER BY CASE status WHEN \'Done\' THEN 1 ELSE 0 END, due_date, created_at DESC LIMIT 1500').all();
    let tasks = (tR.results || []).map(mapTask);
    if (!user.isAdmin) { const me = canon(user.dsr); tasks = tasks.filter(t => canon(t.sr) === me); }
    return json({ meetings: (mR.results || []).map(m => mapMeeting(m, user.isAdmin)), tasks, srs: names });
  }

  // ----- Admin: meetings -----
  if (path === '/api/meeting/save' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json().catch(() => ({}));
    if (!DATE.test(b.date || '')) return json({ error: 'DATE' }, 400);
    const status = b.status === 'Held' ? 'Held' : 'Planned';
    const attendees = Array.isArray(b.attendees) ? b.attendees.map(a => clip(a, 30)).slice(0, 20) : [];
    const old = b.id ? await db.prepare('SELECT * FROM meetings WHERE id = ?').bind(b.id).first() : null;
    if (b.id && !old) return json({ error: 'Meeting not found' }, 404);
    const id = old ? old.id : 'MT-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5);
    const snap = b.snapshot ? jsonText(b.snapshot, 30000) : (old ? old.snapshot : '');
    if (old) {
      await db.prepare('UPDATE meetings SET meet_date = ?, title = ?, agenda = ?, notes = ?, attendees = ?, status = ?, snapshot = ?, updated_at = ? WHERE id = ?')
        .bind(b.date, clip(b.title, 120), clip(b.agenda, 3000), clip(b.notes, 6000), JSON.stringify(attendees), status, snap || '', now, id).run();
    } else {
      await db.prepare('INSERT INTO meetings (id, meet_date, title, agenda, notes, attendees, status, snapshot, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, b.date, clip(b.title, 120), clip(b.agenda, 3000), clip(b.notes, 6000), JSON.stringify(attendees), status, snap || '', actor, now, now).run();
    }
    await audit(actor, old ? 'MEETING_EDIT' : 'MEETING_ADD', id, `${b.date} ${status}`);
    const row = await db.prepare('SELECT * FROM meetings WHERE id = ?').bind(id).first();
    return json({ success: true, meeting: mapMeeting(row, true) });
  }
  if (path === '/api/meeting/delete' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json().catch(() => ({}));
    await db.batch([db.prepare('DELETE FROM meetings WHERE id = ?').bind(b.id), db.prepare("UPDATE meeting_tasks SET meeting_id = '' WHERE meeting_id = ?").bind(b.id)]);
    await audit(actor, 'MEETING_DELETE', String(b.id || ''), '');
    return json({ success: true });
  }

  // ----- Admin: give tasks (one or many at once) -----
  if (path === '/api/task/save' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json().catch(() => ({}));
    const list = (Array.isArray(b.tasks) ? b.tasks : [b]).slice(0, 120);
    const stmts = [], out = [];
    for (const x of list) {
      const sr = canon(x.sr), title = clip(x.title, 200);
      if (!names.includes(sr)) return json({ error: 'SR', detail: x.sr }, 400);
      if (!title) return json({ error: 'TITLE' }, 400);
      if (x.dueDate && !DATE.test(x.dueDate)) return json({ error: 'DATE' }, 400);
      const old = x.id ? await db.prepare('SELECT * FROM meeting_tasks WHERE id = ?').bind(x.id).first() : null;
      const id = old ? old.id : 'TK-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      const kind = KINDS.includes(x.kind) ? x.kind : 'other';
      const f = [x.meetingId || '', sr, title, clip(x.details, 1500), kind, x.dueDate || '', Math.max(Number(x.goal) || 0, 0), clip(x.unit, 20), jsonText(x.shopKeys || [], 6000) || '[]', jsonText(x.baseline || {}, 6000) || '{}'];
      if (old) stmts.push(db.prepare('UPDATE meeting_tasks SET meeting_id = ?, sr = ?, title = ?, details = ?, kind = ?, due_date = ?, goal = ?, unit = ?, shop_keys = ?, baseline = ?, updated_by = ?, updated_at = ? WHERE id = ?').bind(...f, actor, now, id));
      else stmts.push(db.prepare("INSERT INTO meeting_tasks (id, meeting_id, sr, title, details, kind, due_date, goal, unit, shop_keys, baseline, status, progress, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 0, ?, ?, ?)").bind(id, ...f, actor, now, now));
      out.push(id);
    }
    if (stmts.length) await db.batch(stmts);
    await audit(actor, 'TASK_SAVE', out.length > 1 ? `${out.length} tasks` : out[0], list.map(x => `${canon(x.sr)}: ${clip(x.title, 40)}`).join(' | ').slice(0, 200));
    return json({ success: true, ids: out });
  }
  if (path === '/api/task/delete' && isPost) {
    const deny = adminOnly(); if (deny) return deny;
    const b = await request.json().catch(() => ({}));
    await db.prepare('DELETE FROM meeting_tasks WHERE id = ?').bind(b.id).run();
    await audit(actor, 'TASK_DELETE', String(b.id || ''), '');
    return json({ success: true });
  }

  // ----- SR (own tasks) and admin: status, progress, notes -----
  if (path === '/api/task/update' && isPost) {
    const b = await request.json().catch(() => ({}));
    const t = await db.prepare('SELECT * FROM meeting_tasks WHERE id = ?').bind(b.id).first();
    if (!t) return json({ error: 'Task not found' }, 404);
    if (!user.isAdmin && canon(t.sr) !== canon(user.dsr)) return json({ error: 'Not your task' }, 403);
    const status = STATUS.includes(b.status) ? b.status : t.status;
    const progress = b.progress == null ? Number(t.progress) || 0 : Math.max(Number(b.progress) || 0, 0);
    const srNote = b.srNote == null ? t.sr_note : clip(b.srNote, 600);
    // Only an admin can tick "checked"; an SR changing the status or progress takes the tick off until it is checked again
    let adminOk = t.admin_ok ? 1 : 0, adminNote = t.admin_note || '';
    if (user.isAdmin) { if (b.adminOk != null) adminOk = b.adminOk ? 1 : 0; if (b.adminNote != null) adminNote = clip(b.adminNote, 400); }
    else if (status !== t.status || progress !== (Number(t.progress) || 0)) adminOk = 0;
    await db.prepare('UPDATE meeting_tasks SET status = ?, progress = ?, sr_note = ?, admin_ok = ?, admin_note = ?, updated_by = ?, updated_at = ?, done_at = ? WHERE id = ?')
      .bind(status, progress, srNote, adminOk, adminNote, actor, now, status === 'Done' ? (t.done_at || now) : '', t.id).run();
    await audit(actor, 'TASK_UPDATE', t.id, `${t.sr}: ${status}${progress ? ' ' + progress : ''}${adminOk ? ' (checked)' : ''}`);
    const row = await db.prepare('SELECT * FROM meeting_tasks WHERE id = ?').bind(t.id).first();
    return json({ success: true, task: mapTask(row) });
  }
  return null;
}
