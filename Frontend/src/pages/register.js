import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Page from '../components/Page';
import Interests, { rememberInterests } from '../components/Interests';
import axios from 'axios';
import { auth } from '../firebase';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
} from 'firebase/auth';

const SignUpPage = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [interests, setInterests] = useState([]);
  const [error, setError] = useState('');
  const [isPolicyChecked, setIsPolicyChecked] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [userId, setUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorField, setErrorField] = useState('');

  const navigate = useNavigate();
  const apiUrl = process.env.REACT_APP_API_URL;

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (password !== confirmPassword) {
      setErrorField('confirm-password');
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setErrorField('email');
    try {
      const response = await axios.post(
        `${apiUrl}/api/auth/register`,
        { name, email, password },
        { headers: { 'Content-Type': 'application/json' } }
      );
      setUserId(response.data.userId);

      const userCredential = await createUserWithEmailAndPassword(
        auth,
        email,
        password
      );
      const user = userCredential.user;
      await sendEmailVerification(user);

      setError('');
      setShowModal(true); // Show the modal for interests
    } catch (error) {
      console.error('Register error:', error);
      if (error.response?.status === 400) {
        setError('An account already exists with that email.');
      } else {
        setError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleInterestSelection = (value) => {
    setError('');
    setInterests((prev) =>
      prev.includes(value)
        ? prev.filter((item) => item !== value)
        : [...prev, value]
    );
  };

  const handleModalSubmit = async () => {
    if (interests.length < 3) {
      setError('Select at least three interests.');
      return;
    }

    setBusy(true);
    try {
      await axios.post(
        `${apiUrl}/api/auth/interests`,
        { userId, interests },
        { headers: { 'Content-Type': 'application/json' } }
      );
      rememberInterests(userId, interests);
      navigate('/login'); // Redirect to login
    } catch (error) {
      setError('Could not save interests. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (showModal) {
    return (
      <Page title="Choose your interests">
        <p role="status">Verification email sent to {email}. Select at least three interests.</p>
        <Interests selected={interests} onToggle={handleInterestSelection} error={error} />
        <button className="button" onClick={handleModalSubmit} disabled={busy}>
          {busy ? 'Saving…' : 'Save interests'}
        </button>
      </Page>
    );
  }

  const fields = [
    ['name', 'Name', 'text', 'name', name, setName],
    ['email', 'Email', 'email', 'email', email, setEmail],
    ['password', 'Password', 'password', 'new-password', password, setPassword],
    ['confirm-password', 'Confirm password', 'password', 'new-password', confirmPassword, setConfirmPassword],
  ];

  return (
    <Page title="Create an account">
      <form className="form-stack" onSubmit={handleSubmit}>
        {fields.map(([id, label, type, autoComplete, value, setValue]) => {
          const invalid = Boolean(error && errorField === id);
          return (
            <div className="field" key={id}>
              <label htmlFor={id}>{label}</label>
              <input id={id} type={type} autoComplete={autoComplete} value={value} required
                aria-invalid={invalid} aria-describedby={invalid ? 'register-error' : undefined}
                onChange={(event) => setValue(event.target.value)} />
              {invalid && <p className="field-error" id="register-error" role="alert">{error}</p>}
            </div>
          );
        })}
        <div className="policy">
          <input id="policy-checkbox" type="checkbox" checked={isPolicyChecked}
            onChange={(event) => setIsPolicyChecked(event.target.checked)} />
          <label htmlFor="policy-checkbox">
            I agree to the <a href="https://example.com/terms-of-service" target="_blank" rel="noreferrer">terms of service</a>
            {' and '}<a href="https://example.com/privacy-policy" target="_blank" rel="noreferrer">privacy policy</a>.
          </label>
        </div>
        <button className="button" disabled={!isPolicyChecked || busy}>{busy ? 'Signing up…' : 'Sign up'}</button>
      </form>
      <p>Already have an account? <Link to="/login">Log in</Link></p>
    </Page>
  );
};

export default SignUpPage;
