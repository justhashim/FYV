import { useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import Page from '../components/Page';
import Interests, { rememberInterests, savedInterests } from '../components/Interests';

export default function Profilesetting() {
  const userId = localStorage.getItem('userId');
  const [interests, setInterests] = useState(() => savedInterests(userId));
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function toggle(interest) {
    setStatus('');
    setError('');
    setInterests((previous) => previous.includes(interest)
      ? previous.filter((item) => item !== interest)
      : [...previous, interest]);
  }

  async function save(event) {
    event.preventDefault();
    if (interests.length < 3) {
      setError('Select at least three interests.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await axios.post(`${process.env.REACT_APP_API_URL}/api/auth/interests`, { userId, interests });
      rememberInterests(userId, interests);
      setStatus('Interests saved.');
    } catch {
      setError('Could not save interests. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page title="Profile settings">
      {userId ? (
        <form className="form-stack" onSubmit={save}>
          <p className="form-note">Choose at least three interests. If you change devices, choose them again to update your saved list.</p>
          <Interests selected={interests} onToggle={toggle} error={error} />
          <button className="button" disabled={saving}>{saving ? 'Saving…' : 'Save interests'}</button>
          <div role="status">{status}</div>
        </form>
      ) : <p><Link to="/login">Log in</Link> to update your interests.</p>}
      <Link to="/lobby">Back to lobby</Link>
    </Page>
  );
}
