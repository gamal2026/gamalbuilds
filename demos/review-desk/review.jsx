import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

const statuses = ['Open', 'In review', 'Resolved'];
const storageKey = 'gamal-review-desk-v1';
const sample = [
  { id: 'm21', title: 'Check duct clearance at Level 02', discipline: 'Mechanical', status: 'Open' },
  { id: 'e14', title: 'Confirm panel access at the service room', discipline: 'Electrical', status: 'In review' },
  { id: 'a32', title: 'Update the door schedule', discipline: 'Architecture', status: 'Resolved' }
];
const api = '../../api/review/issues';

async function apiRequest(options) {
  const response = await fetch(api, options);
  if (!response.ok) throw new Error('The local API could not save or load the review.');
  return response.json();
}

function ReviewDesk() {
  const [issues, setIssues] = useState(sample);
  const [mode, setMode] = useState('loading');
  const [message, setMessage] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest({ signal: controller.signal }).then(rows => {
      setIssues(rows);
      setMode('sqlite');
    }).catch(() => {
      if (controller.signal.aborted) return;
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
        if (Array.isArray(saved)) setIssues(saved);
      } catch {
        setMessage('Browser storage is unavailable. Changes will last for this session.');
      }
      setMode('browser');
    });
    return () => controller.abort();
  }, []);

  async function save(next, change) {
    setBusy(true);
    try {
      if (mode === 'sqlite') {
        const rows = await apiRequest({
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change)
        });
        setIssues(rows);
      } else {
        setIssues(next);
        localStorage.setItem(storageKey, JSON.stringify(next));
      }
      setMessage('Review updated.');
    } catch {
      setMessage(mode === 'sqlite' ? 'The API could not save the change.' : 'Change saved for this session.');
    } finally {
      setBusy(false);
    }
  }

  function addIssue(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const title = data.get('title').trim();
    if (!title) return;
    const issue = { id: crypto.randomUUID(), title, discipline: data.get('discipline'), status: 'Open' };
    save([...issues, issue], { action: 'add', issue });
    form.reset();
  }

  const inactive = busy || mode === 'loading';
  const visible = issues.filter(issue => !filter || issue.status === filter);

  return (
    <>
      <header className="section-head">
        <div><p className="eyebrow">React / Python / SQLite</p><h1 className="page-title">Review Desk</h1></div>
        <p>A sample coordination workspace. Add issues, update their status, and filter the queue.</p>
      </header>
      <section className="reference-group demo" aria-label="Coordination workspace">
        <p role="status">{mode === 'sqlite' ? 'Local API · SQLite storage' : mode === 'browser' ? 'Browser preview · Local browser storage' : 'Connecting to storage'}. {message}</p>
        <form className="controls" onSubmit={addIssue}>
          <label>Issue title<input type="search" name="title" maxLength="120" required /></label>
          <label>Discipline<select name="discipline"><option>Architecture</option><option>Mechanical</option><option>Electrical</option><option>Plumbing</option><option>General</option></select></label>
          <button className="button button-accent button-small" disabled={inactive}>Add issue</button>
        </form>
        <label>Filter status<select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">All statuses</option>{statuses.map(status => <option key={status}>{status}</option>)}
        </select></label>
        <div className="table-wrap"><table>
          <thead><tr><th scope="col">Issue</th><th scope="col">Discipline</th><th scope="col">Status</th></tr></thead>
          <tbody>{visible.map(issue => (
            <tr key={issue.id}><td>{issue.title}</td><td>{issue.discipline}</td>
              <td><select aria-label={'Status for ' + issue.title} value={issue.status} disabled={inactive} onChange={event => {
                const status = event.target.value;
                save(issues.map(row => row.id === issue.id ? { ...row, status } : row), { action: 'status', id: issue.id, status });
              }}>{statuses.map(status => <option key={status}>{status}</option>)}</select></td>
            </tr>
          ))}</tbody>
        </table></div>
        {!visible.length && <p>No issues match this status.</p>}
      </section>
    </>
  );
}

createRoot(document.querySelector('#root')).render(<ReviewDesk />);
