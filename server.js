require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, QueryCommand } = require('@aws-sdk/lib-dynamodb');

const TABLE = process.env.READINGS_TABLE || 'meter_telemetry';
const REGION = process.env.AWS_REGION || 'ap-southeast-1';
const SECRET = process.env.JWT_SECRET;
if (!SECRET) { console.error('JWT_SECRET missing in .env'); process.exit(1); }

const USERS_FILE = path.join(__dirname, 'data', 'users.json');
const loadUsers = () => (fs.existsSync(USERS_FILE) ? JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')) : {});
const saveUsers = (users) => {
  fs.mkdirSync(path.dirname(USERS_FILE), { recursive: true });
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
};

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Disable HTTP caching on API responses so live readings always update
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  next();
});

// ---------- auth ----------
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body || {};
  const user = loadUsers()[username];
  if (!user || !(await bcrypt.compare(password || '', user.passwordHash))) {
    return res.status(401).json({ error: 'Wrong username or password' });
  }
  const token = jwt.sign({ username, role: user.role }, SECRET, { expiresIn: '8h' });
  res.json({ token, username, role: user.role });
});

// Forgot password (resets password in data/users.json)
app.post('/api/forgot-password', async (req, res) => {
  const { username, newPassword } = req.body || {};
  if (!username || !newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'Username and a new password (min 6 chars) are required' });
  }
  const users = loadUsers();
  if (!users[username]) {
    return res.status(404).json({ error: `User "${username}" not found` });
  }
  users[username].passwordHash = await bcrypt.hash(newPassword, 10);
  saveUsers(users);
  res.json({ message: 'Password updated! You can now log in with your new password.' });
});

function auth(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    const { username } = jwt.verify(token, SECRET);
    const user = loadUsers()[username];
    if (!user) throw new Error('unknown user');
    req.user = { username, ...user };
    next();
  } catch {
    res.status(401).json({ error: 'Please log in again' });
  }
}

// a user may open only the devices assigned to them (admin may open any)
function canSee(req, res, next) {
  const id = req.params.id;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return res.status(400).json({ error: 'Invalid device id' });
  if (req.user.role !== 'admin' && !req.user.devices.includes(id)) {
    return res.status(403).json({ error: `You do not have access to ${id}` });
  }
  next();
}

// ---------- data ----------
app.get('/api/devices', auth, (req, res) => res.json({ devices: req.user.devices, role: req.user.role }));

app.get('/api/devices/:id/latest', auth, canSee, async (req, res) => {
  try {
    const r = await ddb.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'device_id = :d',
      ExpressionAttributeValues: { ':d': req.params.id },
      ScanIndexForward: false,
      Limit: 1
    }));
    if (!r.Items || !r.Items.length) {
      return res.status(404).json({ error: `No readings found for ${req.params.id} in table "${TABLE}"` });
    }
    res.json(r.Items[0]);
  } catch (e) {
    console.error('DynamoDB latest error:', e);
    res.status(500).json({ error: `DynamoDB error (${TABLE} / ${REGION}): ${e.name} - ${e.message}` });
  }
});

app.get('/api/devices/:id/readings', auth, canSee, async (req, res) => {
  try {
    const hours = Math.min(Math.max(parseInt(req.query.hours) || 6, 1), 168);
    const from = new Date(Date.now() - hours * 3600 * 1000).toISOString();
    const r = await ddb.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'device_id = :d AND #t >= :f',
      ExpressionAttributeNames: { '#t': 'timestamp' },
      ExpressionAttributeValues: { ':d': req.params.id, ':f': from },
      ScanIndexForward: true,
      Limit: 2000
    }));
    res.json({ items: r.Items || [] });
  } catch (e) {
    console.error('DynamoDB readings error:', e);
    res.status(500).json({ error: `DynamoDB error (${TABLE} / ${REGION}): ${e.name} - ${e.message}` });
  }
});

app.listen(process.env.PORT || 3000, () => {
  console.log(`Dashboard running at http://localhost:${process.env.PORT || 3000} (table: ${TABLE}, region: ${REGION})`);
});