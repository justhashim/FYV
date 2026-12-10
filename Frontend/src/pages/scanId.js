import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import Page from '../components/Page';

export default function ScanId() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function handleFileChange(event) {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;

    const form = new FormData();
    form.append('idCard', file);
    setError('');
    setBusy(true);
    try {
      await axios.post(`${process.env.REACT_APP_API_URL || 'http://localhost:5000'}/api/auth/scan`, form);
      navigate('/lobby');
    } catch {
      setError('Could not scan this image. Try another photo.');
      input.value = '';
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title="Scan your college ID">
      <p>Choose a clear photo of the QR code on your college ID.</p>
      <div className="field">
        <label htmlFor="id-card">College ID photo</label>
        <input id="id-card" type="file" accept="image/*" disabled={busy}
          onChange={handleFileChange} aria-invalid={Boolean(error)} aria-describedby={error ? 'scan-error' : undefined} />
        {error && <p className="field-error" role="alert" id="scan-error">{error}</p>}
        {busy && <p role="status">Scanning…</p>}
      </div>
      <Link to="/login">Back to log in</Link>
    </Page>
  );
}
