import { Link, useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { savedInterests } from '../components/Interests';
import '../styles/lobby.css';

export function LobbyView({ searching = false, onAction, busy, error }) {
  const interests = savedInterests(localStorage.getItem('userId'));

  return (
    <main className="lobby dark">
      <header className="lobby-header">
        <span className="wordmark">FYV</span>
        {!searching && (
          <nav aria-label="Account">
            <Link to="/profilesetting">Profile settings</Link>
            <Link to="/login">Sign out</Link>
          </nav>
        )}
      </header>
      <div className="lobby-content">
        {searching && <div className="search-ring" aria-hidden="true" />}
        <h1>Ready when you are</h1>
        {interests.length > 0 && (
          <ul className="chips" aria-label="Your interests">
            {interests.map((interest) => <li className="chip" key={interest}>{interest}</li>)}
          </ul>
        )}
        <button className="button lobby-action" disabled={busy} onClick={onAction}>
          {searching ? 'Searching… Cancel' : 'Find someone'}
        </button>
        {searching && <span className="sr-only" role="status">Searching for a student</span>}
        {error && <p className="call-error" role="alert">{error}</p>}
        <p className="lobby-safety"><Icon name="shield" /> Be kind. You can skip or report anyone at any time.</p>
      </div>
    </main>
  );
}

export default function Lobby() {
  const navigate = useNavigate();
  return <LobbyView onAction={() => navigate('/chatroom')} />;
}
