const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const candidates = [
  path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
  path.join(process.env.USERPROFILE || '', 'AppData', 'Local', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
  'C:\\Android\\platform-tools\\adb.exe',
  'C:\\platform-tools\\adb.exe'
];

let found = null;
for (const p of candidates) {
  if (fs.existsSync(p)) {
    found = p;
    break;
  }
}

if (!found) {
  // Check if PATH has adb
  try {
    const which = execSync('where adb', { encoding: 'utf8' }).trim();
    if (which) found = which.split('\n')[0].trim();
  } catch (e) {}
}

console.log('adb binary:', found || 'NOT_FOUND');
if (found) {
  try {
    const androidHome = path.join(__dirname, '..', '.android_temp');
    if (!fs.existsSync(androidHome)) fs.mkdirSync(androidHome, { recursive: true });
    const dev = execSync(`"${found}" devices`, {
      encoding: 'utf8',
      env: { ...process.env, ANDROID_USER_HOME: androidHome, ANDROID_EMULATOR_HOME: androidHome }
    });
    console.log('adb devices:\n' + dev);
  } catch (e) {
    console.log('adb devices error:', e.message);
  }
}
