import { Link } from 'react-router-dom';
import Page from '../components/Page';

export default function Homepage() {
  return (
    <Page hero>
      <p className="hero-copy">Random video chats with students from other colleges.</p>
      <div className="actions">
        <Link className="button" to="/register">Sign up</Link>
        <Link className="button secondary" to="/login">Log in</Link>
      </div>
    </Page>
  );
}
