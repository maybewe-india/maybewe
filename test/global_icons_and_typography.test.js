// ============================================================================
// MAYBEWE — GLOBAL ICON RENDERING & TYPOGRAPHY TESTS
// Verifies first-party font assets, _layout.jsx font registration, theme.js
// Manrope weight mappings, and 100% valid Ionicons glyph names across frontend.
// ============================================================================

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');

function walk(dir) {
  let files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files = files.concat(walk(full));
    else if (/\.(js|jsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

function runTests() {
  console.log('🧪 Running Global Icon & Typography Tests...\n');

  // 1. Verify first-party font files exist
  const requiredFonts = [
    'Ionicons.ttf',
    'Manrope_400Regular.ttf',
    'Manrope_500Medium.ttf',
    'Manrope_600SemiBold.ttf',
    'Manrope_700Bold.ttf',
    'Manrope_800ExtraBold.ttf',
  ];
  for (const fontFile of requiredFonts) {
    const p = path.join(ROOT, 'frontend', 'assets', 'fonts', fontFile);
    assert.ok(fs.existsSync(p), `Missing first-party font file: ${p}`);
    assert.ok(fs.statSync(p).size > 10000, `Font file looks empty/corrupt: ${p}`);
  }
  console.log('✅ All 6 first-party font files verified in frontend/assets/fonts/.');

  // 2. Verify _layout.jsx preloads and registers @font-face rules
  const layoutCode = fs.readFileSync(path.join(ROOT, 'frontend', 'app', '_layout.jsx'), 'utf8');
  assert.ok(layoutCode.includes("ionicons: require('../assets/fonts/Ionicons.ttf')"));
  assert.ok(layoutCode.includes("Manrope_700Bold: require('../assets/fonts/Manrope_700Bold.ttf')"));
  assert.ok(layoutCode.includes('maybewe-local-font-faces'));
  assert.ok(layoutCode.includes('font-weight: 100 900'));
  console.log('✅ _layout.jsx font preloading and web @font-face registration verified.');

  // 3. Verify theme.js FONTS mapping
  const themeCode = fs.readFileSync(path.join(ROOT, 'frontend', 'lib', 'theme.js'), 'utf8');
  assert.ok(themeCode.includes("regular: 'Manrope_400Regular'"));
  assert.ok(themeCode.includes("medium: 'Manrope_500Medium'"));
  assert.ok(themeCode.includes("semiBold: 'Manrope_600SemiBold'"));
  assert.ok(themeCode.includes("bold: 'Manrope_700Bold'"));
  assert.ok(themeCode.includes("extraBold: 'Manrope_800ExtraBold'"));
  console.log('✅ theme.js weight-specific FONTS mapping verified.');

  // 4. Validate every static <Ionicons name="..." /> against Ionicons.json glyphMap
  const glyphMap = JSON.parse(
    fs.readFileSync(
      path.join(ROOT, 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json'),
      'utf8'
    )
  );
  const invalid = [];
  let checked = 0;
  for (const file of walk(path.join(ROOT, 'frontend'))) {
    const src = fs.readFileSync(file, 'utf8');
    const matches = src.matchAll(/<Ionicons[^>]*name=["']([a-z0-9-]+)["']/g);
    for (const m of matches) {
      checked++;
      if (!glyphMap[m[1]]) {
        invalid.push({ file: path.relative(ROOT, file), name: m[1] });
      }
    }
  }
  assert.strictEqual(invalid.length, 0, `Found invalid Ionicons names: ${JSON.stringify(invalid)}`);
  console.log(`✅ Validated ${checked} static <Ionicons> usages with 0 invalid glyph names.`);

  console.log('\n🎉 ALL GLOBAL ICON & TYPOGRAPHY TESTS PASSED!');
}

runTests();
