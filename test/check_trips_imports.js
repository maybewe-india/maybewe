import fs from 'node:fs';
import path from 'node:path';

const file = fs.readFileSync('frontend/app/(tabs)/trips.jsx', 'utf8');
const importRegex = /from\s+['"](.*?)['"]/g;
let match;
let hasError = false;

function resolveModule(fromDir, reqPath) {
  const direct = path.resolve(fromDir, reqPath);
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;

  const extensions = ['.js', '.jsx', '.ts', '.tsx', '.json'];
  for (const ext of extensions) {
    if (fs.existsSync(direct + ext)) return direct + ext;
  }
  for (const ext of extensions) {
    const idx = path.join(direct, 'index' + ext);
    if (fs.existsSync(idx)) return idx;
  }
  return null;
}

while ((match = importRegex.exec(file)) !== null) {
  const reqPath = match[1];
  if (reqPath.startsWith('.')) {
    const resolved = resolveModule('frontend/app/(tabs)', reqPath);
    console.log(reqPath, '=>', resolved ? 'FOUND: ' + path.basename(resolved) : 'NOT FOUND');
    if (!resolved) {
      hasError = true;
      console.error('❌ BROKEN IMPORT:', reqPath);
    }
  }
}

if (hasError) {
  process.exit(1);
} else {
  console.log('✅ All imports verified successfully!');
}
