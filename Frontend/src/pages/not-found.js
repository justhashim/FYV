import { Link } from 'react-router-dom';
import Page from '../components/Page';

export default function NotFound() {
  return (
    <Page title="Page not found">
      <p>Check the address or return to the homepage.</p>
      <div className="actions"><Link className="button" to="/">Go home</Link></div>
    </Page>
  );
}
