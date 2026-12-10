import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import './styles/global.css';
import Chatroom from './pages/chatroom';
import Login from './pages/login';
import Homepage from './pages/homepage';
import Profilesetting from './pages/profilesetting';
import Lobby from './pages/lobby';
import NotFound from './pages/not-found';
import ScanId from './pages/scanId';
import Register from './pages/register';

ReactDOM.createRoot(document.getElementById('app')).render(
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<Homepage />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/lobby" element={<Lobby />} />
      <Route path="/chatroom" element={<Chatroom />} />
      <Route path="/profilesetting" element={<Profilesetting />} />
      <Route path="/scanId" element={<ScanId />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  </BrowserRouter>
);
