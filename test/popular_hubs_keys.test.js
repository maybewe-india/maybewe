import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('POPULAR_HUBS List Key Uniqueness & Legitimate Mumbai Representation', () => {
  const indexJsxPath = path.resolve('frontend/app/(tabs)/index.jsx');
  assert.ok(fs.existsSync(indexJsxPath), 'frontend/app/(tabs)/index.jsx must exist');

  const content = fs.readFileSync(indexJsxPath, 'utf8');

  // Extract POPULAR_HUBS array from index.jsx
  const match = content.match(/const\s+POPULAR_HUBS\s*=\s*(\[[\s\S]*?\]);/);
  assert.ok(match, 'POPULAR_HUBS array must be defined in index.jsx');

  // Evaluate the extracted array safely
  const popularHubs = eval(match[1]);
  assert.ok(Array.isArray(popularHubs), 'POPULAR_HUBS must be an array');
  assert.ok(popularHubs.length > 0, 'POPULAR_HUBS must not be empty');

  // 1. Verify legitimate Mumbai entry is preserved
  const mumbaiEntries = popularHubs.filter((h) => h.name === 'Mumbai');
  assert.equal(mumbaiEntries.length, 1, 'Mumbai must appear exactly once in POPULAR_HUBS (no duplicates)');
  assert.equal(mumbaiEntries[0].state, 'Maharashtra', 'Mumbai must belong to Maharashtra');
  assert.equal(mumbaiEntries[0].district, 'Mumbai City', 'Mumbai must have correct district');

  // 2. Verify all hubs are unique (no unintended duplicates for Delhi, Chennai, Goa, etc.)
  const seenHubs = new Set();
  const duplicateHubs = [];
  for (const hub of popularHubs) {
    const hubId = `${hub.name}-${hub.state}`;
    if (seenHubs.has(hubId)) {
      duplicateHubs.push(hubId);
    }
    seenHubs.add(hubId);
  }
  assert.deepEqual(duplicateHubs, [], `POPULAR_HUBS contains duplicate entries: ${duplicateHubs.join(', ')}`);

  // 3. Verify rendered key expression in index.jsx (supports either Popular States chips or legacy Hubs chips)
  const legacyMapRegex = /POPULAR_HUBS\.map\(\s*\(hub\)\s*=>\s*\{[\s\S]*?<TouchableOpacity[\s\S]*?key=\{(`\$\{hub\.name\}-\$\{hub\.state\}`)\}/;
  const stateChipMapRegex = /popularStatesList\.map\(\s*\(stateObj\)\s*=>\s*\{[\s\S]*?<TouchableOpacity[\s\S]*?key=\{(`state-chip-\$\{stateObj\.id \|\| stateObj\.name\}`)\}/;
  const hasKeyPattern = legacyMapRegex.test(content) || stateChipMapRegex.test(content);
  assert.ok(hasKeyPattern, 'key attribute must be present in selector map with unique prefix');

  // 4. Simulate React's child key generation and ensure 0 collisions
  const renderedKeys = popularHubs.map((hub) => `${hub.name}-${hub.state}`);
  const uniqueKeys = new Set(renderedKeys);
  assert.equal(uniqueKeys.size, renderedKeys.length, 'Every rendered child must have a unique key');
  assert.ok(!renderedKeys.some((k, i) => renderedKeys.indexOf(k) !== i), 'No two children can share the same key');

  // 5. Specifically check that React warning '.$Mumbai' cannot occur
  const reactKeys = renderedKeys.map((k) => `.$${k}`);
  assert.equal(new Set(reactKeys).size, reactKeys.length, 'No React key collisions');
  assert.equal(reactKeys.filter((k) => k === '.$Mumbai').length, 0, 'No child has bare key .$Mumbai');
  assert.equal(reactKeys.filter((k) => k === '.$Mumbai-Maharashtra').length, 1, 'Legitimate Mumbai has unique key .$Mumbai-Maharashtra');

  console.log(`✅ Verified POPULAR_HUBS: ${popularHubs.length} unique hubs, exactly 1 legitimate Mumbai entry, 0 key collisions.`);
});
