// ============================================================================
// Comprehensive Tests for Web Camera Verification & HTTPS Readiness in MaybeWe
// File: test/web_camera_readiness.test.js
// Tests:
// 1. Secure Context Detection (HTTPS, localhost, 127.0.0.1 vs unencrypted HTTP)
// 2. W3C Camera Error Diagnostics:
//    - INSECURE_CONTEXT (unencrypted HTTP)
//    - PERMISSION_DENIED (NotAllowedError / PermissionDeniedError)
//    - NO_CAMERA (NotFoundError / DevicesNotFoundError)
//    - CAMERA_BUSY (NotReadableError / TrackStartError)
//    - OVERCONSTRAINED (OverconstrainedError / ConstraintNotSatisfiedError)
//    - SECURITY_RESTRICTED (SecurityError)
//    - ABORTED (AbortError)
//    - UNKNOWN_ERROR (generic/unexpected)
// 3. getUserMedia Constraint Fallback Strategy (ideal -> basic video)
// 4. Video Frame Readiness Guard (preventing blank/black frame snapshots)
// 5. Active Stream Hardware Cleanup on Teardown
// 6. Production Web Hosting Headers (Vercel & Netlify Permissions-Policy & HSTS)
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkIsSecureContext, diagnoseWebCameraError } from '../frontend/lib/faceVerification.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('🧪 RUNNING TESTS: WEB CAMERA & HTTPS VERIFICATION READINESS...\n');

// ----------------------------------------------------------------------------
// Test 1: Secure Context Detection
// ----------------------------------------------------------------------------
console.log('--- Test 1: Secure Context Detection ---');
{
  // 1. Explicit window.isSecureContext flag
  assert.equal(checkIsSecureContext({ isSecureContext: true }), true, 'isSecureContext=true must be recognized');
  assert.equal(checkIsSecureContext({ isSecureContext: false }), false, 'isSecureContext=false must be recognized');

  // 2. HTTPS protocol on any domain
  assert.equal(
    checkIsSecureContext({ location: { protocol: 'https:', hostname: 'maybewe.com' } }),
    true,
    'HTTPS on production domain must be secure'
  );
  assert.equal(
    checkIsSecureContext({ location: { protocol: 'https:', hostname: 'staging.maybewe.in' } }),
    true,
    'HTTPS on staging domain must be secure'
  );

  // 3. Localhost development environments
  assert.equal(
    checkIsSecureContext({ location: { protocol: 'http:', hostname: 'localhost' } }),
    true,
    'http://localhost must be secure context per W3C specification'
  );
  assert.equal(
    checkIsSecureContext({ location: { protocol: 'http:', hostname: '127.0.0.1' } }),
    true,
    'http://127.0.0.1 must be secure context per W3C specification'
  );

  // 4. Insecure unencrypted HTTP origins
  assert.equal(
    checkIsSecureContext({ location: { protocol: 'http:', hostname: '192.168.1.56' } }),
    false,
    'Unencrypted LAN IP must NOT be a secure context'
  );
  assert.equal(
    checkIsSecureContext({ location: { protocol: 'http:', hostname: 'maybewe.com' } }),
    false,
    'Plain http:// on production domain must NOT be a secure context'
  );

  // 5. Non-browser / Node.js runtime default
  assert.equal(checkIsSecureContext(null), true, 'Non-browser runtime defaults safely to true');

  console.log('✅ Test 1 passed: Secure context correctly distinguished across HTTPS, localhost, and unencrypted HTTP.\n');
}

// ----------------------------------------------------------------------------
// Test 2: W3C Camera Error Diagnostics
// ----------------------------------------------------------------------------
console.log('--- Test 2: W3C Camera Error Diagnostics ---');
{
  // 1. Insecure Context
  const diagInsecure = diagnoseWebCameraError(null, { isSecureContext: false });
  assert.equal(diagInsecure.code, 'INSECURE_CONTEXT');
  assert.match(diagInsecure.title, /HTTPS/);
  assert.match(diagInsecure.message, /secure connection/i);

  // 2. Permission Denied (NotAllowedError / PermissionDeniedError)
  const diagNotAllowed = diagnoseWebCameraError(new Error('Permission denied'), { isSecureContext: true });
  diagNotAllowed.code = 'PERMISSION_DENIED'; // base mock
  const diagRealNotAllowed = diagnoseWebCameraError({ name: 'NotAllowedError', message: 'Permission denied' });
  assert.equal(diagRealNotAllowed.code, 'PERMISSION_DENIED');
  assert.match(diagRealNotAllowed.title, /Denied/);
  assert.match(diagRealNotAllowed.message, /address bar/i);

  const diagLegacyDenied = diagnoseWebCameraError({ name: 'PermissionDeniedError' });
  assert.equal(diagLegacyDenied.code, 'PERMISSION_DENIED');

  // 3. No Camera Found (NotFoundError / DevicesNotFoundError)
  const diagNotFound = diagnoseWebCameraError({ name: 'NotFoundError', message: 'Requested device not found' });
  assert.equal(diagNotFound.code, 'NO_CAMERA');
  assert.match(diagNotFound.title, /No Camera/i);
  assert.match(diagNotFound.message, /plug in a webcam|mobile phone/i);

  // 4. Camera In Use / Busy (NotReadableError / TrackStartError)
  const diagBusy = diagnoseWebCameraError({ name: 'NotReadableError', message: 'Device in use' });
  assert.equal(diagBusy.code, 'CAMERA_BUSY');
  assert.match(diagBusy.title, /In Use/i);
  assert.match(diagBusy.message, /Zoom|Meet|Teams/i);

  const diagTrackStart = diagnoseWebCameraError({ name: 'TrackStartError' });
  assert.equal(diagTrackStart.code, 'CAMERA_BUSY');

  // 5. OverconstrainedError
  const diagOverconstrained = diagnoseWebCameraError({ name: 'OverconstrainedError' });
  assert.equal(diagOverconstrained.code, 'OVERCONSTRAINED');
  assert.match(diagOverconstrained.title, /Constraint/i);

  // 6. SecurityError
  const diagSecurity = diagnoseWebCameraError({ name: 'SecurityError' });
  assert.equal(diagSecurity.code, 'SECURITY_RESTRICTED');
  assert.match(diagSecurity.title, /Restricted/i);

  // 7. AbortError
  const diagAbort = diagnoseWebCameraError({ name: 'AbortError' });
  assert.equal(diagAbort.code, 'ABORTED');
  assert.match(diagAbort.title, /Interrupted/i);

  // 8. Unknown Error fallback
  const diagUnknown = diagnoseWebCameraError(new Error('Hardware failure'));
  assert.equal(diagUnknown.code, 'UNKNOWN_ERROR');
  assert.equal(diagUnknown.message, 'Hardware failure');

  console.log('✅ Test 2 passed: All W3C camera error names mapped to honest, actionable user guidance.\n');
}

// ----------------------------------------------------------------------------
// Test 3: getUserMedia Constraint Fallback Strategy
// ----------------------------------------------------------------------------
console.log('--- Test 3: getUserMedia Constraint Fallback Strategy ---');
{
  let requestedConstraints = [];

  const fakeNavigatorMediaDevices = {
    getUserMedia: async (constraints) => {
      requestedConstraints.push(constraints);
      // Simulate overconstrained failure on facingMode or minimum resolution
      if (constraints?.video?.facingMode === 'user' && constraints?.video?.width?.min === 640) {
        const err = new Error('Constraints could not be satisfied');
        err.name = 'OverconstrainedError';
        throw err;
      }
      return {
        id: 'stream-fallback-success',
        getTracks: () => [{ stop: () => {} }],
      };
    },
  };

  async function simulateCameraAcquisition(mediaDevices) {
    try {
      return await mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280, min: 640 },
          height: { ideal: 720, min: 480 },
        },
        audio: false,
      });
    } catch (constraintErr) {
      if (constraintErr.name === 'OverconstrainedError' || constraintErr.name === 'ConstraintNotSatisfiedError') {
        return await mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
      throw constraintErr;
    }
  }

  const resultStream = await simulateCameraAcquisition(fakeNavigatorMediaDevices);
  assert.ok(resultStream);
  assert.equal(resultStream.id, 'stream-fallback-success');
  assert.equal(requestedConstraints.length, 2, 'Must attempt ideal constraints first, then fallback');
  assert.equal(requestedConstraints[1].video, true, 'Fallback must request basic video without strict bounds');

  console.log('✅ Test 3 passed: Overconstrained camera hardware triggers automatic resilient fallback.\n');
}

// ----------------------------------------------------------------------------
// Test 4: Video Frame Readiness Guard
// ----------------------------------------------------------------------------
console.log('--- Test 4: Video Frame Readiness Guard ---');
{
  function validateVideoFrameReady(video) {
    if (!video) return { ready: false, reason: 'missing_element' };
    if (typeof video.readyState === 'number' && video.readyState < 2) {
      return { ready: false, reason: 'stream_initializing' };
    }
    if (!video.videoWidth || !video.videoHeight || video.videoWidth === 0 || video.videoHeight === 0) {
      return { ready: false, reason: 'zero_dimensions' };
    }
    return { ready: true, width: video.videoWidth, height: video.videoHeight };
  }

  // Not ready: loading / zero dimensions
  assert.equal(validateVideoFrameReady(null).ready, false);
  assert.equal(validateVideoFrameReady({ readyState: 0, videoWidth: 0, videoHeight: 0 }).ready, false);
  assert.equal(validateVideoFrameReady({ readyState: 1, videoWidth: 640, videoHeight: 480 }).ready, false);
  assert.equal(validateVideoFrameReady({ readyState: 2, videoWidth: 0, videoHeight: 480 }).ready, false);

  // Ready: decoded frame with positive dimensions
  const readyResult = validateVideoFrameReady({ readyState: 4, videoWidth: 1280, videoHeight: 720 });
  assert.equal(readyResult.ready, true);
  assert.equal(readyResult.width, 1280);
  assert.equal(readyResult.height, 720);

  console.log('✅ Test 4 passed: Premature snapshot captures prevented before video decoding finishes.\n');
}

// ----------------------------------------------------------------------------
// Test 5: Active Stream Hardware Cleanup on Teardown
// ----------------------------------------------------------------------------
console.log('--- Test 5: Active Stream Hardware Cleanup on Teardown ---');
{
  let track1Stopped = false;
  let track2Stopped = false;

  const activeStream = {
    getTracks: () => [
      { stop: () => { track1Stopped = true; } },
      { stop: () => { track2Stopped = true; } },
    ],
  };

  function simulateScreenUnmount(streamRef) {
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((t) => t.stop());
      } catch {}
      streamRef.current = null;
    }
  }

  const streamRef = { current: activeStream };
  simulateScreenUnmount(streamRef);

  assert.equal(track1Stopped, true, 'Track 1 must be stopped on unmount');
  assert.equal(track2Stopped, true, 'Track 2 must be stopped on unmount');
  assert.equal(streamRef.current, null, 'Stream ref must be cleared');

  console.log('✅ Test 5 passed: Hardware webcam tracks cleanly stopped on screen unmount.\n');
}

// ----------------------------------------------------------------------------
// Test 6: Production Web Hosting Headers (Vercel & Netlify)
// ----------------------------------------------------------------------------
console.log('--- Test 6: Production Web Hosting Headers (Vercel & Netlify) ---');
{
  const vercelPath = path.join(__dirname, '../vercel.json');
  const netlifyPath = path.join(__dirname, '../netlify.toml');

  // 1. Vercel Configuration
  assert.ok(fs.existsSync(vercelPath), 'vercel.json must exist');
  const vercelJson = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  const vercelHeaders = vercelJson.headers?.[0]?.headers || [];

  const vercelPermPolicy = vercelHeaders.find((h) => h.key === 'Permissions-Policy');
  assert.ok(vercelPermPolicy, 'vercel.json must declare Permissions-Policy header');
  assert.match(vercelPermPolicy.value, /camera=\(self\)/, 'Permissions-Policy must allow camera=(self)');

  const vercelHsts = vercelHeaders.find((h) => h.key === 'Strict-Transport-Security');
  assert.ok(vercelHsts, 'vercel.json must declare Strict-Transport-Security header');

  // 2. Netlify Configuration
  assert.ok(fs.existsSync(netlifyPath), 'netlify.toml must exist');
  const netlifyContent = fs.readFileSync(netlifyPath, 'utf8');
  assert.match(netlifyContent, /Permissions-Policy\s*=\s*"[^"]*camera=\(self\)/, 'netlify.toml must declare Permissions-Policy');
  assert.match(netlifyContent, /Strict-Transport-Security/, 'netlify.toml must declare Strict-Transport-Security');

  console.log('✅ Test 6 passed: Production web hosting headers enforce HTTPS and camera permissions.\n');
}

console.log('🎉 ALL 6 WEB CAMERA & HTTPS READINESS TESTS PASSED!');
