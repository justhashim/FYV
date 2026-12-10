import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import io from 'socket.io-client';
import Page from '../components/Page';

const Login = () => {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  const apiUrl = process.env.REACT_APP_API_URL;
  // const apiUrl = 'https://192.168.137.1:5000';

  const handleSubmit = async (event) => {
    event.preventDefault();

    // Validate fields
    if (!email.trim() || !password.trim()) {
      setError('Both email and password are required.');
      return;
    }

    try {
      setLoading(true);
      const response = await axios.post(
        `${apiUrl}/api/auth/login`,
        { email, password },
        { headers: { 'Content-Type': 'application/json' } }
      );
      // Clear error on successful validation
      setError('');

      localStorage.setItem('token', response.data.JwtToken);
      localStorage.setItem('userId', response.data.userId);

      // Connect to WebSocket server
      const socket = io(apiUrl, {
        withCredentials: true,
      });

      socket.on('connect', () => {
        console.log('Connected to server:', socket.id);
      });

      socket.on('disconnect', () => {
        console.log('Disconnected from server:', socket.id);
      });

      // Redirect to the main screen
      navigate('/lobby');
    } catch (error) {
      console.error('Login error:', error);
      if (error.response && error.response.status === 400) {
        setError(error.response.data.error);
      } else {
        setError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Page title="Log in">
      <form className="form-stack" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="login-email">Email</label>
          <input id="login-email" type="email" autoComplete="email" value={email}
            aria-describedby={error ? 'login-error' : undefined} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="login-password">Password</label>
          <div className="password-field">
            <input id="login-password" type={passwordVisible ? 'text' : 'password'}
              autoComplete="current-password" value={password} aria-describedby={error ? 'login-error' : undefined}
              onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="button secondary" onClick={() => setPasswordVisible(!passwordVisible)}>
              {passwordVisible ? 'Hide' : 'Show'}
              <span className="sr-only"> password</span>
            </button>
          </div>
          {error && <p className="field-error" role="alert" id="login-error">{error}</p>}
        </div>
        <button className="button" disabled={loading}>{loading ? 'Logging in…' : 'Log in'}</button>
      </form>
      <p>New to FYV? <Link to="/register">Sign up</Link></p>
    </Page>
  );
};

export default Login;
