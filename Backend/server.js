const express = require('express');
const http = require('http');
const fs = require('fs');
const https = require('https');
const socketIo = require('socket.io');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { db } = require('./firebase');
const { attachChat } = require('./chat/socket');
const { createSessionWatcher } = require('./chat/sessions');
const bodyParser = require('body-parser');
const config = require('./config');
const authRoutes = require('./routes/authRoutes');
const peerRoutes = require('./routes/peerRoutes');

const app = express();

function createServer() {
  const { SSL_KEY_PATH, SSL_CERT_PATH } = process.env;
  if (SSL_KEY_PATH && SSL_CERT_PATH) {
    try {
      return https.createServer({
        key: fs.readFileSync(SSL_KEY_PATH),
        cert: fs.readFileSync(SSL_CERT_PATH),
      }, app);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return http.createServer(app);
}

const server = createServer();
const apiUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
// const apiUrl = 'https://192.168.137.1:3000';
console.log(apiUrl);
const io = socketIo(server, {
  cors: {
    origin: ['http://localhost:3000', apiUrl], // Allow requests from both localhost and your frontend's origin
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true,
  },
});

// Middleware
app.use(
  cors({
    origin: ['http://localhost:3000', apiUrl], // Allow requests from both localhost and your frontend's origin
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true,
  })
);
app.use(bodyParser.json({ limit: '50mb' })); // Increase the limit for JSON payloads
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true })); // Increase the limit for URL-encoded payloads

// Set the GOOGLE_APPLICATION_CREDENTIALS environment variable
process.env.GOOGLE_APPLICATION_CREDENTIALS =
  config.GOOGLE_APPLICATION_CREDENTIALS;

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/peer', peerRoutes);

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Internal Server Error:', err);
  res.status(500).json({ error: 'Internal Server Error' });
});

attachChat(io, {
  identify: (token) => jwt.verify(token, config.JWT_SECRET).userId,
  watchSession: createSessionWatcher(db),
});

const port = process.env.PORT || config.PORT;
server.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
