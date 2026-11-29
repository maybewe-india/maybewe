const fs = require('fs');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const babel = require('@babel/core');
const React = require('react');
const ReactDOMServer = require('react-dom/server');

console.log('--- Starting Chat Block / SafetyReportModal Crash Regression Tests ---');

const root = path.join(__dirname, '..');
const chatCode = fs.readFileSync(path.join(root, 'frontend/app/chat/[id].jsx'), 'utf8');
const safetyModalCode = fs.readFileSync(path.join(root, 'frontend/components/SafetyReportModal.jsx'), 'utf8');

// 1. Static regression assertions
assert(!chatCode.includes("id !== 'new' && !isGroupChat ? id"), 'chat/[id].jsx must not reference undeclared id variable');
assert(!chatCode.includes("'user-demo-arjun'"), 'chat/[id].jsx must not fall back to fake user-demo-arjun');
assert(chatCode.includes('reportedUserId={blockTargetUserId}'), 'chat/[id].jsx must pass resolved blockTargetUserId');
assert(safetyModalCode.includes('export const REPORTING_ENABLED = false;'), 'REPORTING_ENABLED must remain false');
assert(!safetyModalCode.includes("'target-user'"), 'SafetyReportModal must not fall back to fake target-user');
assert(!chatCode.includes('travelers in circle'), 'chat/[id].jsx must eliminate fake "travelers in circle" label');
assert(!chatCode.includes('|| 4'), 'chat/[id].jsx must eliminate hardcoded "|| 4" member fallback');
assert(!chatCode.includes("'Active now'"), 'chat/[id].jsx must eliminate unverified "Active now" label');
assert(!chatCode.includes('travel match'), 'chat/[id].jsx must eliminate unverified "travel match" label');
assert(!chatCode.includes('videocam-outline'), 'chat/[id].jsx must remove non-functioning video call control');
assert(!chatCode.includes('call-outline'), 'chat/[id].jsx must remove non-functioning voice call control');
assert(!chatCode.includes('photo-1507003211169-0a1dd7228f2d'), 'chat/[id].jsx must remove fake Unsplash male avatar fallback');
assert(!chatCode.includes('photo-1534528741775-53994a69daeb'), 'chat/[id].jsx must remove fake Unsplash female avatar fallback');
assert(!chatCode.includes('Group chat safety and member management are available in Trip Details.'), 'chat/[id].jsx must not display dead-end informational alert');
assert(chatCode.includes('router.push(`/trips/${targetTripId}`)'), 'chat/[id].jsx must navigate directly to Trip Details when tripId is available');
console.log('✓ 1. Static source checks passed');

// 2. Render ChatScreen in Node for group chat (no partnerId), direct chat (no partnerId), and direct chat (with partnerId)
const origLoad = Module._load;
const origJs = require.extensions['.js'];
let currentSearchParams = {};

const stubComp = (name) => (props) => React.createElement(name, props, props?.children);
Module._load = function (req, parent, isMain) {
  if (req === 'react-native' || req.startsWith('react-native/')) {
    return {
      View: stubComp('div'),
      Text: stubComp('span'),
      StyleSheet: { create: (s) => s, hairlineWidth: 1 },
      FlatList: stubComp('div'),
      TextInput: stubComp('input'),
      TouchableOpacity: stubComp('button'),
      KeyboardAvoidingView: stubComp('div'),
      Platform: { OS: 'ios', select: (o) => o.ios || o.default || {} },
      ActivityIndicator: stubComp('div'),
      Image: stubComp('img'),
      Alert: { alert: () => {} },
      Modal: stubComp('div'),
      Dimensions: { get: () => ({ width: 390, height: 844 }) },
      Animated: { Value: function () { return { setValue: () => {} }; }, timing: () => ({ start: () => {} }), View: stubComp('div') },
    };
  }
  if (req === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
  if (req === '@expo/vector-icons') return { Ionicons: stubComp('i') };
  if (req === 'expo-router') {
    return {
      useLocalSearchParams: () => currentSearchParams,
      useRouter: () => ({ back: () => {}, push: () => {}, canGoBack: () => true }),
    };
  }
  if (req === 'expo-linear-gradient') return { LinearGradient: stubComp('div') };
  if (req === 'expo-image-picker') return { requestMediaLibraryPermissionsAsync: async () => ({ granted: false }), launchImageLibraryAsync: async () => ({ canceled: true }) };
  if (req === 'expo-location') return { requestForegroundPermissionsAsync: async () => ({ status: 'denied' }) };
  if (req.endsWith('.jpg') || req.endsWith('.png')) return 1;
  if (req.includes('authContext')) {
    return {
      useAuth: () => ({
        session: { user: { id: 'user-current-1' } },
        user: { id: 'user-current-1', user_metadata: { name: 'Asha' } },
        profile: { id: 'user-current-1', name: 'Asha' },
      }),
    };
  }
  if (req.includes('themeContext')) {
    return {
      useTheme: () => ({
        isDark: false,
        colors: { background: '#F4F8FD', card: '#FFFFFF', textPrimary: '#0F172A', textSecondary: '#64748B', border: '#E2E8F0', primary: '#0A84FF' },
      }),
    };
  }
  if (req.includes('SafetyReportModal')) {
    return function MockSafetyReportModal(props) {
      return React.createElement('div', { 'data-reported-user-id': String(props.reportedUserId || '') });
    };
  }
  if (req.includes('components/')) {
    return stubComp('div');
  }
  return origLoad.apply(this, arguments);
};

require.extensions['.jsx'] = function (mod, filename) {
  const code = fs.readFileSync(filename, 'utf8');
  const out = babel.transformSync(code, { filename, presets: ['babel-preset-expo'], configFile: false });
  mod._compile(out.code, filename);
};
require.extensions['.js'] = function (mod, filename) {
  if (filename.includes('node_modules')) return origJs(mod, filename);
  const code = fs.readFileSync(filename, 'utf8');
  const out = babel.transformSync(code, { filename, presets: ['babel-preset-expo'], configFile: false });
  mod._compile(out.code, filename);
};

const ChatScreen = require(path.join(root, 'frontend/app/chat/[id].jsx')).default;

// 2a. Group chat without partnerId (previously crashed at line 1430)
currentSearchParams = { id: 'group-goa-circle', isGroup: 'true', partnerName: 'Goa Trip Circle' };
const groupHtml = ReactDOMServer.renderToStaticMarkup(React.createElement(ChatScreen));
assert(groupHtml.includes('Goa Trip Circle'), 'Group chat must render without crashing');
assert(groupHtml.includes('data-reported-user-id=""'), 'Group chat must not set a fake reportedUserId');
assert(!groupHtml.includes('travelers in circle'), 'Group chat HTML must not contain "travelers in circle"');
assert(!groupHtml.includes('Active now'), 'Group chat HTML must not contain "Active now"');
console.log('✓ 2a. Group chat without partnerId renders cleanly');

// 2b. Direct chat without partnerId (previously crashed at line 1430)
currentSearchParams = { id: 'direct-match-123', partnerName: 'Rohan' };
const directNoParamHtml = ReactDOMServer.renderToStaticMarkup(React.createElement(ChatScreen));
assert(directNoParamHtml.includes('Rohan'), 'Direct chat without partnerId must render without crashing');
assert(!directNoParamHtml.includes('Active now'), 'Direct chat HTML must not contain "Active now"');
assert(!directNoParamHtml.includes('travel match'), 'Direct chat HTML must not contain "travel match"');
assert(!directNoParamHtml.includes('Jaipur'), 'Direct chat HTML must not contain "Jaipur"');
console.log('✓ 2b. Direct chat without partnerId renders cleanly');

// 2c. Direct chat with partnerId
currentSearchParams = { id: 'match-456', partnerId: 'user-target-99', partnerName: 'Meera' };
const directWithParamHtml = ReactDOMServer.renderToStaticMarkup(React.createElement(ChatScreen));
assert(directWithParamHtml.includes('data-reported-user-id="user-target-99"'), 'Direct chat with partnerId must pass partnerId to SafetyReportModal');
assert(!directWithParamHtml.includes('travel match'), 'Direct chat with partnerId must not contain "travel match"');
assert(!directWithParamHtml.includes('Active now'), 'Direct chat with partnerId must not contain "Active now"');
console.log('✓ 2c. Direct chat with partnerId passes correct reportedUserId');

console.log('--- All Chat Block / SafetyReportModal Crash Regression Tests Passed! ---');
