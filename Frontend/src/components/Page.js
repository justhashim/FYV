import { Link } from 'react-router-dom';

export default function Page({ title, children, hero = false }) {
  return (
    <main className="page-shell">
      <div className={hero ? 'page-column hero' : 'page-column'}>
        {hero ? <h1 className="wordmark">FYV</h1> : <Link className="wordmark" to="/">FYV</Link>}
        <div className="page-content">
          {title && <h1>{title}</h1>}
          {children}
        </div>
      </div>
    </main>
  );
}
