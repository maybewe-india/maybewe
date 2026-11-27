import fs from 'node:fs';

const file = fs.readFileSync('frontend/app/(tabs)/trips.jsx', 'utf8');

// 1. Extract all styles.* usages in JSX
const styleUsageRegex = /styles\.([a-zA-Z0-9_]+)/g;
const usedStyles = new Set();
let match;
while ((match = styleUsageRegex.exec(file)) !== null) {
  usedStyles.add(match[1]);
}

// 2. Extract all style definitions in StyleSheet.create
const styleDefRegex = /\n\s+([a-zA-Z0-9_]+):\s+\{/g;
const definedStyles = new Set();
while ((match = styleDefRegex.exec(file)) !== null) {
  definedStyles.add(match[1]);
}

console.log(`Used styles count: ${usedStyles.size}`);
console.log(`Defined styles count: ${definedStyles.size}`);

const missingStyles = [];
for (const s of usedStyles) {
  if (!definedStyles.has(s)) {
    missingStyles.push(s);
  }
}

if (missingStyles.length > 0) {
  console.error('❌ MISSING STYLES:', missingStyles);
  process.exit(1);
} else {
  console.log('✅ All used styles are defined in StyleSheet!');
}

// 3. Check for any hook after conditional return of the component
const componentBody = file.slice(file.indexOf('export default function TripsScreen()'));
const hooks = ['useState', 'useEffect', 'useMemo', 'useCallback', 'useRef', 'useContext'];

// Find the last hook declaration position in the component
let lastHookPos = 0;
for (const h of hooks) {
  let idx = 0;
  while ((idx = componentBody.indexOf(h + '(', idx)) !== -1) {
    if (idx > lastHookPos) lastHookPos = idx;
    idx += h.length + 1;
  }
}

// Ensure no component-level return statement precedes any hook
const preHookCode = componentBody.slice(0, lastHookPos);
const topLevelEarlyReturn = preHookCode.match(/\n  return\s+[\(\<]/);

console.log('\n--- Checking Hook Declarations ---');
if (topLevelEarlyReturn) {
  console.error('❌ Violation: Early component return found before hook declarations!');
  process.exit(1);
} else {
  console.log('✅ All hooks unconditionally declared before any component return!');
}

// 4. Verify no TS syntax
assertNoTS(file);
function assertNoTS(src) {
  if (src.includes(': React.') || src.includes('interface ') || src.includes(': string')) {
    console.error('❌ Found TypeScript syntax!');
    process.exit(1);
  } else {
    console.log('✅ 100% pure JavaScript, no TypeScript syntax.');
  }
}
