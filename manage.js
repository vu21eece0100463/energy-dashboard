// Manage users and their devices from the terminal.
//   node manage.js add-user user_1 Pass@123 [admin]
//   node manage.js add-device user_1 EM_001
//   node manage.js remove-device user_1 EM_001
//   node manage.js list
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const file = path.join(__dirname, 'data', 'users.json');
const users = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const save = () => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(users, null, 2)); };
const [cmd, a, b, c] = process.argv.slice(2);

if (cmd === 'add-user' && a && b) {
  users[a] = { passwordHash: bcrypt.hashSync(b, 10), role: c === 'admin' ? 'admin' : 'user', devices: users[a]?.devices || [] };
  save(); console.log(`User ${a} saved`);
} else if (cmd === 'add-device' && users[a] && b) {
  if (!users[a].devices.includes(b)) users[a].devices.push(b);
  save(); console.log(`${b} added to ${a}`);
} else if (cmd === 'remove-device' && users[a] && b) {
  users[a].devices = users[a].devices.filter(d => d !== b);
  save(); console.log(`${b} removed from ${a}`);
} else if (cmd === 'list') {
  for (const [u, v] of Object.entries(users)) console.log(u, `(${v.role})`, v.devices.join(', ') || '-');
} else {
  console.log('Usage: add-user <name> <password> [admin] | add-device <user> <device_id> | remove-device <user> <device_id> | list');
}
